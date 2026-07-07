# DEF-023 headless evidence

## Goal

Prove the iOS coordinator follow-up compiles and keeps cadence coordination native-owned: no
JS scroll callbacks, no shared frame producer, and participant clocks still owned by their
surfaces.

## Result

Headless pass for the iOS follow-up slice. Device scroll smoothness remains unverified, and
Android coordinator behavior remains unwired, so DEF-023 stays in progress.

## Commands

- `cd packages && bun run lint --write` - passed, no fixes.
- `cd packages && bun run swift:format` - ran.
- `cd packages && bun run lint` - passed.
- `cd packages && bun run build` - passed.
- `cd packages && bun run test` - passed, 9 suites / 192 tests. The run still prints the
  existing Watchman recrawl warning and existing ExpoModulesCore JS logger warnings in registry
  tests.
- `cd packages && bun run swift:lint` - passed.
- `cd example/android && ./gradlew :react-native-fx:compileDebugKotlin` - build successful.
- `cd example/ios && pod install` - passed. This refreshed the Pods source list for the new Swift
  coordinator file.
- iOS simulator `xcodebuild` for workspace `reactnativefxexample.xcworkspace`, scheme
  `reactnativefxexample`, destination `platform=iOS Simulator,name=iPhone 17 Pro` - build
  successful after fixing the hosted shader convenience initializer.
- Follow-up 2026-06-30:
  - `cd packages && bun run swift:format` - ran.
  - `cd packages && bun run lint` - passed, 52 files checked.
  - `cd packages && bun run build` - passed.
  - `cd packages && bun run test` - passed, 9 suites / 192 tests. The run still prints the
    existing Watchman recrawl warning and existing ExpoModulesCore JS logger warnings in registry
    tests.
  - `cd packages && bun run swift:lint` - passed.
  - `cd example/ios && pod install` - passed.
  - `xcodebuild -workspace example/ios/reactnativefxexample.xcworkspace -scheme reactnativefxexample
    -configuration Debug -destination "platform=iOS Simulator,name=iPhone 17 Pro" build` - build
    successful.

## Covered

- Selected shader rung cadence is asserted for iOS hosted `ambient` and iOS interactive
  `display-rate`.
- The JS adapter passes selected `cadence` into hosted and expo-view native hosts.
- iOS and Android native modules accept the private `cadence` prop.
- The iOS coordinator source is guarded against frame-producing APIs.
- iOS native compile includes the coordinator plus hosted and surface hooks.
- iOS scroll/layout invalidation now coalesces into a main-run-loop coordinator pass instead of
  independently recomputing decisions per participant KVO callback.
- During active dense scroll, visible `ambient` participants receive `.idle` and visible
  `display-rate` participants receive `.throttle`; clocks still remain inside `FxShaderView` and
  `FxSurfaceView`.

## Not covered headlessly

- Actual viewport pause/throttle behavior.
- Visual continuity when a hosted shader pauses and resumes.
- Content-dense scroll performance and visible hitch removal.
- Direct per-participant decision proof for the new dense-scroll policy.
- Android hosted, expo-view, and content-distort coordinator behavior.

## Device handoff

Run the focused iOS human gate for the EX-003 runtime strip with RN perf monitor open. Verify dense
hosted plus surface scroll, visible hitch behavior, off-viewport pause/throttle, background/off-window
resume, and no JS per-frame callbacks. Android remains the next implementation slice before Android
device rows.
