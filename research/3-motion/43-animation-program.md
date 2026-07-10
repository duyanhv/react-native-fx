# Motion: user-authored native animation programs
Status: researched (architecture) · implementation pending
Phase: next architecture foundation
Feeds: 40, 41, 58, 37, 02, structure.{ios,android}
Owns: the cross-platform animation-program algebra and its semantic execution contract.

## Why this matters

`MotionSpec` describes one presentation target. It does not describe a complete animation. A
developer who wants a lift → overshoot → settle sequence, two properties moving in parallel, a
keyframed effect uniform, or a native loop needs an ordered program that fx can lower as a unit.

The program is declarative data. JS builds and triggers it; native validates the bound target,
compiles it to platform primitives, owns every frame, and returns semantic events. This is the
compiler form of the existing contract: **program in, native frames, events out**.

This architecture supersedes the assumption that compiler-style lowering applies only to effects.
Effects and motion compile different artifacts, but both have a surface language, typed IR,
platform lowering, and native execution.

## The two topologies

Keep the visual and execution graphs separate:

| Topology | Type | Describes | Does not describe |
|---|---|---|---|
| Visual | `EffectStack` (`55`) | Which fx-owned layers exist and their stable keys | When values change |
| Execution | `FxAnimationProgram` (this doc) | When bound content/effect channels change | Which native views or effect layers to mount |

They meet through stable, agnostic target bindings. An animation program never contains a native
view reference, Swift/Compose symbol, shader handle, React child index, or JS callback.

## Program algebra

The canonical IR has four leaves and three combinators:

```ts
type FxAnimationProgram =
  | FxToNode
  | FxKeyframesNode
  | FxDelayNode
  | FxMarkerNode
  | FxSequenceNode
  | FxParallelNode
  | FxRepeatNode;

type FxToNode = {
  kind: 'to';
  values: FxAnimationValues;
  timing?: FxTiming; // omitted = platform-native target timing
};

type FxKeyframesNode = {
  kind: 'keyframes';
  durationMs: number;
  tracks: readonly FxAnimationTrack[];
};

type FxDelayNode = { kind: 'delay'; durationMs: number };
type FxMarkerNode = { kind: 'marker'; name: string };
type FxSequenceNode = { kind: 'sequence'; children: readonly FxAnimationProgram[] };
type FxParallelNode = { kind: 'parallel'; children: readonly FxAnimationProgram[] };
type FxRepeatNode = {
  kind: 'repeat';
  child: FxAnimationProgram;
  count: number | 'infinite';
  mode?: 'restart' | 'reverse';
};
```

`sequence` starts each child only after the previous child completes. `parallel` starts all
children together and completes when all finite children complete. `repeat` is native-owned; it
never asks JS to retrigger a cycle. `delay` is native timing, not `setTimeout`. `marker` emits an
explicit low-frequency event; internal step boundaries are otherwise private.

### Target values

One program binds to one explicit fx surface. Within that surface it can target the owned content
wrapper and fx-owned effect layers:

```ts
type FxAnimationValues = {
  content?: FxContentAnimationTarget;
  effects?: Readonly<Record<string, Readonly<Record<string, FxAnimatableValue>>>>;
};

type FxContentProperty =
  | 'opacity'
  | 'scale'
  | 'translateX'
  | 'translateY'
  | 'rotate';

type FxContentAnimationTarget =
  Pick<MotionSpec, FxContentProperty> & { origin?: Origin };

type FxColorValue = string;
type FxVector2 = readonly [number, number];
type FxVector4 = readonly [number, number, number, number];
type FxAnimatableValue = number | FxColorValue | FxVector2 | FxVector4;
```

`content` uses exactly five agnostic channels from `MotionSpec`: opacity, uniform scale,
translation on each axis, and rotation. A `to` target may also carry `origin`, but origin is static
transform metadata seated before the related transform, not a channel that interpolates. Measured
`Travel` tokens are legal for `to` translation and native resolves them once from the post-layout
frame when the run instantiates. Concurrent content leaves may omit origin or declare the same
origin; different active origins reject as conflicting transform metadata.

`effects` is keyed by a stable effect step key, then by a declared animatable uniform. The initial
effect value set follows the manifest: number, color, `vec2`, and `vec4`. There is no `vec3` because
the manifest declares no `vec3` uniform type. A color string is accepted only when the manifest
declares the channel as `color`; arbitrary strings are not interpolated. The binding resolver
checks every channel against the mounted surface and manifest before execution.

