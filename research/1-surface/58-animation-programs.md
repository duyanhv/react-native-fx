# Surface: user-authored animation programs
Status: researched (API architecture) · implementation pending
Phase: next architecture foundation
Feeds: the public package; consumes 43, 41, 55, 40
Owns: `fx.animation.*`, `FxAnimationProgram`, and the surface binding contract.

## Why this matters

The platform-native presets remain the front door, but they cannot be the ceiling. A developer
must be able to wrap their own React Native content or fx effect, describe a complete animation
chain, and get a native iOS/Android realization without authoring Swift, Kotlin, shaders, worklets,
or frame callbacks.

The API therefore has two levels:

1. `preset`/`state`/presence for platform-native behavior defaults;
2. `fx.animation.*` for a user-authored declarative program.

Both lower through the same runtime. Presets expand to private programs; custom programs are not a
second animation engine.

## The builder

`fx.animation.*` is an immutable value builder over the algebra in `43`:

```ts
const bounce = fx.animation.sequence([
  fx.animation.to({
    content: { scale: 1.06, translateY: -8 },
  }),
  fx.animation.parallel([
    fx.animation.to({ content: { scale: 0.98, translateY: 2 } }),
    fx.animation.to({ effects: { halo: { intensity: 1 } } }, {
      kind: 'tween',
      durationMs: 160,
    }),
  ]),
  fx.animation.to({
    content: fx.motion.identity(),
    effects: { halo: { intensity: 0.35 } },
  }),
]);
```

The methods are:

```ts
fx.animation.to(values, timing?)
fx.animation.keyframes({ durationMs, tracks })
fx.animation.delay(durationMs)
fx.animation.marker(name)
fx.animation.sequence(children)
fx.animation.parallel(children)
fx.animation.repeat(child, { count, mode? })
```

The builder returns plain, frozen, serializable data. It does not capture closures, refs, hooks,
native objects, or component instances.

## Binding to developer content

`FxView` remains the wrapper around arbitrary user content. Animation mode binds one program to
the one managed wrapper and any keyed effect decoration owned by that surface:

```tsx
const [run, setRun] = useState(0);

<FxView
  effect={fx.effect.glow({ key: 'halo', intensity: 0.35 })}
  animation={{ program: bounce, trigger: run }}
  onAnimationEvent={record}
>
  <YourCard />
</FxView>
```

Changing `trigger` starts a new snapshotted run from the live presentation. Re-rendering with the
same trigger updates the pending program for the next run and does not mutate the active snapshot.
The content remains the developer's component; fx owns only its presentation wrapper.

The initial `FxView` surface has two mutually exclusive control modes:

```ts
type FxViewProps = FxViewSharedProps & (
  | FxViewStateMode
  | FxViewAnimationMode
);

type FxViewAnimationMode = {
  animation: FxAnimationBinding;
  state?: never;
  preset?: never;
  motion?: never;
  onAnimationEvent?: (event: FxAnimationEvent) => void;
};
```

This prevents a state driver and a program from writing the same content channels concurrently.
A future explicit composition rule may allow a state base plus an additive program, but no implicit
channel priority ships.

## Binding to effects

`<Fx>` accepts the same program when every referenced target is an effect key/uniform:

```tsx
const shimmer = fx.animation.repeat(
  fx.animation.keyframes({
    durationMs: 1200,
    tracks: [{
      channel: { target: 'effect', effect: 'surface', uniform: 'intensity' },
      keyframes: [
        { at: 0, value: 0.25 },
        { at: 0.5, value: 1 },
        { at: 1, value: 0.25 },
      ],
    }],
  }),
  { count: 'infinite', mode: 'restart' },
);

<Fx
  effect={fx.effect.glow({ key: 'surface', intensity: 0.25 })}
  animation={{ program: shimmer, trigger: version }}
/>
```

An effect step intended as an animation target requires a stable `key`. Static unaddressed steps
may omit one. Keys are local to one surface,
must be unique, and never become React keys or native view ids. The manifest declares which
uniforms are interpolable and their value types.

