# DEF-022 — references preflight

## Frame

Mechanic: a private `FxPhaseView` owns one intermediate wrapper carrying RN content. A native
coordinator snapshots an ordered phase descriptor on a discrete trigger change and advances the
existing interruptible spring driver only from native completion callbacks. iOS targets the
wrapper through UIKit/Core Animation; Android targets it through `SpringAnimation`. The public
surface contains no platform framework names.

Verdict question: does completion-driven native chaining over one managed wrapper preserve
retarget, cancellation, lifecycle, and event ordering without JS/worklet/C++ scheduling?

Hard constraints: native owns frames (#1/#8); RN content stays on `expo-view` (#3/#4); both
platforms implement the same agnostic phase contract (#2/#6); Expo Modules only (#7); one wrapper,
no Yoga writes or per-child control (#9).

References:

1. Shipped `FxAnimationDriver` + `FxStateView`/coordinator on both platforms.
2. React Native `Animated.sequence` orchestration and cancellation.
3. Reanimated `withSequence` orchestration and cancellation.

## Findings

### Convergence

- React Native keeps one cursor and starts the successor only after the active child reports
  `finished:true` (**references/react-native/packages/react-native/Libraries/Animated/
  AnimatedImplementation.js:305-349**). Its tests cover ordered start, active-child interruption,
  stop, resume, and restart (**Animated-test.js:319-418**).
- Reanimated snapshots an ordered child array, keeps one `animationIndex`, copies the current value,
  and starts the successor from that value only after completion (**references/reanimated/packages/
  react-native-reanimated/src/animation/sequence.ts:71-75,107-158**).
- The shipped fx drivers already supply the native analogue. iOS suppresses obsolete render-server
  completions by envelope id and retargets from the presentation value with carried velocity
  (**packages/ios/FxAnimationDriver.swift:49-76,143-175**). Android retargets running
  `SpringAnimation`s through `animateToFinalPosition` and completes only the newest multi-axis
  envelope (**packages/android/src/main/java/expo/modules/reactnativefx/FxAnimationDriver.kt:
  60-103,147-159**).
- `FxStateView` proves the one-wrapper host on both platforms, including Android's full child-routing
  and explicit measure/layout contract (**packages/ios/FxStateView.swift:18-45,80-102**;
  **packages/android/src/main/java/expo/modules/reactnativefx/FxStateView.kt:21-63,95-174**).

### Corrections

- Trigger restart calls the driver directly instead of pre-canceling. That preserves iOS's
  presentation/velocity handoff and Android's live spring velocity. It emits the active phase's
  interruption before retargeting.
- Lifecycle pause is a separate path: freeze through driver `cancel()`, retain the same target and
  index without an event, then retarget it on resume. The shipped driver-only `pause()` is
  insufficient for a chain because iOS leaves a Core Animation envelope committed and Android's
  pause is intentionally a no-op (**FxAnimationDriver.swift:91-115**;
  **FxAnimationDriver.kt:131-145**).
- The coordinator owns a run generation and expected phase index. It posts successor starts to the
  main/UI queue and ignores stale posted advances. This prevents reentrant listener mutation and
  separates trigger supersession, pause, and natural completion.
- Synchronous completion is explicit: iOS completes synchronously for reduced motion, an unavailable
  spring, or a paused start (**FxAnimationDriver.swift:54-68**); Android does so for reduced motion
  or an already-seated target (**FxAnimationDriver.kt:64-68,99-102**). The coordinator queries
  effective motion suppression and seats the steady reduced-motion result without entering the
  chain.
- An all-equal repeating snapshot parks at phase zero. Otherwise Android's already-at-target path
  could create an endless immediate-completion event-loop cycle.
- Only the active phase emits interruption. Reanimated fans cancellation to every unfinished child
  (**sequence.ts:93-105** and **callbackCascade.test.tsx:47-70,108-121**); that behavior is rejected
  because fx reports semantic boundaries, not queued implementation children.

### Rule filter

- React Native schedules the cursor and next child in JS and explicitly marks `sequence` non-native,
  rejecting native-loop composition (**AnimatedImplementation.js:308-359**). Reject.
- Reanimated's sequence is a worklet (**sequence.ts:32-36,66-70**) over a worklet/JSI/C++ runtime.
  Reject its frame scheduler, runtime, and cancellation fan-out. Borrow only the completion-gated
  cursor shape.
- The corrected fx mechanic uses no JSI, C++, worklet, commit hook, per-frame bridge event, hosted RN
  content, per-child ownership, or layout write.

## Verdict

**NEEDS-CORRECTION → SOUND.** The dedicated native `FxPhaseCoordinator` is valid after the exact
corrections above. The platform mechanic is pinned to completion-driven native spring retargeting,
generation-guarded posted advancement, lifecycle freeze/resume, explicit reduced-motion seating,
and no-op-repeat parking. Proceed to implementation.
