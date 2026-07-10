# DEF-022 headless evidence

## Goal

Prove the first `clock.phase` content consumer builds on iOS and Android while native owns every
frame, chain advancement, repeat, lifecycle suspension, and semantic boundary event.

## Result

Headless pass on both platforms. The public descriptor, private hosts, native coordinators,
manifest rung, example harness, and canonical docs are present. Package tests and both native app
builds pass. Runtime behavior remains device-pending by protocol.

## Commands

- `cd packages && bun run lint --write` — passed; 53 files checked, no fixes needed.
- `cd packages && bun run swift:format` — ran.
- `cd packages && bun x tsc --noEmit` — passed.
- `cd packages && bun run lint` — passed; 53 files checked.
- `cd packages && bun run swift:lint` — passed.
- `cd packages && bun run build` — passed.
- `cd packages && bun run test` — passed; 9 suites / 198 tests. The run still prints the existing
  ExpoModulesCore JS-logger warnings in registry tests and a Watchman recrawl warning.
- `cd example && bun x tsc --noEmit` — passed.
- `cd example/ios && pod install` — passed; the new Swift files are in the pod target.
- `cd example/ios && xcodebuild -workspace reactnativefxexample.xcworkspace -scheme ReactNativeFx
  -configuration Debug -sdk iphonesimulator -destination "generic/platform=iOS Simulator"
  CODE_SIGNING_ALLOWED=NO build` — build succeeded.
- `cd example/ios && xcodebuild -workspace reactnativefxexample.xcworkspace -scheme
  reactnativefxexample -configuration Debug -sdk iphonesimulator -destination
  "generic/platform=iOS Simulator" CODE_SIGNING_ALLOWED=NO build` — build succeeded.
- `cd example/android && ./gradlew :react-native-fx:compileDebugKotlin --rerun-tasks` — build
  successful; 58 tasks executed.
- `cd example/android && ./gradlew :app:assembleDebug` — passed.
- `git diff --check` — passed.

## Covered

- `FxView` exposes mutually exclusive state and phase modes.
- Phase wire conversion preserves order, defaults repeat, and rejects short sequences, empty or
  duplicate names, measured travel, and explicit origins.
- The manifest contains one cross-platform `clock` content rung over agnostic transform/opacity
  properties.
- Both Expo modules register the private `FxPhaseView` and `onFxPhaseChange` event.
- iOS and Android snapshot the descriptor per changed trigger and advance from the shared native
  spring driver's completion callback.
- Trigger supersession emits only the active phase interruption and retargets without pre-cancel.
- Posted successor starts carry generation/index guards against stale or reentrant advancement.
- Lifecycle pause cancels to the live presentation value without emitting; resume retains the
  phase target.
- Reduced motion and all-equal repeat take stable non-looping paths.
- The example exposes one-shot, rapid interruption, repeat, touch, event order, and the existing
  state-mode regression rows.
- Canonical motion, data-flow, surface, manifest, realization, architecture, blueprint, progress,
  and baseline docs describe the headless-built/device-pending state.

## Not covered headlessly

- Visible phase order, shape, and final resting value on either platform.
- Live presentation/velocity continuity during rapid trigger supersession.
- Repeat continuity and stop behavior over multiple cycles.
- Reduced-motion behavior under the actual platform accessibility/animation-scale setting.
- Detach, navigation, background pause, and clean resume.
- Touch-through while the managed wrapper is moving.
- State-mode `FxView` visual/event regression.

## Device handoff

Use the rebuilt example app. Open **Tasks → DEF-022 · FxView native phase chain** on an iOS
simulator and a physical Android device. The log is chronological, oldest at the top.

1. **Ordered one-shot.** Tap **Run / interrupt** once and wait. Expect
   `rest[0] → lift[1] → overshoot[2] → settle[3]`; each row is `finished=true`, only settle has
   `sequence=true`, and the card returns exactly to identity.
2. **Interruption.** Tap **Run / interrupt** twice rapidly during lift or overshoot. Expect no snap.
   The superseded active phase emits one `finished=false interrupted=true` row; the new run then
   proceeds in order from `rest[0]` and finishes once.
3. **Repeat.** Tap **Start repeat** and watch at least three cycles. Expect continuous native
   `rest → lift → overshoot → settle → rest` order with no JS-driven stepping. Tap **Stop repeat**;
   the replacement one-shot settles at identity and the log stops growing.
4. **Touch.** Tap the moving card repeatedly during one-shot and repeat. Expect the tap counter to
   increment on every accepted press with no touch loss caused by hosting or sampling.
5. **Lifecycle.** Start repeat, navigate away and wait, return, then repeat with the app
   backgrounded/foregrounded. Expect no off-window/background animation events, no burst of stale
   phases, and a clean continuation toward the retained target after return.
6. **Reduced motion.** Enable iOS Reduce Motion or set Android animator/transition scales to zero,
   then rebuild/reopen the row. A one-shot should seat only the final phase with
   `sequence=true`; repeat should park at `rest[0]` without event growth or spinning.
7. **State regression.** Toggle **Select / Deselect** above the phase row. Both decorated and plain
   state-mode cards should retain their platform-native lift motion, settle/interrupt events, and
   tap counters.

Record OS/device versions, pass/fail for each row, and any visual/event trace in `device.md`. Only
the maintainer can mark `device-verified`.
