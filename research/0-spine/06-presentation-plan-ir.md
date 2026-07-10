# Presentation plan IR and lowering
Status: researched (architecture) · implementation pending
Phase: next architecture foundation
Feeds: 02, 03, 04, 05, 43, 37
Owns: the normalized cross-domain plan IR and the runtime-compiler boundary.

## Why this matters

The capability manifest (`02`) describes leaf capabilities and platform ladders. It cannot by
itself express sequence, parallel completion barriers, repeat, delays, keyframe tracks, or one run
that targets both a content wrapper and fx-owned effect uniforms.

A user-authored animation therefore passes through three representations:

```txt
FxAnimationProgram            surface value; ergonomic, immutable builder output
        ↓ normalize
FxPresentationPlan            agnostic canonical IR; versioned and target-addressed
        ↓ native platform compile
FxExecutablePlan              private platform execution islands + dependencies
        ↓ execute
native frames                 semantic events only return to JS
```

This is a runtime presentation compiler. It is distinct from `03`'s build-time shader emitter.
Both are compiler-shaped consumers of canonical data, but they run at different times and emit
different artifacts.

## Relationship to the capability manifest

Keep two authorities rather than stretching `CapabilityNode` into a graph language:

- **Capability manifest (`02`)** — which agnostic properties/uniforms exist, their types, which
  platform backends can realize them, substrate/API requirements, and fallback ladders.
- **Presentation plan (this doc)** — when those properties change, how operations depend on one
  another, run/repeat semantics, and which bound target receives each value.

The plan compiler queries the manifest during binding. Structural operators such as `sequence` and
`parallel` are not manifest nodes. The existing `clock` capability is a backend ability used by
timed plan islands, not the complete plan model.

The current type name `Clock` in `02` means a concrete frame source (`timeline`, `display-link`,
`frame-nanos`, and so on), while `clock` also names a driver category. Rename the concrete enum to
`FrameClock` when the manifest schema next changes so the two levels are not conflated.

## Plan envelope

```ts
type FxPresentationPlan = {
  planSchemaVersion: 1;
  root: FxPlanNode;
  targets: readonly FxPlanTarget[];
  requirements: FxPlanRequirements;
};

type FxPlanTarget =
  | { id: 'content'; kind: 'content-wrapper' }
  | { id: string; kind: 'effect'; effectKey: string };

type FxPlanRequirements = {
  finite: boolean;
  reversible: boolean;
  needsPresentationCapture: boolean;
  needsEffectClock: boolean;
};
```

The target table is local to one mounted fx surface. `content` names the one managed wrapper. An
effect target names an `EffectStack` key. No entry can address a React tag, child index, DOM-like
selector, native view pointer, or layout node.

## Normalized nodes

Every node receives a stable path during normalization:

```ts
type FxPlanNodeBase = {
  path: string; // e.g. "root/sequence:0/parallel:1/to:0"
};

type FxPlanNode =
  | FxPlanTo
  | FxPlanKeyframes
  | FxPlanDelay
  | FxPlanMarker
  | FxPlanSequence
  | FxPlanParallel
  | FxPlanRepeat;
```

Paths are semantic diagnostics/event identities, not native keys. A normalized value write uses a
typed target address:

```ts
type FxPlanChannel =
  | { targetId: 'content'; property: FxContentProperty }
  | { targetId: string; uniform: string; valueType: UniformType };

type FxContentProperty =
  | 'opacity'
  | 'scale'
  | 'translateX'
  | 'translateY'
  | 'rotate';
```

These five names are the initial animatable content-channel set. `origin` is static transform
metadata, not an interpolated channel: a `to` leaf may seat it before applying the related
transform, but it never enters a keyframe track. Concurrent content leaves may omit origin or name
the same origin; conflicting active origins reject as conflicting static metadata. Measured
`Travel` tokens are legal in `to` targets and resolve once from the post-layout frame during
instantiation. Keyframe samples are concrete numeric channel values; measured tokens are rejected
because layout-relative keyframe sampling needs separate endpoint and relayout semantics that the
initial plan does not define.

Normalization performs:

1. structural validation and stable path assignment;
2. builder-sugar expansion;
3. channel write-set calculation;
4. finite/infinite and reversible analysis;
5. current-value capture requirements;
6. platform-neutral reduced-motion final-state calculation.

It does not select UIKit, Core Animation, Android Animator, DynamicAnimation, SwiftUI, Compose,
Metal, or AGSL. Those choices belong to native platform compilation.

## Binding

Binding occurs on the platform UI/main thread after all props in a batch have resolved:

1. Match `content` to the surface's managed wrapper, if present.
2. Match effect target ids to stable effect keys mounted on that surface.
3. Look up each property/uniform in the capability manifest.
4. Select an eligible platform rung for the actual substrate, OS, and feature set.
5. Reject the whole plan if a required channel has no semantics-preserving rung.

Binding is atomic. A missing effect or unsupported channel cannot leave a half-animated surface.
Optional future nodes may declare an explicit degradation, but silence is never the fallback for a
required target.

