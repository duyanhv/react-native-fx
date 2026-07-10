# DEF-022 notes

## Unverified claims

- Ordered phase shape, event order, and final resting value are not device-proven on iOS or
  Android.
- Rapid-trigger continuity from the live presentation value and retained spring velocity is
  source- and build-verified only.
- Native repeat, repeat stop, detach/background pause, stale-successor suppression, and resume are
  not device-proven.
- Reduced-motion one-shot final seating and repeating first-phase parking are not device-proven
  under actual platform accessibility/animation-scale settings.
- Touch-through during motion and the existing state-mode `FxView` regression remain unverified on
  device.

## Headless handoff — 2026-07-10

- Fired DEF-022 from its demand trigger and narrowed it to the first canonical `clock.phase`
  content rung; explicit keyframes, hosted-effect phases, and per-child stagger remain deferred.
- Ran the required three-reference preflight against the shipped fx driver/host, React Native
  `Animated.sequence`, and Reanimated `withSequence`; retained the completion cursor and rejected
  JS/worklet/C++ scheduling and cancellation fan-out.
- Added `FxPhase`, `FxPhaseSequence`, and `FxPhaseChange` plus mutually exclusive `FxView` state and
  phase modes. JS validates and flattens the descriptor before the Expo boundary.
- Added private `FxPhaseView` bindings and native `FxPhaseView` / `FxPhaseCoordinator` pairs on iOS
  and Android. Both reuse `FxAnimationDriver`, one managed wrapper, native completion chaining,
  generation-guarded successor posts, and lifecycle freeze/resume.
- Exposed the driver's existing effective motion-suppression decision to each coordinator so
  reduced motion settles without creating an immediate repeat loop.
- Added the `clock` driver manifest node, config type, conformance assertions, phase wire tests,
  public type exports, and the cross-platform example harness.
- Pinned each platform mechanic before implementation and reconciled `41`, `40`, `57`, `02`, the
  architecture map, blueprint, progress dashboard, and V2 baseline to the current
  headless-built/device-pending state.
- Ran the full headless matrix: package TypeScript/build/Biome/Swift lint, 198/198 Jest tests,
  example TypeScript, CocoaPods, iOS library + example builds, Android forced Kotlin compile + APK
  assembly, and `git diff --check`; all passed. Existing Expo logger, Watchman recrawl, Xcode script
  phase, and dependency deprecation warnings remain non-blocking.
- Wrote the seven-row iOS-simulator/physical-Android handoff in `evidence/headless.md`.

Next: the maintainer runs `evidence/headless.md` on an iOS simulator and physical Android device,
records `evidence/device.md`, then completes review, final shipped-state docs, and merge.
