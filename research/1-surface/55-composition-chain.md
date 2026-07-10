# Surface: static effect topology
Status: shipped (single backed render target) · researched (multi-layer topology)
Phase: v1 topology · animation programs build next
Feeds: the public package; consumes 02, 20–24; pairs with 58
Owns: `fx.effect.*` → `EffectStack`, the static topology of fx-owned visual layers.

## Why this matters

`EffectStack` answers one question: **which fx-owned visual layers exist, in what order, and
under which stable keys?** It does not answer when a value changes. User-authored time lives in
`FxAnimationProgram` (`43`/`58`) and the native program runtime (`37`).

Keeping those topologies separate prevents an effect builder from becoming a half-render-tree,
half-timeline object. It also gives the runtime a stable address for an effect uniform while the
program remains reusable.

```tsx
const look = fx.effect
  .mesh({ key: 'background', palette: 'aurora' })
  .glow({ key: 'halo', intensity: 0.2 })
  .blur({ key: 'soften', radius: 8 });

const pulse = fx.animation.sequence([
  fx.animation.to({ effects: { halo: { intensity: 1 } } }),
  fx.animation.to({ effects: { halo: { intensity: 0.2 } } }),
]);

<Fx effect={look} animation={{ program: pulse, trigger: run }} />
```

`<Fx>` remains one component. It accepts a string effect id or an `EffectStack`; there is no
`FxLayer` component. An interactive effect still uses `interactionMode` on the same surface. That
surface owns the effect and its recognizer; `FxPressable` owns feedback for developer content.

## Data model

The builder has value semantics. Each call returns a new immutable stack.

```ts
type EffectKey = string;

interface EffectStep {
  key?: EffectKey;
  node: 'fill' | 'shader' | 'material' | 'filter' | 'symbol';
  uniforms: Record<string, unknown>;
}

interface EffectStack {
  steps: readonly EffectStep[];
}
```

An addressable step requires a developer-authored stable `key`. It is not a React key, a native
view tag, or an array index. The normalized presentation plan addresses its channel as
`effect:<key>.<uniform>` (`06`). Duplicate keys reject before native execution. A static step that
no program references may omit the key. The builder must never make an array index part of the
serialized public contract.

`node` excludes `motion`. Motion channels are properties of the managed content wrapper or an
fx-owned effect target. A spring is an execution policy, not a visual layer.

## Current shipped scope

The shipped builder supports one backed render target. `fx.effect.glow`, `.glass`, and `.mesh`
produce an immutable stack consumed by `<Fx effect={stack}>`. A second render-target call currently
warns and keeps the first step because the multi-layer native compositor is not built.

The current `.animate()` and `.defaults()` methods record `Transition` values but no native
effect-transition executor reads them. They are **prototype residue, not a frozen contract**. The
keyed effect-target task removes them before public program binding; timing intent moves to
`fx.animation.*`:

```ts
// Prototype syntax: recorded but not executed.
fx.effect.glow().animate({ duration: 400 });

// Canonical syntax: an explicit program targets a stable effect channel.
fx.animation.to(
  { effects: { halo: { intensity: 1 } } },
  { kind: 'tween', durationMs: 400 },
);
```

No compatibility promise should preserve inert timing metadata. The phase prototype follows the
same rule: preserve its runtime findings, not its temporary syntax (`43`).

## Composition rules

- Steps composite bottom to top in declaration order.
- A modifier applies to the fx-owned result before it, never to arbitrary React Native children.
- `symbol` is terminal and self-contained. A stack containing a symbol contains no other render
  target, although supported modifiers may apply to the symbol.
- `content-distort` remains the gated Android opt-in. iOS never hosts React Native content to
  sample or distort it.
- The whole resolved stack crosses the Expo Modules boundary as data. JavaScript never sends a
  layer or uniform update per frame.

## Builder and program separation

| Namespace | Produces | Owns |
|---|---|---|
| `fx.effect.*` | `EffectStack` | Static fx-owned visual topology and stable target keys |
| `fx.motion.*` | `MotionSpec` | One agnostic transform/opacity target shape |
| `fx.animation.*` | `FxAnimationProgram` | Sequence, parallelism, keyframes, repetition, delays, and markers |

`transition` remains a convenience timing override on preset/state surfaces. It does not become a
second general timeline. Presets, state transitions, presence, and user programs eventually lower
to the same native executable model (`37`).

## Decisions

1. **`EffectStack` is static visual topology.** It contains layers and stable keys, never temporal
   control flow.
2. **`fx.animation.*` owns dynamic composition.** Sequence, parallel, repeat, delay, keyframes,
   and markers do not belong in the effect builder.
3. **Addressable effect targets use explicit stable keys.** Static unaddressed steps may omit one.
   Programs never address array indices, React keys, selectors, or native refs.
4. **`<Fx>` stays one adapter.** String and stack forms mount through the same surface; no
   configuration-only JSX compound ships.
5. **`motion` is not an effect step.** `MotionSpec`, `EffectStack`, and `FxAnimationProgram` remain
   non-interchangeable types.
6. **The inert `.animate()` and `.defaults()` records are removed with keyed effect targets.** The
   unpublished records do not receive a deprecation path or remain as a second timing vocabulary.
7. **Multi-layer composition remains honest.** Until a native compositor mounts every selected
   step, the public implementation exposes only the backed single-target subset.

## Open questions

- Decide whether a program can target a semantic group of keys after one concrete use case proves
  that explicit addresses are too verbose. Do not add selectors speculatively.
- Build and device-prove the multi-layer compositor before claiming full `EffectStack` support.

## Sources

- `02` supplies effect leaves and platform lowering eligibility.
- `06`, `43`, `58`, and `37` own temporal composition, the public builder, and native execution.
- `20`–`24` own the semantics of each effect capability.
