# DEF-033 — Public program binding, migration, and mixed-domain proof

Type: implement. State: todo. Device: yes. Blueprint: Phase P, Units 20–21.
Consumes: SURF-012, RT-017, REAL-006, REAL-007. Closes: REAL-006, REAL-007.
Blocked by: DEF-032.

## Goal

Ship the public `fx.animation.*` binding on `FxView` and `<Fx>`, integrate finite presence
programs, migrate the phase prototype, verify the inert effect timing path is absent, and prove
content+effect programs on both platforms.

## Authority

- Contracts: `1-surface/50`, `1-surface/54`, `1-surface/57`, `1-surface/58`, `3-motion/40`,
  `0-spine/06`, `4-runtime/37`.
- Mechanics: both `5-realization/structure.*` presentation-program sections.
- Build decision: `blueprint.md` Units 20–21.
- Guides: Code Style, Code Comments, Testing, Device Verification, and Contributing.

## Scope

- `animation={{program,trigger}}` and `onAnimationEvent` for `FxView`/`<Fx>`.
- Type-level state/program exclusivity and one coherent native plan snapshot.
- Finite `FxPresence` enter/exit program integration without changing React tree ownership.
- Phase compatibility normalization and migration; no phase-only feature growth.
- Mixed content/effect barrier behavior; promote exact alignment to one logical-time island only if
  the declared semantics and device evidence require it.

Out: multi-surface groups, arbitrary children, additive state/program blending, layout writes,
public platform primitive names, or compiler caching without profiling.

## Proof

- headless: public typing/conformance/event/migration tests plus all package/native builds.
- device: content-only and effect-only programs, mixed barriers/alignment, rapid retrigger,
  presence retention, state/press/reveal regressions, touch, background/off-window resume, live
  reduce-motion, and JS-thread stall on iOS/Android.
- docs: close REAL-006/007 only after both full device matrices pass and reconcile the shipped
  public/migration status across canon and the capability baseline.

## Checklist

- [ ] spec/reference preflight
- [ ] rules-gated
- [ ] implemented
- [ ] commented
- [ ] headless-done
- [ ] device-verified
- [ ] reviewed
- [ ] docs-closed
- [ ] merged