Runtime-registered shaders participate through their declared uniforms. Developers still author
MSL/AGSL for a custom shader; they do not author the animation frame loop that drives its semantic
uniforms.

## Presets and presence compile to the same program

The semantic front doors stay concise:

```tsx
<FxPresence visible={open} preset="transient">...</FxPresence>
<FxView state={selected ? 'selected' : 'idle'} preset="lift">...</FxView>
```

Native resolution expands those presets/state transitions to program leaves using platform-native
shape and timing. A custom presence program is additive:

```tsx
<FxPresence
  visible={open}
  animation={{ enter, exit }}
>
  ...
</FxPresence>
```

Presence owns retention/unmount; the supplied programs own only enter/exit presentation. They must
be finite. Exit completion remains the unmount handshake.

## Events, not callbacks

Programs contain marker names, never JS functions:

```tsx
const program = fx.animation.sequence([
  fx.animation.to({ content: { opacity: 1 } }),
  fx.animation.marker('revealed'),
  fx.animation.delay(600),
  fx.animation.to({ content: { opacity: 0 } }),
]);
```

`onAnimationEvent` receives root start/complete/interrupt/error plus explicit markers. A marker may
trigger application work, but JS does not start the next node—the native executor already did.
This preserves the native frame and scheduling contract.

## Why `fx.animation`, not more `fx.motion`

The public builder families stay type-distinct:

| Namespace/type | Meaning |
|---|---|
| `fx.effect.*` → `EffectStack` | Static fx-owned visual topology |
| `fx.motion.*` → `MotionSpec` | One content presentation target/shape |
| `fx.animation.*` → `FxAnimationProgram` | Dynamic native execution topology |
| `fx.source.*` → `SourceSpec` | Native continuous input binding |

Putting `sequence` or `repeat` on `MotionSpec` would mix a value with a scheduler. Putting
`.animate()` on `EffectStack` mixes visual topology with execution. The pre-publish migration is:

- remove the currently inert `EffectStack.animate()` / `.defaults()` timing records in the keyed
  effect-target task; the unpublished surface needs no compatibility deprecation;
- move real timing to `fx.animation.to`/`keyframes` nodes;
- retain no second timing path after removal.

## The phase prototype migration

`FxView phase={{ trigger, phases, repeats }}` is not extended into the final surface. It becomes a
temporary compatibility input that normalizes to an `FxAnimationProgram`. The final public door is
`animation={{ program, trigger }}` because it can express phase sequences, keyframes, parallel
branches, delays, repeats, markers, and effect targets without adding a new prop for every rung.

## Decisions

1. **`fx.animation.*` is the user-authored chain builder.** It returns immutable serializable IR.
2. **`FxView animation` binds a program to arbitrary developer content through one managed
   wrapper.** No child selectors or per-child control.
3. **`<Fx> animation` binds the same program to keyed fx-owned effect uniforms.**
4. **State mode and animation mode are initially exclusive.** Channel composition must be explicit
   before it can become additive.
5. **Programs contain marker data, never callbacks.** Native remains the scheduler.
6. **Presets and presence compile through the same program runtime.** Custom programs are not a
   parallel engine.
7. **`EffectStack.animate()` and `.defaults()` are removed before program binding ships.** The
   unpublished inert records do not earn a deprecation contract; visual and execution topology
   stay separate.
8. **The phase-only surface is prototype/compatibility syntax, not the extensibility model.**

## Open questions

- Whether `FxPresence animation` accepts only `{enter, exit}` or a lifecycle-keyed program map that
  can later add interruption policies.
- Whether program construction needs a JSX-free tagged template or only the value builder; the
  builder is the default because programs are config, not real child views.

## Sources

- `43-animation-program.md` — canonical algebra and execution semantics.
- `41-motion-vocabulary.md` — `MotionSpec` and platform-native timing law.
- `55-composition-chain.md` — static effect topology.
- `40-motion-reactivity-and-data-flow.md` — discrete triggers and semantic events.
- [Expo Modules API](https://docs.expo.dev/modules/module-api/) — view props and events.
