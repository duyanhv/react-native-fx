# Runtime: native animation-program compiler and executor
Status: researched (design) · implementation pending
Phase: next architecture foundation
Feeds: the build; consumes 06, 31, 33, 34, 36, 43, 51
Owns: native plan compilation, target binding, execution islands, dependency scheduling, and run state.

## Why this matters

`FxAnimationDriver` executes one interruptible target envelope. A full program needs a layer above
that leaf: validate bound channels, choose platform primitives, collapse safe timed subgraphs,
coordinate mixed spring/time/effect work, own sequence/parallel/repeat state, and preserve lifecycle
and interruption semantics.

This layer is native. JS sends one immutable program plus a discrete trigger; no successor start,
frame value, completion barrier, or repeat cycle returns to JS for scheduling.

## Runtime objects

The generalized object graph adds four internal roles:

| Object | Owns | Lifetime |
|---|---|---|
| `FxProgramCompiler` | normalized plan → platform executable islands/dependencies | stateless or cached per platform |
| `FxProgramCoordinator` | run generation, cursor, barriers, repeat direction/count, lifecycle, semantic events | one per program-capable surface |
| `FxTargetRegistry` | agnostic channel → owned wrapper/effect writer binding | one per surface/config generation |
| `FxExecutionIsland` | one platform-native executable subtree | one or more per active run |

`FxAnimationDriver` remains the target-envelope leaf executor. It is not renamed into a graph
scheduler. Effect renderers expose typed target writers; they do not learn sequence logic.

```txt
Expo view prop batch
      │
      ▼
FxProgramCoordinator ──snapshot──▶ FxProgramCompiler
      │                                  │
      │                                  ├── target-envelope islands ─▶ FxAnimationDriver
      │                                  ├── compositor timelines
      │                                  ├── effect-frame islands ────▶ FxEffectTargetWriter
      │                                  └── hosted-effect islands
      │
      ├── sequence cursor / parallel barrier / repeat / delay / lifecycle
      └── root + marker events ───────────────────────────────────────▶ JS
```

These are plain internal Swift/Kotlin objects. A program crosses as typed Expo `Record` data on a
view prop. No detached JS-held handle exists, so this work does not fire the `SharedObject`/Nitro
half of DEF-021.

## Compiler passes

### 1. Decode and validate

Decode the versioned `FxPresentationPlan`, reject unknown versions, validate structural invariants,
and confirm every semantic path is unique. Native repeats JS structural checks because the boundary
must not trust a malformed record.

`planSchemaVersion` versions this plan envelope independently from the capability manifest's
`schemaVersion`; neither decoder treats the other number as its compatibility signal.

### 2. Bind targets

Resolve content to the one Fabric-invisible wrapper and effect ids to stable fx-owned layer/uniform
writers. Query the manifest for value types, ranges, platform rungs, substrate, API level, and
feature gates. Binding returns a complete immutable registry or one error.

### 3. Analyze

Calculate for every subtree:

- channel read/write sets;
- finite/infinite duration class;
- fixed-time vs settle-time completion;
- reversibility;
- presentation-value capture;
- markers and semantic interruption boundaries;
- effect-clock and exact synchronization needs.

Reject concurrent same-channel writes. The first implementation has no additive/blend mode.

### 4. Partition and lower

Build execution islands. Collapse only closed duration subtrees without semantic boundaries that
the selected platform primitive cannot report. Springs remain settle-driven. Mixed content/effect
subtrees use independent islands plus a native barrier unless exact per-frame synchronization
promotes them to one effect-frame/logical-time island.

### 5. Instantiate

Capture current presentation values, resolve omitted keyframe endpoints, construct native animator
objects, and install generation/cancellation tokens before starting any child. Compilation may cache
templates; instantiation is always run-specific.

## Coordinator state machine

