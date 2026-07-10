# Presentation adapter and compiler roles (ADR)
Status: researched · revised for animation programs
Phase: shipped adapter/runtime shader compiler · next-foundation presentation compiler · deferred shader emitter
Feeds: 02, 06, 37, the build
Owns: the distinct manifest/plan consumers and when each compilation stage runs.

## Why this matters

The old framing reserved “compiler” for build-time MSL/AGSL emission and explicitly excluded motion.
That was sufficient for preset-driven target transitions, but it does not describe a user-authored
animation program. A program is dynamic data that must be validated, bound, partitioned, and lowered
to native platform primitives before it can run.

The repository therefore has several compiler-shaped jobs. Conflating them makes build-time shader
generation, runtime shader compilation, native program lowering, and trivial capability dispatch
look like one architectural fork. They are separate consumers with separate artifacts.

## The four consumers

| Consumer | Input | Runs | Output | State |
|---|---|---|---|---|
| Capability adapter | `CapabilityManifest` + runtime context | JS/native mount | selected rung/native view config | shipped |
| Runtime presentation compiler | `FxPresentationPlan` + bound surface capabilities | native UI/main thread per new program snapshot | `FxExecutablePlan` islands/dependencies | required by `06`/`37` |
| Runtime shader compiler | registered MSL/AGSL source | native registration/use | Metal pipeline / `RuntimeShader` | shipped (DEF-008) |
| Build-time shader emitter | future single-source effect IR | package/app build | MSL + AGSL + optional bindings | deferred (SPINE-008/DEF-001) |

All four consume canonical data, but none replaces another.

## Capability adapter

The adapter reads `02` and chooses an eligible lowering rung by platform, OS, substrate, feature,
and target. It dispatches to hand-written native bindings/renderers. It is intentionally simple and
remains the correct path for platform-native gradients, materials, symbols, and individual effects.

For animation, the adapter supplies target capabilities to the presentation compiler. It does not
walk sequence/parallel/repeat nodes itself.

## Runtime presentation compiler

The user creates `FxAnimationProgram` data at runtime. JS normalizes it to the versioned
`FxPresentationPlan` (`06`); native then compiles it against the actually mounted surface:

```txt
program snapshot
  → target binding + capability selection
  → semantic analysis
  → execution-island partition
  → platform primitive construction
  → native coordinator execution
```

The output is not source code. It is a graph of native animator/timeline/effect-writer objects and
dependencies. Compilation must run natively because it needs live target bindings, platform/API
capabilities, presentation starting values, and renderer types.

This remains compatible with the Expo Modules boundary: one typed plan crosses as a prop, native
owns compilation and frames, and semantic events return. No JSI/C++ or runtime JavaScript engine is
required.

## Runtime shader compiler

Runtime shader registration accepts platform source pairs and compiles them through Metal/AGSL.
This compiler produces pixels machinery, not animation scheduling. An animation program may drive
the registered shader's declared uniforms through an effect target writer, but it never recompiles
the shader per frame or embeds shader source in the program IR.

## Build-time shader emitter

The deferred emitter still solves a different problem: author a novel visual effect once and emit
both platform shader languages/bindings. It remains build-time so it adds no runtime C++/JSI core.

Its trigger is single-source effect-author demand, not animation chaining. The presentation program
work must not reopen DEF-001 or claim that a motion program can generate MSL/AGSL.

## Shared source-of-truth rules

- The capability manifest owns leaf semantics and lowering ladders.
- The presentation plan owns temporal structure and target addresses.
- Effect/shader authoring IR, if built, owns visual expression.
- Platform executable plans, Metal pipelines, and Android runtime shaders are derived artifacts.

No derived artifact becomes a second public vocabulary.

## Decisions

1. **Compiler-style lowering applies to effects and motion.** They compile different IRs and
   artifacts, but both use surface → IR → platform lowering.
2. **The runtime presentation compiler is mandatory for user-authored programs.** It is native,
   dynamic, and emits executable objects rather than code.
3. **The capability adapter remains.** It selects leaf backends and feeds their capabilities into
   program compilation.
4. **Runtime shader compilation remains independent.** Programs animate declared uniforms; they do
   not compile shader source.
5. **The build-time shader emitter remains deferred.** Animation demand does not fire it.
6. **Expo Modules stays the boundary.** One plan/config crosses; no per-frame JS or hand-written JSI.

## Open questions

- Whether native executable-plan templates are cached by structural hash in the first release or
  after device profiling.
- Whether the future shader emitter also emits effect-target metadata consumed by the presentation
  compiler; the manifest remains the public contract either way.

## Sources

- `02-capability-ir-and-lowering.md` — capability manifest and adapter selection.
- `06-presentation-plan-ir.md` — normalized runtime plan.
- `37-animation-program-runtime.md` — native compilation/execution.
- `22-shaders.md` — runtime shader registration/compile.
- `05-native-boundary-decision.md` — Expo Modules boundary.
