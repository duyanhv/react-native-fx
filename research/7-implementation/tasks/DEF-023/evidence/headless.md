# DEF-023 headless evidence

## Goal

Prove the iOS cadence-aware visibility coordinator compiles and keeps cadence coordination
native-owned: no JS scroll callbacks, no shared frame producer, and participant clocks still owned
by their surfaces.

## Result

Headless pass for the iOS slice. Device scroll smoothness and visual continuity remain unverified,
and Android coordinator behavior remains unwired by scope. Review round 1 blockers B1 and B2 plus
M1-M3 are fixed headlessly; m4 is included; m5 is recorded as a residual in `notes.md`.

## Commands

- `cd /Users/duyanhv/works/react-native-fx && bun install` - passed, no changes.
- `cd packages && bunx tsc --noEmit` - passed.
- `cd packages && bun run build` - passed.
- `cd packages && bun run lint` - passed, 52 files checked.
- `cd packages && bun run swift:format` - ran.
- `cd packages && bun run swift:lint` - passed.
- `cd packages && bun run test` - passed, 9 suites / 189 tests. The run still prints the existing
  ExpoModulesCore JS logger warnings in registry tests.
- `cd example/ios && pod install` - passed.
- `cd example/ios && xcodebuild -workspace reactnativefxexample.xcworkspace -scheme ReactNativeFx
  -configuration Debug -sdk iphonesimulator -destination "platform=iOS Simulator,name=iPhone 17 Pro"
  build` - passed after fixing compile errors found during the run.
- `cd example/ios && xcodebuild -workspace reactnativefxexample.xcworkspace -scheme
  reactnativefxexample -configuration Debug -sdk iphonesimulator -destination
  "platform=iOS Simulator,name=iPhone 17 Pro" build` - passed.
- `cd example/android && ./gradlew :react-native-fx:compileDebugKotlin` - build successful.
- Review round 1 rerun:
  - `cd packages && bun run lint --write` - ran, fixed one test file.
  - `cd packages && bun run swift:format` - ran.
  - `cd packages && bunx tsc --noEmit` - passed.
  - `cd packages && bun run build` - passed.
  - `cd packages && bun run lint` - passed, 52 files checked.
  - `cd packages && bun run swift:lint` - passed.
  - `cd packages && bun run test` - passed, 9 suites / 191 tests. The run still prints the existing
    ExpoModulesCore JS logger warnings in registry tests.
  - `cd example/ios && pod install` - passed.
  - `cd example/android && ./gradlew :react-native-fx:compileDebugKotlin` - build successful.
  - `cd example/ios && xcodebuild -workspace reactnativefxexample.xcworkspace -scheme
    reactnativefxexample -configuration Debug -sdk iphonesimulator -destination
    "platform=iOS Simulator,name=iPhone 17 Pro" build` - build succeeded.

## Covered

- Selected shader rung cadence is asserted as private metadata and passed into hosted and expo-view
  native hosts.
- iOS and Android native modules accept the private `cadence` prop.
- Android stores the private cadence metadata only; coordinator hooks remain unwired by scope.
- The iOS coordinator source is guarded against frame-producing APIs.
- iOS native compile includes the coordinator plus hosted and surface participant hooks.
- iOS scroll and layout invalidation coalesces into one main-run-loop coordinator pass.
- Visible participants are never idled by scroll pressure: visible ambient throttles, visible
  display-rate runs, and active interaction bypasses scroll demotion.
- Hosted throttle advances shader time through a lower-frequency `TimelineView`; idle is the only
  frozen-time branch.
- Expo-view throttle uses `MTKView.preferredFramesPerSecond` while keeping the view unpaused.
- Canonical docs record the settled policy and the RT-008 per-view-clock boundary.
- Missing or unknown direct-mount cadence fails open to display-rate on iOS and Android native
  storage paths, so public direct mounts do not freeze by default.
- The iOS coordinator schedules a one-shot native follow-up flush at scroll-deadline expiry.
- Foreground resume observes `didBecomeActiveNotification`.
- Curated iOS shader ids are centralized for hosted active-loop detection, hosted dispatch,
  scroll-tile dispatch, and surface curated-id gating.
- The viewport margin now applies horizontally and vertically.

## Not covered headlessly

- Actual viewport pause/throttle behavior on a device.
- Visual continuity while scrolling the EX-003 runtime diagnostics strip.
- Off-viewport shedding and background/off-window resume behavior on a device.
- RN perf monitor proof that UI FPS is not halved and JS remains 0 ms during scroll.
- Android hosted, expo-view, and content-distort coordinator behavior.
- `FxScrollRootView` hosted tiles remain outside coordinator control and hardcode `.run`.

## Device handoff

Run EX-003 `all-api-chat` on iOS and scroll the runtime diagnostics strip with RN perf monitor open.
Expected: no UI-FPS halving; visible animations keep running during scroll (throttled is fine,
frozen is a fail); off-viewport surfaces shed; background/off-window resume clean; JS stays 0 ms
during scroll. Android is not part of this device gate because coordinator hooks remain unwired.