```txt
idle
  └─ trigger ─▶ compiling ─▶ running
                              ├─ marker ─────────▶ running
                              ├─ child complete ─▶ next/barrier/repeat
                              ├─ lifecycle pause ▶ paused ─▶ running
                              ├─ new trigger ────▶ interrupt old → compiling new
                              ├─ reduce motion ──▶ seat final/initial → idle
                              └─ root complete ──▶ idle
```

The coordinator owns:

- monotonically increasing run generation;
- active node/island ids and cancellation reason;
- sequence cursor;
- parallel child count/fan-in;
- repeat count/direction;
- remaining delay and logical play time;
- paused presentation/velocity/target state;
- root and marker event ordering.

A marker is a zero-duration leaf. The coordinator queues its semantic event, marks the leaf
complete, and may start a sequence successor in the same UI/main-thread turn. Marker-only parallel
branches do not hold the barrier open. Markers reached at one logical time are queued in normalized
path order before the coordinator evaluates a same-turn root completion, so declaration and
marker-before-root ordering stay stable across platform compilers and island partitioning.

Generation changes **before** any cancel/remove call, because native frameworks may invoke
completion/cancellation listeners synchronously. A callback advances only if generation, node id,
and expected state still match.

## iOS backend

Use specialized execution islands rather than force every graph through one API:

| Need | Preferred lowering |
|---|---|
| Interruptible target tween | `UIViewPropertyAnimator` |
| Physical spring target | Shipped render-server-first `FxAnimationDriver`; retain the `FxSpring` handoff and settle-driven completion |
| Static timed value | `CABasicAnimation` with atomic model-layer target write |
| Keyframe track | `CAKeyframeAnimation(values/keyTimes/timingFunctions)` |
| Closed parallel/timed subtree | `CAAnimationGroup` with relative child `beginTime`; group duration = max active end |
| Mixed/semantic sequence | `FxProgramCoordinator` over child islands |
| Metal/uniform tracks | one native logical-time evaluator in the existing `MTKView`/display-link path |
| Self-contained hosted effect | private SwiftUI phase/keyframe/animation lowering when it preserves the graph exactly |

### iOS model/presentation rules

- Set final model values with implicit actions disabled before adding explicit Core Animation.
- Let explicit animations remove normally; do not use persistent fill mode as presentation state.
- On retarget, read the presentation value, copy it to the model atomically, remove only fx's keyed
  animation, then instantiate the successor.
- Child delegates inside `CAAnimationGroup` are ignored; group completion is one island event.
- `CATransaction` completion is not a cancellation classifier because it also fires when animations
  are removed.
- Keep `UIViewPropertyAnimator` on the timed-tween path initially. `UISpringTimingParameters`
  does not preserve fx's physical spring contract as a fixed-duration timeline: UIKit derives the
  effective duration for physical parameters. If a later interactive scrub uses
  `fractionComplete`, pause the animator first and set `scrubsLinearly` deliberately rather than
  inheriting its default behavior by accident.

### iOS lifecycle rule

Do **not** pause the wrapper layer by setting `speed = 0`/`timeOffset`. Core Animation timing is
hierarchical; that would also freeze descendant RN layer animations fx does not own.

- Pause `UIViewPropertyAnimator` wrapper envelopes directly.
- For fx-keyed Core Animation timelines, snapshot presentation and remaining logical time, remove
  only fx animations, and rebase the remaining executable on resume.
- Pause only fx's display link/`MTKView` for uniform islands.
- The `speed/timeOffset` recipe is allowed only on an fx-owned leaf effect layer with no RN subtree.

SwiftUI `PhaseAnimator`/`KeyframeAnimator` never host wrapped RN content. They are eligible only for
fx-owned hosted effect trees.

## Android backend

| Need | Preferred lowering |
|---|---|
| Interruptible spring target | `SpringAnimation` / `SpringForce`; `animateToFinalPosition` retargets live value/velocity |
| Timed target | `ObjectAnimator` |
| Multi-property keyframes | `PropertyValuesHolder.ofKeyframe` + `ObjectAnimator` |
| Closed sequence/parallel subtree | `AnimatorSet.playSequentially` / `playTogether` or dependency builder |
| Effect/uniform timeline | one `ValueAnimator` with multiple holders and a native update listener writing the fx-owned renderer |
| Self-contained hosted effect | private Compose animation lowering only when Compose owns the effect tree; current plain-View renderers remain the actual default |

