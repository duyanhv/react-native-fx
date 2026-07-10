# DEF-029 — Program IR, builder, and normalization

Type: implement. State: todo. Device: no. Blueprint: Phase P, Unit 16.
Consumes: SPINE-014, SURF-012, MOT-011. Closes: —. Blocked by: DOC-036 docs-closed.

## Goal

Implement immutable `fx.animation.*` builders and normalize them to plan-schema-version-1
`FxPresentationPlan` data without adding a native executor.

## Authority

- Contracts: `0-spine/06`, `3-motion/43`, `1-surface/58`, `0-spine/02`.
- Build decision: `blueprint.md` Unit 16.
- Guides: Code Style, Code Comments, Testing, and Contributing guides.

## Scope

- `to`, `keyframes`, `delay`, `marker`, `sequence`, `parallel`, and `repeat` builders.
- Frozen/value-semantic serializable output and explicit schema version.
- Distinct `planSchemaVersion`, the five content channels, static `origin` metadata, measured
  `Travel` only in `to`, and concrete numeric content keyframe samples.
- Effect values limited to manifest interpolation types: number, color, `vec2`, and `vec4`.
- Stable normalized paths, target table, requirements, write-set and finite/reversible analysis.
- Reject conflicting parallel writes and structurally invalid graphs; order same-time markers by
  normalized declaration path and reject markers under reverse repeat.
- Compatibility normalization from `FxPhaseSequence` to a content-only sequence.

Out: native records, platform compilation, surface binding, effect writers, device work, and
removal of phase code.

## Proof

- headless: TypeScript/build/lint plus pure tests for every operator, immutability, validation,
  paths, content-channel legality, measured-travel/keyframe rejection, value types, same-time
  marker ordering, final-state reduction, serialization, and compatibility normalization.
- device: N/A.
- docs: update `06`/`43`/`58` only if implementation forces a contract correction; never invent
  a silent semantic change in code.

## Checklist

- [ ] spec reviewed against current source tree
- [ ] rules-gated
- [ ] implemented
- [ ] commented
- [ ] headless-done
- [ ] reviewed
- [ ] docs-closed
- [ ] merged
