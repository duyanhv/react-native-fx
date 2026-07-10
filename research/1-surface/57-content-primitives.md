# Surface: content primitives
Status: implemented (state/press/group) · phase prototype headless-built · program mode specified
Phase: v1 state surface · v2 presentation-program surface
Feeds: the public package; consumes 41, 54, 56, 58
Owns: the content primitives — `FxView`, `FxPressable`, `FxGroup`/`FxItem`.

## Why this matters

These are **layer 2** (`50`) for *content* — they wrap *your* views and animate them. (The
*effect* primitive `<Fx>` lives in `55`; the presence primitive `FxPresence` in `54`.) They
use the shared, scoped prop language (`50`): `preset` is platform-idiomatic, `motion` is the
explicit shape override (a typed map), `transition` is timing, `effect` is an `EffectStack`.

## The primitives

### `FxView` — content with state- or program-driven presentation

Wraps content and animates its **mounted-state** transform, driven by a discrete `state`
(`40`). Touch-safe (transform/opacity on a managed wrapper, `04`/`33`).

```tsx
<FxView
  preset="lift"                            // platform-idiomatic state behavior (56)
  state={selected ? 'selected' : 'idle'}   // discrete target (FxView-only); native eases
  motion={{                                // explicit override — a map of mounted STATES (41)
    idle:     fx.motion.identity(),
    selected: fx.motion.scale({ to: 1.03 }),
  }}
  effect={fx.effect.glow()}                // optional visual layer — EffectStack (55)
  transition={{ spring: 'native' }}        // Transition — timing only
>
  <MyCard />                               {/* YOUR component — fx wraps it, never replaces it */}
</FxView>
```

`preset` is the platform-idiomatic default; `motion` (a map keyed by **mounted state**, not
lifecycle phase — that distinction is real, `41`) overrides the shape; `state` is the live
target. fx wraps *your* card — it does not ship a `<Card>`. Fallback per key:
`userMotion[state] ?? presetMotion[state] ?? identity` (`41`).

The general animation mode runs a user-authored native program over the same one-wrapper ownership
boundary:

```tsx
const bounce = fx.animation.sequence([
  fx.animation.to({ content: { scale: 1.04, translateY: -8 } }),
  fx.animation.to({ content: fx.motion.identity() }),
]);

<FxView animation={{ program: bounce, trigger: run }}>
  <MyCard />
</FxView>
```

`animation` is mutually exclusive with the preset/state convenience mode for the first release.
It may target the one managed content wrapper and stable keyed fx-owned effects attached to the
same surface. It cannot address arbitrary React children, selectors, or native refs (`58`).

The existing phase mode is a headless-built prototype of the content-only completion chain:

```tsx
<FxView
  phase={{
    trigger: run,
    phases: [
      { phase: 'rest', motion: fx.motion.identity() },
      { phase: 'lift', motion: { scale: 1.04, translateY: -8 } },
      { phase: 'settle', motion: fx.motion.identity() },
    ],
    repeats: false,
  }}
  onPhaseChange={recordBoundary}
>
  <MyCard />
</FxView>
```

Its generation guards, completion ordering, interruption behavior, lifecycle parking, and
reduced-motion behavior are retained as backend evidence. `phase`, `FxPhaseSequence`, and
`onPhaseChange` are compatibility syntax during the rework, not the final chain API. Normalize them
to `sequence(to(...))` and migrate consumers to `animation` before the public surface freezes
(`43`/`58`).

### `FxPressable` — native press feedback

Wraps content and runs the **platform's** press response natively (no per-frame JS),
surfacing semantic events. Owns the **press recognizer + cancellation + press events** — a
real runtime concern, which is why it is its own component, not an `FxView` flag.

```tsx
<FxPressable feedback="native" onPress={…}><MyButton/></FxPressable>
```

`feedback` (the press-behavior bundle) selects the platform press motion (the law). fx wraps
*your* button — it does not ship a `<Button>`. (Interactive *effects* — a touch-reactive
shader — are `<Fx interactionMode>` in `55`, not this.)

### `FxGroup` / `FxItem` — the honest compound