A program cannot select arbitrary RN children. `FxView` still moves one Fabric-invisible managed
wrapper as a unit (rule #9). Multiple independently moving children require multiple explicit fx
surfaces; a future real compound may coordinate those surfaces, but child indices or selectors do
not enter this IR.

### Keyframe tracks

Keyframes use structured channel references, not native key paths:

```ts
type FxAnimationChannel =
  | { target: 'content'; property: FxContentProperty }
  | { target: 'effect'; effect: string; uniform: string };

type FxKeyframe<T> = {
  at: number; // normalized 0...1
  value: T;
  easing?: FxCurve;
};

type FxAnimationTrack =
  | {
      channel: Extract<FxAnimationChannel, { target: 'content' }>;
      keyframes: readonly FxKeyframe<number>[];
    }
  | {
      channel: Extract<FxAnimationChannel, { target: 'effect' }>;
      keyframes: readonly FxKeyframe<FxAnimatableValue>[];
    };
```

`at` is normalized so one graph is independent of milliseconds while `durationMs` fixes the time
axis. Missing zero/end frames capture the channel's presentation value at start and/or retain the
last frame. Content keyframe values are concrete numbers. `origin` and measured `Travel` tokens are
rejected in keyframe tracks because neither is an interpolable sample. The compiler also rejects
unsorted, duplicate, non-finite, or out-of-range key times.

### Marker ordering

A marker is a zero-duration semantic leaf. Reaching it queues its event and completes the leaf;
the next sequence child may start in the same native scheduling turn without waiting for JavaScript
delivery. A marker branch inside `parallel` neither delays siblings nor adds a lasting barrier
participant. When multiple markers share one logical time, the coordinator orders them by their
normalized plan paths, which preserve declaration order. It queues those markers before evaluating
root completion from sibling completions in that turn, so marker events precede a same-time root
completion. A restart repeat emits the marker each time the path is reached. Reverse repeat rejects
every subtree containing a marker because a marker has no value-space inverse.

## Timing families

The program does not pretend springs and timelines are the same:

```ts
type FxTiming =
  | { kind: 'platform' }
  | { kind: 'spring'; ios?: FxIosSpring; android?: FxAndroidSpring }
  | { kind: 'tween'; durationMs: number; curve?: FxCurve };
```

- `platform` chooses each platform's native target-transition default.
- `spring` is completion-by-settle and retains the per-platform parameter blocks ratified in `41`.
- `tween` and `keyframes` are duration-based and compile against a time axis.

Springs have no fabricated fixed duration. A sequence containing a spring is therefore a native
completion graph, not one flattened absolute timeline. A pure duration subtree can be collapsed
into one native timeline/group. This distinction drives the backend optimizer in `37`.

## Validation and normalization

The JS builder validates obvious structural errors and serializes a canonical immutable record.
Native validates again against the mounted target and platform capability set. Rejection leaves the
current presentation unchanged and produces one development error event; it never partially runs.

The compiler rejects:

- an empty program, empty `sequence`/`parallel`, non-positive finite repeat count, or an infinite
  child followed by an unreachable sequence sibling;
- parallel branches that write the same channel concurrently;
- parallel content branches that declare conflicting transform origins;
- an infinite child inside a finite parent that requires completion;
- `reverse` when the subtree contains a spring, any marker, or another
  operation without a deterministic time inverse;
- a content channel the wrapper does not support, an effect key that is absent, or a uniform not
  declared animatable in the manifest;
- layout writes, measured-child selectors, functions, native objects, and per-frame callbacks.

Normalization expands only semantics-preserving sugar. `stagger` is not a primitive: for explicit
multiple program bindings it expands to delays plus parallel branches. It does not grant per-child
ownership to one `FxView`.

## Run and interruption semantics

A surface owns one `FxProgramInstance` at a time:

1. A changed numeric trigger snapshots the canonical program and current target bindings.
2. Native captures the required presentation values and starts the compiled root.
3. A newer trigger invalidates the old run generation before cancellation, emits one root
   interruption, and starts the new snapshot from live presentation values.
4. Lifecycle suspension is not interruption. The coordinator retains the same program cursor while
   each island uses its platform-safe pause or snapshot/cancel/rebase mechanic. Resume continues
   the retained run.
5. Natural completion seats final model values and emits one root completion.

Only explicit `marker` nodes add intermediate JS events. Native child completion is an internal
dependency signal. This keeps event volume semantic and prevents JS from becoming the scheduler.

The canonical event is:

```ts
type FxAnimationEvent = {
  type: 'start' | 'marker' | 'complete' | 'interrupt' | 'error';
  trigger: number;
  marker?: string;
  finished: boolean;
  interrupted: boolean;
};
```

## Reduced motion

The program compiler applies the OS preference before starting:

- a finite program seats its deterministic final values and emits one completion;
- an infinite program parks at its initial stable values and emits no cycle events;
- delays and intermediate markers disappear;
- essential non-spatial effect behavior may gain an explicit future policy, but no initial public
  escape hatch disables the system preference.

The compiler must also observe preference changes for a running infinite program and park it.

## Platform-native lowering law

The program algebra is shared; the executable is not. Each backend uses the strongest native
primitive that preserves the requested semantics:

- pure timed subgraphs become native groups/keyframe timelines;
- spring leaves stay native physics/target envelopes;
- mixed graphs use a native dependency executor around those primitives;
- hosted effect targets may use SwiftUI/Compose animation APIs because fx owns that content;
- wrapped RN content stays UIKit/Core Animation or Android View/property animation—never hosted
  merely to gain a framework animation DSL.

If a platform cannot preserve a requested semantic, lowering rejects it or selects a declared
fallback rung. It never silently changes sequence, overlap, repeat, or cancellation meaning.

## Relationship to the phase prototype

DEF-022 proves five useful mechanics: a serializable ordered descriptor, one private wrapper host,
native completion chaining, generation-guarded successor scheduling, and stable reduced-motion
parking. Its `FxPhaseSequence` is **prototype syntax**, not the final program algebra. It lowers
mechanically to:

```txt
sequence(to(phase[0]), to(phase[1]), ...)
  |> optional repeat(restart)
```

Keep the native evidence and tests. Replace the phase-only coordinator with the generalized
compiler/executor once the program runtime lands; do not grow phase-specific keyframes, parallel,
delay, or effect-uniform fields.

## Decisions

1. **`FxAnimationProgram` is the dynamic execution IR.** `EffectStack` remains visual topology.
2. **The public builder namespace is `fx.animation.*`.** `fx.motion.*` continues to produce target
   shapes (`MotionSpec`), preventing shape/program type confusion.
3. **The minimal algebra is `to`, `keyframes`, `delay`, `marker`, `sequence`, `parallel`,
   `repeat`.** Everything else must be sugar or a separately justified driver.
4. **One program binds to one explicit fx surface.** Content means one managed wrapper; effects
   mean explicitly keyed fx-owned layers/uniforms. No arbitrary child selection.
5. **Runtime-native compilation is required.** User programs are dynamic values, so the motion
   compiler runs natively per platform; this is distinct from build-time shader emission (`03`).
6. **Pure timed subgraphs collapse; mixed spring/time graphs remain dependency graphs.** Never
   invent spring durations to flatten them.
7. **Root events + explicit markers only.** Internal completions never cross the bridge.
8. **Content channels are explicit.** `origin` is static `to` metadata; measured travel is legal
   for `to` and illegal in keyframe samples.
9. **Effect values initially match manifest interpolation types.** Number, color, `vec2`, and
   `vec4` ship together; `vec3` does not exist in the manifest.
10. **DEF-022 is retained as prototype evidence and compatibility input, not the final API.**

## Open questions

- Whether a later `FxAnimationGroup` can coordinate multiple explicit fx surfaces without
  violating one-wrapper ownership or requiring per-frame bridge traffic.
- The versioned serialization/migration policy if programs are persisted beyond one render.

## Sources

- [Core Animation timing and pause/resume](https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/CoreAnimation_guide/AdvancedAnimationTricks/AdvancedAnimationTricks.html)
- Apple [`CAAnimationGroup`](https://developer.apple.com/documentation/quartzcore/caanimationgroup),
  [`CAKeyframeAnimation`](https://developer.apple.com/documentation/quartzcore/cakeyframeanimation),
  and [`UIViewPropertyAnimator`](https://developer.apple.com/documentation/uikit/uiviewpropertyanimator)
- [Android property animation and keyframes](https://developer.android.com/develop/ui/views/animations/prop-animation)
- Android [`AnimatorSet`](https://developer.android.com/reference/android/animation/AnimatorSet)
  and [`SpringAnimation`](https://developer.android.com/reference/androidx/dynamicanimation/animation/SpringAnimation)
- [Expo Modules API](https://docs.expo.dev/modules/module-api/) — view props, events, and lifecycle
- Local source evidence: `tasks/DEF-022/preflight.md`, React Native `Animated.sequence`, and
  Reanimated `withSequence` (orchestration evidence only; their JS/worklet runtimes stay rejected).
