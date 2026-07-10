# DEF-030 — Native program compiler core and coordinator

Type: implement. State: todo. Device: no. Blueprint: Phase P, Unit 17.
Consumes: RT-017. Closes: —. Blocked by: DEF-029.

## Goal

Decode plan-versioned data and build the compiler/coordinator seam against fake execution islands
before platform content backends, effect targets, or public binding.

## Authority

- Contracts: `0-spine/06`, `4-runtime/31`, `4-runtime/34`, `4-runtime/36`, `4-runtime/37`,
  `4-runtime/51`.
- Build decision: `blueprint.md` Unit 17.
- Expo module skill/guidance plus Code Style, Code Comments, Testing, and Contributing guides.

## Scope

- Typed Expo records using `planSchemaVersion` and atomic prop-batch snapshot.
- `FxTargetRegistry`, `FxProgramCompiler`, `FxProgramCoordinator`, and execution-island seam.
- Hostless fake-island tests for graph scheduling, deterministic marker order, barriers, repeat,
  lifecycle state, and synchronous cancellation callbacks.
- Static target-registry fixtures for content channels and manifest-typed effect channels without
  mounting a renderer.
- Root lifecycle and explicit marker events internally, ready for later surface wiring.

Out: platform animator objects, managed-wrapper execution, device work, effect writers, public
`animation` props, exact mixed-domain synchronization, JSI/C++, and arbitrary child addressing.

## Proof

- headless: Swift/Kotlin compiler/coordinator tests, package gates, and both native library/app
  builds.
- device: N/A; fake islands prove scheduling while DEF-031 owns native backend/device proof.
- docs: keep RT-017 implementation-pending until DEF-031 executes the compiler against both peer
  content backends.

## Checklist

- [ ] spec/reference preflight
- [ ] rules-gated
- [ ] implemented
- [ ] commented
- [ ] headless-done
- [ ] reviewed
- [ ] docs-closed
- [ ] merged
