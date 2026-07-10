# DEF-022 — `clock.phase` content sequence

Type: `implement` · Device: `yes` · Consumes: — · Closes: — · Blocked by: —

## Goal

Ship the first `clock` rung as a real content consumer: `FxView` phase mode sequences named
transform/opacity targets over one fx-owned wrapper on iOS and Android. JS sends an ordered
descriptor plus a discrete numeric `trigger`; native owns every spring frame, advances the chain
from completion callbacks, and returns phase-boundary events only.

This task narrows the original deferred row to `clock.phase`. It does not build explicit
value-at-time keyframes or per-child stagger. Those remain a later `clock.keyframes` task after this
phase rung passes its device gate.

## Public contract

`FxView` has two mutually exclusive modes:

```tsx
<FxView state="selected" preset="lift">...</FxView>

<FxView
  phase={{
    trigger: run,
    phases: [
      { phase: 'rest', motion: fx.motion.identity() },
      { phase: 'lift', motion: { scale: 1.04, translateY: -8 } },
      { phase: 'settle', motion: fx.motion.identity() },
    ],
  }}
  onPhaseChange={record}
>
  ...
</FxView>
```

Exact types:

```ts
type FxPhase = { phase: string; motion: MotionSpec };
type FxPhaseSequence = {
  trigger: number;
  phases: readonly [FxPhase, FxPhase, ...FxPhase[]];
  repeats?: boolean;
};
type FxPhaseChange = {
  phase: string;
  index: number;
  finished: boolean;
  interrupted: boolean;
  sequenceFinished: boolean;
};
```

- The first phase seats the initial value. Native then animates each later phase in order.
- A changed `trigger` restarts from the current presentation value. It never blindly snaps through
  an in-flight sequence.
- The active sequence snapshots `phases` and `repeats` when `trigger` changes. Config changes with
  the same trigger apply to the next run.
- `repeats` loops last → first natively. Reduced motion seats a one-shot at its final phase and a
  repeating sequence at its first phase; it never spins an instant loop.
- `onPhaseChange` fires at semantic boundaries only. A settled phase reports `finished:true`; a
  superseded in-flight phase reports `finished:false, interrupted:true`; the final phase of a
  one-shot also reports `sequenceFinished:true`.
- Fewer than two phases or duplicate/empty phase names reject the descriptor with a development
  warning. The content stays mounted and unchanged.
- The first rung accepts opacity, scale, fixed numeric translation, and rotation about the center.
  Measured-edge travel and an explicit transform origin reject the descriptor instead of silently
  approximating a target before layout.

## Native mechanic

`FxView.tsx` selects one of two private hosts. State mode keeps `FxStateView` unchanged. Phase mode
uses a new `FxPhaseView` over `FxNativeView`, copying the device-proven intermediate-container
mounting pattern from `FxStateView`. A new `FxPhaseCoordinator` resolves each `MotionSpec` to an
`FxAnimationVector` and advances the existing `FxAnimationDriver` from its completion callback.

iOS uses the existing render-server-first `UIView.animate(springDuration:bounce:)` path for each
phase, with the existing `SwiftUI.Spring` display-link handoff only on retarget. Android uses the
existing `SpringAnimation.animateToFinalPosition` path. RN content is never hosted in SwiftUI or
Compose to gain phase APIs.

Trigger retarget does not pre-cancel: it emits the active phase's interrupted boundary, replaces
the run generation, and calls the existing driver with phase zero so iOS and Android preserve the
live presentation value and velocity. Lifecycle pause is different: it freezes via `cancel()` at
the presentation value without emitting, retains the same phase target, and retargets it on resume.

Each successful completion records the settled boundary synchronously, then posts the successor to
the main/UI queue. The posted advance captures the run generation and expected index, so a trigger,
pause, or newer completion invalidates stale work before it can mutate the driver's listeners.
Reduced motion bypasses the completion chain. A repeating snapshot whose vectors all resolve equal
also parks at phase zero, avoiding an immediate-completion loop. A repeating sequence therefore
produces no frames off-window or while the app is backgrounded.

## Scope guard