The one honest compound (`50`): each `FxItem` **contributes a real native glass surface**
that morphs between siblings (`21`). `FxItem` itself is JS-only — the glass *is* the surface,
and the system merges the sibling surfaces; the item need not be its own native view.

```tsx
<FxGroup>
  <FxItem><Fx effect="glass"/></FxItem>
  <FxItem><Fx effect="glass"/></FxItem>
</FxGroup>
```

## Decisions

1. **Content vs effect by runtime ownership** — `FxView`/`FxPressable` own *content*
   presentation (wrap + animate *your* views, `04`); effects (`<Fx>`) are `55`. **fx wraps
   any UI kit and never ships `<Toast>`/`<Button>`/`<Card>`** — the semantic layer is
   `preset`/`feedback` (`56`).
2. **`FxView` has mutually exclusive state and animation modes initially.** State mode uses
   `preset` + a mounted-state `motion` map + `transition`. Animation mode binds one
   `FxAnimationProgram`. Both modes may accept an `EffectStack`, rendered behind content in the
   current composition. The phase-only mode is prototype compatibility syntax and must not freeze
   the general surface.
3. **`FxPressable` is its own component** — it owns the press recognizer/cancellation/events,
   not just motion, so folding it into `FxView` would make a kitchen sink. (Shared native
   base internally; clear public API.)
4. **`FxGroup`/`FxItem` is the only honest compound** — each item contributes a real native
   glass surface; `FxItem` is JS-only (no native view of its own), the glass is the surface and
   the system merges siblings. Shipped + device-verified (U14-001, 2026-06-22).
5. **Scoped props** — `state` and `animation` belong to `FxView` and are initially mutually
   exclusive; `feedback` belongs to `FxPressable`. Every content mode wraps all children into one
   managed wrapper, with no per-child motion (`33`/`05`).
6. **`FxGroup` morph scope is glass-only in V1.** Cross-item morph is supported only for
   the `material` (glass) effect, via the system glass container on iOS 26+ (the UIKit
   container effect; mechanics in `structure.ios.md`).
   No other effect nodes (`fill`, `shader`, `symbol`, `filter`) support cross-item morph
   in V1. The merge-threshold and `spacing` contract is system-owned in V1; explicit
   `spacing` control is deferred to V2. Below iOS 26, `FxGroup` renders individual glass
   views without morphing (`.ultraThinMaterial` fallback). Android uses its own material/
   blur fallback (no morphing); the exact mechanic is owned by `structure.android.md`.

## Open questions

- **`FxView` state vocabulary** — **resolved.** Ratified as `idle` · `selected` for `lift` (DOC-005); shipped + device-verified (U12-001, 2026-06-21). The per-platform `lift` `MotionSpec` defaults are seeded and diverged per the law: iOS `scale 1.03` + `translateY -3pt`, Android `scale 1.04` + `translateY -6dp` (density-scaled). Provisional magnitudes, tuned at the device gate; mechanics in `structure.{ios,android}.md`. (MOT-001 shipped only the `transient` presence catalog; this is the first `FxView` state entry.)
- **`FxPressable` `feedback` values** — **resolved.** Ratified as `native` (DOC-005); shipped + device-verified (U13-001, 2026-06-20). The per-platform realization: iOS a scale/opacity press-in spring; Android a full-cover material ripple driven via the container's pressed-state path (the shared `FxPressHandler` FSM owns gesture arbitration). Mechanics in `structure.{ios,android}.md`.
- **`FxGroup` morph scope** — **resolved (DOC-006, 2026-06-10).** Glass-only in V1; system-owned merge contract. See Decision 6 above. Shipped + device-verified (U14-001, 2026-06-22): iOS 26 sibling glass morphs through the UIKit container; Android renders individual material (no morph), the ratified shape-native divergence.
- The phase prototype remains useful device evidence, but its gate no longer decides the public
  architecture. The program runtime tasks generalize it across content and effect targets (`37`).

## Sources

- `50` (the layers + scoped prop language), `54` (FxPresence — presence sibling), `55`
  (`<Fx>` effects + interactive surface), `41` (`fx.motion`/`MotionSpec`, the law + fallback),
  `58` (the animation surface), `56` (`preset`/`feedback`), `21` (glass morph →
  `FxGroup`/`FxItem`), and `40` (the state channel).
