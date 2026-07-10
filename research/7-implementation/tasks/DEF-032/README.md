# DEF-032 — Keyed effect targets and native uniform islands

Type: implement. State: todo. Device: yes. Blueprint: Phase P, Unit 19.
Consumes: FX-012, RT-017. Closes: FX-012. Blocked by: DEF-031.

## Goal

Bind stable `EffectStack` keys to typed native effect channels, then execute program tracks through
renderer-specific target writers on both platforms.

## Authority

- Contracts: `1-surface/55`, `2-effects/20`–`24`, `0-spine/06`, `4-runtime/37`.
- Mechanics: both `5-realization/structure.*` presentation-program sections.
- Build decision: `blueprint.md` Unit 19.
- Guides: Code Style, Code Comments, Testing, Device Verification, and Contributing.

## Scope

- One backed keyed effect target per surface for the first slice, with duplicate detection. The
  target registry remains capable of multiple identities, but this task makes no multi-layer
  compositor claim.
- Manifest-backed animatable channel/type lookup.
- Private numeric/color/vector target writers for backed renderers.
- One native effect-frame island batches writes and commits/invalidate-draws once per frame.
- Atomic missing-key/unsupported-type rejection and lifecycle idle/park behavior.
- Remove the unpublished inert `EffectStack.animate()`/`.defaults()` timing metadata and its tests
  without breaking static topology.

Out: arbitrary uniform names, array-index addresses, per-frame bridge writes, remount-per-frame,
and claiming unbacked filter/multi-layer support.

## Proof

- headless: builder/target registry/type tests, native fake-writer tests, package/native builds.
- device: one keyed backed target per surface with numeric plus supported color/vector tracks,
  repeat, rapid retrigger, missing target error, off-window/background idle, reduced-motion park,
  and renderer regressions on iOS/Android.
- docs: close FX-012 only when both platform writers are real and effect docs match the backed set.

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