`AnimatorSet` cancellation cancels all owned children and sends cancel followed by end; generation and
reason guards decide semantics. `AnimatorSet.pause()`/`resume()` (available above the package floor)
retain timed play position. `ValueAnimator` already respects system duration scale.

### Android spring lifecycle correction

Detachment does not guarantee `SpringAnimation` stops scheduling; DynamicAnimation owns a
Choreographer callback until settle or cancel. Every program-capable surface must cancel active
springs on detach/background. `DynamicAnimation` exposes no velocity getter: each spring island
installs an `OnAnimationUpdateListener` and retains the latest `(value, velocity)` delivered by
`onAnimationUpdate`. Suspension invalidates the run generation before listener removal/cancel,
then retains that sample, final target, and node id. Resume recreates/restarts with `setStartValue`,
`setStartVelocity`, and `animateToFinalPosition` before the coordinator continues.

The current phase prototype already cancels its active driver through the coordinator. Existing
state/reveal driver lifecycle paths whose `pause()` is a no-op are corrected in the peer content
backend task before the generalized runtime reuses that driver. This is shared-driver work, not a
program-only workaround.

## Transform and origin composition

The compiler calculates one canonical transform matrix per content sample in a fixed channel order.
Parallel branches may not independently animate whole transform and transform components.

On iOS, pivot composition uses:

```txt
T(origin) · M · T(-origin)
```

rather than mutating `CALayer.anchorPoint` during a run. On Android, the compiler seats a stable
`pivotX`/`pivotY` before starting the related envelope. Animated origin is not in the initial
program vocabulary.

## Effect target writers

An effect target writer exposes only manifest-declared animatable values:

```txt
writeNumber(uniform, value)
writeColor(uniform, value)
writeVector(uniform, value)
commitFrame()
```

The writer is private and platform-specific. It may update a SwiftUI model, CALayer property,
Metal uniform buffer, Android View/material property, or AGSL `RuntimeShader`. The program executor
does not know renderer details.

One effect-frame island batches all uniform writes for a frame, then commits/invalidate-draws once.
It stops at rest, when parked, off-window, or backgrounded. The global cadence coordinator may
throttle/idle participants, but it never produces program frames.

## Reduced-motion changes during a run

Observe the live platform setting, not only run start:

- iOS observes `UIAccessibility.reduceMotionStatusDidChangeNotification`;
- Android uses `ValueAnimator.areAnimatorsEnabled()`/duration scale and the existing manual physics
  gate, with a listener where available. `areAnimatorsEnabled()` is API 26+; the package's lower
  API range retains the existing `Settings.Global` animator-scale fallback.

On change: invalidate generation, cancel owned islands, finite → seat final, infinite → seat initial
and park, emit the one semantic result, and schedule no zero-duration cycle.

## Expo Modules boundary

The public program crosses via a typed nested `Record` prop. `OnViewDidUpdateProps` supplies the
batch boundary for atomic snapshot/binding. `EventDispatcher` returns root/marker/error events.
View-scoped `AsyncFunction`s are not required for normal execution and remain reserved for explicit
future imperative use.

The native hosts continue to subclass the Expo view base and own their child wrapper. No hand-written
JSI/C++, commit hook, or per-frame prop pipeline is introduced.

## Test architecture

### Tier 1 — pure/hostless

- TS builder immutability, normalization, validation, path assignment, write conflicts,
  finite/reversible analysis, phase-compatibility transform.
- Swift/Kotlin compiler tests over synthetic target registries: island partitioning, dependency
  graphs, unsupported-capability rejection, final-state reduction.
