# DOC-036 — Native presentation-program architecture

Type: ratify + doc-cleanup. State: merged. Device: no.
Closes: SPINE-014, SURF-012, MOT-011.

## Goal

Replace the incremental phase-rung model with a complete architecture for user-authored
cross-platform animation programs that compile to native iOS and Android primitives. Restructure
the canonical research and implementation plane so the next code task starts from that model.

## Authority

- Rules: `CLAUDE.md`, especially native-owned frames, agnostic vocabulary with native defaults,
  the two substrates, Expo Modules/Fabric, and one managed content wrapper.
- Core contracts: `0-spine/02`, `0-spine/06`, `3-motion/41`, `3-motion/43`, `1-surface/55`,
  `1-surface/58`, `4-runtime/36`, and `4-runtime/37`.
- Mechanics: `5-realization/structure.ios.md` and `structure.android.md` presentation-program
  sections.
- Build dispatch: `7-implementation/blueprint.md` Phase P.
- Guide: `guides/Writing Style Guide.md`.

## Required decisions

1. `EffectStack` owns static visual topology; `FxAnimationProgram` owns time.
2. `FxPresentationPlan` is a separate versioned IR from `CapabilityManifest`.
3. The public algebra is `to`, `keyframes`, `delay`, `marker`, `sequence`, `parallel`, and
   `repeat`.
4. One program binds to one explicit surface: one managed content wrapper plus keyed fx-owned
   effect channels.
5. Native compilation partitions into platform execution islands. Springs stay settle-driven;
   pure timed subgraphs may collapse.
6. DEF-022 remains prototype evidence. Its phase syntax does not freeze the public API.
7. iOS never pauses hierarchical layer time on the React Native carrier. Android springs
   cancel/rebase across lifecycle.
8. The first content-channel set excludes animated origin and measured keyframe samples; Android
   captures spring velocity through update listeners.

## Checklist

- [x] spec'd
- [x] rules-gated
- [x] researched with primary Apple, Android, and Expo sources
- [x] canonical spine/surface/motion/runtime docs restructured
- [x] iOS and Android mechanics pinned in their sole authority docs
- [x] effect docs reconciled to the actual unwired transition state
- [x] implementation blueprint, architecture, data layer, ledger, baseline, and handoff updated
- [x] WIP extraction reclassified as derivation history
- [x] build tasks DEF-029 through DEF-033 created in dependency order without colliding with the
  integration branch's existing reveal task
- [x] docs-closed
- [x] reviewed — consistency/authority sweep, ledger/task uniqueness check, and `git diff --check`
- [x] external architecture verdict integrated — agree with corrections
- [x] merged — integration/0.1.x

## Proof

- headless: Markdown/link/consistency audit; no code changed for DOC-036.
- device: N/A. All runtime behavior stays implementation/device-pending in Phase P.
- docs: SPINE-014, SURF-012, and MOT-011 are true in their owning canonical docs; Phase P and the
  five task specs consume the remaining implementation-pending rows.

## Out of scope

- Implementing or publishing `fx.animation.*`.
- Treating the current DEF-022 code as final API.
- Removing the prototype code before its compatibility migration exists.
- Any JSI/C++, worklet, arbitrary-child, layout-animation, or per-frame JavaScript path.