## Platform executable plan

Native compilation partitions the normalized plan into execution islands:

```ts
type FxExecutableIslandKind =
  | 'target-envelope'
  | 'compositor-timeline'
  | 'effect-frame'
  | 'hosted-effect';
```

- **Target envelope** — an interruptible spring/tween leaf using the existing content/effect
  target driver.
- **Compositor timeline** — a closed duration/keyframe subtree the platform can run as one native
  group.
- **Effect frame** — a native logical clock evaluating Metal/AGSL or other uniform tracks.
- **Hosted effect** — a SwiftUI/Compose-owned effect subtree when that framework can preserve the
  exact semantics and fx owns all rendered content.

Dependencies between islands remain explicit. The platform compiler may collapse a subtree only
when doing so preserves completion, interruption, markers, repeat, and reduced-motion semantics.

### Cross-domain synchronization

A content compositor timeline and an effect frame clock may run independently when only their root
completion barrier matters. If the program requires exact frame alignment between wrapper motion
and effect uniforms, the compiler promotes the synchronized subtree to one native logical-time
island. It does not start two unrelated clocks and hope they remain aligned.

Promotion is a performance trade: render-server execution is preferred, but semantic correctness
wins when one timeline must coordinate both domains.

## Snapshot and version semantics

A changed trigger snapshots:

- the plan value and plan schema version;
- target bindings and selected capability rungs;
- platform-native resolved defaults;
- initial presentation values needed by omitted keyframe endpoints;
- reduced-motion state.

Same-trigger prop changes become the next snapshot. A running plan is immutable. Native compiled
templates may be cached by `(structuralHash, capabilitySignature)`, but each run owns fresh starting
values, cursor, generation, and target handles.

`planSchemaVersion` is mandatory from the first public implementation and stays distinct from the
capability manifest's `schemaVersion`. Unsupported versions reject
before disturbing an active run. The package may migrate builder output in JS; native never guesses
how to reinterpret an unknown graph.

## Ownership and boundary classification

The plan stays inside existing boundaries:

- content values target Boundary A's fx-owned presentation wrapper;
- effect values target Boundary B's fx-owned pixels/uniforms;
- Yoga/Fabric layout remains read-only input;
- React owns the mounted child tree;
- JS owns desired program/config and discrete triggers;
- native owns plan state, execution, clocks, and current presentation.

This is not Lane 1 arbitrary per-frame math. One serializable plan crosses once, and native executes
known operators over declared channels. `05`'s rejection of a public native state-machine graph for
continuous source mapping remains intact.

## Compiler failure contract

Compilation produces either a complete executable plan or one typed error:

```ts
type FxPlanError = {
  code:
    | 'invalid-program'
    | 'missing-target'
    | 'unsupported-channel'
    | 'conflicting-write'
    | 'unsupported-composition'
    | 'unsupported-version';
  path: string;
  message: string;
};
```

Development builds warn with path/context. Native emits one semantic error event. Production keeps
content mounted at its current presentation. There is no partial execution and no per-frame error
stream.

## Decisions

1. **The manifest and plan are separate canonical IRs.** Leaves/capabilities live in `02`;
   temporal composition lives here.
2. **The runtime motion compiler is native and dynamic.** It is distinct from build-time shader
   emission.
3. **Plans target one explicit surface's managed content wrapper and keyed fx-owned effects.** No
   arbitrary RN children or native handles.
4. **Binding is atomic and capability-backed.** Unsupported required semantics reject rather than
   approximate silently.
5. **Native compilation uses execution islands.** Pure timed subgraphs may collapse; mixed graphs
   retain explicit dependencies or promote to one logical-time island.
6. **Every plan is versioned and snapshotted per trigger.** Active runs are immutable.
7. **Plan paths are semantic diagnostics, not native identity.**
8. **Content animation starts with five channels.** `origin` remains static transform metadata;
   measured travel resolves only for `to` targets, never keyframe samples.
9. **A future multi-surface compound needs a new ownership decision.** It is not smuggled in as
   child selectors or refs.

## Open questions

- The structural hash algorithm and whether caching starts in the first implementation or only
  after profiling.
- Whether exact cross-domain alignment is required for the first effect-uniform unit or a root
  completion barrier suffices.
- Whether platform feature fallback can be expressed per subtree without making execution
  semantics platform-dependent; the default remains whole-plan rejection.

## Sources

- `02-capability-ir-and-lowering.md` — leaf capabilities and platform ladders.
- `04-state-ownership-and-boundaries.md` — Boundaries A/B/L and the one-wrapper rule.
- `05-native-boundary-decision.md` — thin Expo Modules boundary and Lane 1 ceiling.
- `43-animation-program.md` — public-program algebra and semantics.
- `37-animation-program-runtime.md` — native compiler/executor object model.
- [Expo Modules API](https://docs.expo.dev/modules/module-api/) — typed `Record`, batched view
  props, and view events.