- No `clock.keyframes`, explicit time fractions, durations per frame, or custom frame math.
- No per-child sequence or stagger. One fx-owned wrapper moves as a unit.
- No flow-layout animation and no Yoga writes.
- No imperative `ref.fire()`; `trigger` is declarative and discrete.
- No SwiftUI/Compose names above native lowering.
- No shared-object, JSI, C++, worklet, or per-frame bridge traffic.
- No effect-uniform phase target in this first consumer; it is additive after content verifies.
- No measured-edge phase travel or non-center origin in this first rung.
- No timing-expert surface in this task. Each platform keeps the shipped native spring default.

## Preflight

The design preflight lives in [preflight.md](./preflight.md). Verdict: proceed with corrections.
It compares the completion-driven coordinator with the shipped fx driver and the React Native/
Reanimated sequence precedents, filters out JS/worklet/C++ scheduling, and feeds the lifecycle,
generation, reentrancy, and reduced-motion corrections into the platform mechanics before code.

## Proof

```text
Proof:
- headless: package tsc/build/lint/test; swift-format lint; example tsc; Android
            :react-native-fx:compileDebugKotlin and :app:assembleDebug; pod install followed by
            iOS xcodebuild. Tests cover phase descriptor validation/wire ordering, manifest clock
            rungs, both module registrations, and public event remapping.
- device:   iOS simulator and physical Android. Run a rest → lift → overshoot → settle chain;
            verify order and one final event, rapid trigger interruption without a snap, native
            repeat, reduced-motion steady degradation, touch-through, and off-window/background
            pause-resume. Reconfirm state-mode FxView on both platforms.
- docs:     `41` exact phase descriptor and event semantics; `40` down/up channel + mapping;
            `57` mutually exclusive FxView mode; `02` clock node/rung schema; both `structure.*`
            mechanic homes; manifest; blueprint/progress; V2 capability baseline.
```

## Authority links

```text
Subtask: clock.phase content sequence (DEF-022)
- Contract anchors:  02 decisions 14/17 (clock driver + lowering chain), 41 decision 15 (phase
                     before keyframes; hybrid timing; platform primitives private), 40 (discrete
                     triggers and semantic events), 57 (FxView owns one managed content wrapper),
                     04/33 (reads layout, never writes; no per-child ownership), 34 (native
                     interruptible driver), DOC-034 (principle-only guardrail now pulled by a real
                     consumer).
- Decision:          fx-original coordinator over shipped drivers. Use a dedicated private
                     FxPhaseView behind FxView phase mode so the state coordinator remains
                     unchanged. REJECT SwiftUI/Compose hosting of RN content, JS/worklet sequence
                     scheduling, per-child orchestration, and explicit keyframes.
- Reference (HOW):   FxStateView.{swift,kt} (managed-wrapper host), FxAnimationDriver.{swift,kt}
                     (native frames + retarget), FxStateViewCoordinator.{swift,kt} (snapshot and
                     event conventions), local React Native Animated.sequence and Reanimated
                     withSequence implementations (orchestration/cancel evidence only; reject
                     their JS/worklet/C++ mechanisms).
- Guides:            Code Style, Code Comments, Testing, Device Verification, Writing Style,
                     Contributing, and the subtask lifecycle.
- Rules gate:        #1/#8 native frames and discrete events; #2 agnostic phase vocabulary and
                     native defaults; #3 expo-view for content motion; #4 no hosted RN content;
                     #5 presentation wrapper, not a UI kit; #6 iOS/Android peers; #7 Expo Modules;
                     #9 one wrapper above Yoga with no per-child or layout ownership.
- Device-verify:     ordered phase motion, repeat, interruption, reduce motion, touch, and lifecycle
                     on both platforms; state-mode regression.
- Done when:         the public descriptor lowers to both private native hosts, all headless gates
                     pass, the device runbook exists, mechanics and surface docs match the code,
                     and the task rests at headless-done for the human device gate.
```

## Lifecycle

- [x] spec'd
- [x] rules-gated
- [x] implemented
- [x] commented
- [x] headless-done (2026-07-10 — package + both native app builds green; 198/198 tests;
  `evidence/headless.md`)
- [ ] device-verified
- [ ] reviewed
- [ ] docs-closed
- [ ] merged
