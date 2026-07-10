# Runtime: the native object model
Status: researched · shipped leaf objects device-proven · program objects specified
Phase: v2 presentation runtime
Feeds: 37 and structure.{ios,android}; consumes 04, 05, 30–35, 51
Owns: native ownership, object lifetimes, and collaboration boundaries.

## Why this matters

The original object graph split fx into an effect path and a content-motion path. A user-authored
program crosses that split: one sequence can move the managed content wrapper, animate keyed effect
uniforms, wait for a spring to settle, run timed tracks in parallel, and repeat. A fixed five-object,
two-path model cannot coordinate that graph without duplicating scheduling and cancellation rules.

The revised model keeps the proven leaf objects and adds a program layer above them. The Expo
Modules boundary remains thin and asynchronous. JavaScript supplies one immutable plan snapshot;
native owns binding, execution, frames, lifecycle, and semantic events.

## Object families

| Object | Responsibility | Lifetime |
|---|---|---|
| `FxNativeView` | Expo Modules view boundary, child hosting, batched props, and event routing | view |
| `FxLayoutObserver` | Reads the post-layout frame and resolves measured target values; never writes Yoga layout | view |
| `FxAnimationDriver` | Executes one interruptible content target envelope | view or coordinator |
| `FxPresenceCoordinator` | Owns the presence lifecycle FSM and deferred-unmount handshake | presence view |
| `FxEffectRenderer` | Owns fx-drawn layers and their native uniform/state writers | effect surface |
| `FxTargetRegistry` | Maps plan addresses to the managed content wrapper and keyed fx-owned effect channels | program-capable surface |
| `FxProgramCompiler` | Validates, normalizes, binds, analyzes conflicts, partitions, and lowers a plan snapshot | compile/run snapshot |
| `FxProgramCoordinator` | Owns program generation, dependency barriers, cancellation, repetition, markers, and root events | program-capable surface |
| `FxExecutionIsland` | Adapts one private platform primitive or logical-time writer to the coordinator contract | one compiled run |

These are logical responsibilities, not a requirement that every row becomes a public class or a
JavaScript-held object. An implementation may keep a leaf renderer inside a view when extraction
adds no consumer. Native types use the `Fx` prefix.

## One boundary, three flows

### Leaf effect flow

```text
FxNativeView → FxEffectRenderer → native effect primitive
                              ↘ recognizer/source → native uniforms
```

### Preset and lifecycle flow

```text
FxNativeView → FxPresenceCoordinator / state coordinator
                         → FxAnimationDriver → managed content wrapper
                                            ↘ FxLayoutObserver
```

### User-program flow

```text
FxNativeView receives one FxPresentationPlan snapshot
        ↓
FxProgramCompiler ↔ FxTargetRegistry + capability manifest
        ↓
FxProgramCoordinator
        ├─ content target island → FxAnimationDriver / timed native animator
        ├─ effect target island  → FxEffectRenderer uniform writer
        └─ logical-time island   → exact mixed effect/content writer when required
        ↑
root lifecycle + explicit marker events only
```

Presets and lifecycle surfaces may compile through the program path internally. They keep their
small public API and specialized lifecycle owner.

## Wiring rules

- The boundary routes; the compiler lowers; the coordinator schedules; islands execute; the
  observer reads; the renderer draws.
- `FxTargetRegistry` exposes only targets the surface owns: one managed content wrapper and stable
  keyed fx effect layers. It never resolves arbitrary React children, selectors, or foreign refs.
- A plan binds atomically. Any invalid target, channel conflict, unsupported leaf, or malformed
  graph rejects before a frame starts.
- A new trigger increments the program generation. Every completion, queued successor, marker,
  and barrier checks that generation before acting.
- Native leaf completions remain private. Only root start/complete/interrupt/error and explicit
  markers route through the boundary.
- Layout stays under Yoga/Fabric. The runtime resolves measured values after layout and animates
  transform/opacity or fx-owned effect state above it.
- Native identity remains stable across Fabric prop commits. No per-frame state returns to
  JavaScript.

## Lifecycle ownership

The program coordinator is a lifecycle participant (`31`). Off-window or background transitions
invalidate queued work and suspend or rebase active islands according to their platform mechanic.
Teardown cancels the generation before releasing islands and target handles.

Do not pause a `CALayer` that carries React Native children by changing `speed`/`timeOffset`.
Core Animation timing is hierarchical and would also freeze descendant React Native animation.
Only an fx-owned leaf effect layer may use that technique. Content islands use an interruptible
property animator or snapshot/remove/rebase fx-owned animations (`37`/`structure.ios.md`).

Android `SpringAnimation` also has no true pause. Detach/background handling cancels it, retains
value, velocity, and target, then restarts with that state on resume. Timed `Animator` islands may
use their native pause/resume support (`37`/`structure.android.md`).

## Boundary disposition

The runtime needs no synchronous JavaScript boundary. Expo Modules `Record` props carry the typed,
versioned plan and target topology. `OnViewDidUpdateProps` applies a coherent snapshot. Expo event
dispatchers return sparse semantic events.

The program objects are internal native owners. They are not Expo `SharedObject`s until a real
detached JavaScript-held handle exists. Nitro/JSI remains a deferred fallback only if layout or
shadow-node research falsifies Expo Modules (`05`).

## Shipped foundation

The following plain native objects already exist and are device-proven:

- `FxAnimationDriver` for transform/opacity target motion;
- `FxPresenceCoordinator` and state/reveal coordinators for specialized FSMs;
- `FxLayoutObserver` for post-layout reads;
- `FxPressHandler` as a native input source;
- effect rendering inside the substrate-specific native views.

DEF-022 adds `FxPhaseCoordinator` on both platforms. Treat it as a prototype of the program
coordinator's generation, completion-cursor, posted-successor, interruption, lifecycle, and
reduced-motion behavior. Generalize it instead of multiplying phase-specific coordinators.

## Decisions

1. **The program layer sits above proven leaf objects.** It does not replace the animation driver,
   renderer, layout observer, or lifecycle owners.
2. **Target registration is surface-local.** Programs address one managed content wrapper and
   keyed fx-owned effect channels only.
3. **Compilation is native and atomic.** JavaScript supplies a versioned plan snapshot; native
   binds and lowers it before execution.
4. **Execution is island-based.** Use each platform's strongest primitive locally and coordinate
   through dependencies. Promote to one logical-time island only for exact mixed synchronization.
5. **Program objects stay internal native classes.** No JSI, C++, or `SharedObject` is needed for
   the thin async contract.
6. **Lifecycle belongs to the coordinator.** Generation invalidation precedes island cancellation
   and target release.

## Sources

- `04` and `05` define ownership and the Expo Modules boundary.
- `31`–`35` define lifecycle, layout, leaf animation, and state ownership.
- `06`, `37`, and `structure.{ios,android}.md` define plan lowering and private mechanics.