- Coordinator tests with fake islands: sequence order, barriers, repeat, synchronous completion,
  cancellation reasons, generation guards, pause/resume, reduce-motion change.

### Tier 2 — native build/integration

- Expo Record decode and module registration.
- iOS/Android compile plus example app build.
- No forbidden API/source scans for JS frame schedulers, worklets, JSI/C++, and RN hosting.

### Tier 3 — device

- pure target, pure keyframe, mixed spring+tween, parallel barrier, finite/infinite repeat;
- rapid retrigger from live presentation;
- content + effect program and exact/declared synchronization behavior;
- touch-through, state/presence regression, off-window/background pause/resume;
- reduce-motion setting changed before and during a run;
- JS thread stall while the native program continues.

## Build order

1. Program types, builder, normalization, versioning, and TS tests.
2. Native plan records, target registry, fake-island coordinator, and compiler analysis.
3. iOS content timed backend + existing spring driver integration.
4. Android content timed backend + existing spring driver integration.
5. Effect target identities/writers and one native uniform timeline per platform.
6. Public `FxView`/`<Fx>` binding, presence integration, compatibility normalization.
7. Cross-domain device matrix and compiler optimization/caching after correctness.

## Decisions

1. **A native compiler/coordinator sits above leaf drivers/renderers.** Leaf objects keep one job.
2. **Four execution-island families cover the initial runtime.** Platform compilers select and
   collapse them without changing program semantics.
3. **Generation + reason + node identity guard every callback.** Framework cancellation callbacks
   are not semantic truth by themselves.
4. **One program instance owns sequence, barriers, repeat, delay, logical time, and lifecycle.**
5. **iOS wrapper lifecycle never pauses ancestor layer time.** RN descendant animations remain
   outside fx ownership.
6. **Android springs explicitly cancel and restore value/velocity/target across lifecycle.**
7. **Effect writers are typed renderer adapters.** One frame island batches uniform writes.
8. **Expo Modules remains sufficient.** The whole program crosses once and native executes it.

## Open questions

- Whether the first iOS timed backend uses `UIViewPropertyAnimator` for every simple tween or keeps
  the current block-animation fast path and uses property animators only when pause/control matters.
- Whether exact cross-domain synchronization should ship in the first effect unit or be a declared
  capability rung after independent-island composition device-verifies.
- Whether native compiler templates merit caching before device profiling.

## Sources

- Apple [`UIViewPropertyAnimator`](https://developer.apple.com/documentation/uikit/uiviewpropertyanimator)
- Apple [`UIViewAnimating.fractionComplete`](https://developer.apple.com/documentation/uikit/uiviewanimating/fractioncomplete),
  [`UIViewPropertyAnimator.scrubsLinearly`](https://developer.apple.com/documentation/uikit/uiviewpropertyanimator/scrubslinearly),
  and [`CAMetalDisplayLink`](https://developer.apple.com/documentation/quartzcore/cametaldisplaylink)
- Apple [`CAAnimationGroup`](https://developer.apple.com/documentation/quartzcore/caanimationgroup),
  [`CAKeyframeAnimation`](https://developer.apple.com/documentation/quartzcore/cakeyframeanimation),
  and [`CAMediaTiming`](https://developer.apple.com/documentation/quartzcore/camediatiming)
- [Core Animation model/presentation and pause guidance](https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/CoreAnimation_guide/)
- [Android property animation](https://developer.android.com/develop/ui/views/animations/prop-animation)
- Android [`AnimatorSet`](https://developer.android.com/reference/android/animation/AnimatorSet),
  [`SpringAnimation`](https://developer.android.com/reference/androidx/dynamicanimation/animation/SpringAnimation),
  [`DynamicAnimation.OnAnimationUpdateListener`](https://developer.android.com/reference/androidx/dynamicanimation/animation/DynamicAnimation.OnAnimationUpdateListener),
  and [`ValueAnimator`](https://developer.android.com/reference/android/animation/ValueAnimator)
- [Expo Modules API](https://docs.expo.dev/modules/module-api/)
