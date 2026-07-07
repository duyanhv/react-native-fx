# DEF-023 notes

## Unverified claims - 2026-07-07 review round 1 fixes

- iOS device behavior is still not device-proven. The expected gate remains EX-003 `all-api-chat`,
  scrolling the runtime diagnostics strip with RN perf monitor open.
- The B1 direct-mount freeze regression is fixed headlessly, but direct-mounted `FxHostedView` and
  `FxSurfaceView` animations on EX-003 still need the human device gate.
- The B2 trailing scroll-deadline flush is source- and build-verified, but the at-rest return from
  visible ambient `.throttle` to `.run` still needs device observation.
- Off-viewport shedding, off-window/background pause, and clean resume are not device-proven.
- The RN perf monitor claim is not device-proven. The device gate must show no UI-FPS halving and
  JS at 0 ms during scroll.
- Android coordinator behavior remains unwired by scope; Android only stores private cadence
  metadata in this slice.
- Residual m5: `FxScrollRootView` hosted tiles still hardcode `.run` and stay outside coordinator
  control. Accepted for this iOS-slice review fix; carry it into the later scroll-tile/coordinator
  cleanup if the coverage list is broadened.

## Review round 1 fixes - 2026-07-07

- Fixed B1 by making missing or unknown native cadence fail open to `display-rate` on iOS
  `FxHostedView` and `FxSurfaceView`; Android hosted and surface views now store `display-rate` by
  default and normalize unknown values the same way.
- Fixed B2 by scheduling a one-shot native follow-up flush at scroll-deadline expiry so visible
  ambient participants can return from `.throttle` to `.run` at rest.
- Fixed M1 by observing `UIApplication.didBecomeActiveNotification` in addition to background and
  foreground notifications.
- Fixed M2 by adding a shared iOS `FxShaderCatalog` and using it from hosted dispatch, scroll-tile
  dispatch, hosted active-loop detection, and surface curated-id gating.
- Fixed M3 by documenting the coordinator's main-thread/coarse-decision contract, weak registry,
  scroll-deadline window, and never-idle-visible policy; also corrected the stale
  `pausePresentationLoop()` docblock in `FxSurfaceView`.
- Took m4 by expanding the viewport visibility margin on both axes.
- Added regression assertions for fail-open cadence defaults, trailing deadline flush scheduling,
  did-become-active observation, and two-axis visibility margin.
- Re-ran headless gates: packages `bunx tsc --noEmit`, `bun run build`, `bun run lint`,
  `bun run swift:format`, `bun run swift:lint`, `bun run test` (191/191); iOS `pod install`;
  iOS example `xcodebuild`; Android `:react-native-fx:compileDebugKotlin`.

Next: planner re-review of B1, B2, M1, M2, M3, m4, and the recorded m5 residual before the human
iOS device gate.

## Unverified claims - 2026-07-07 headless handoff

- iOS device behavior is not device-proven. The expected gate is EX-003 `all-api-chat`, scrolling
  the runtime diagnostics strip with RN perf monitor open.
- Visible animation continuity during scroll is not device-proven. The required behavior is that
  visible ambient animations may throttle but must keep running; freezing visible animations is a
  failure.
- Off-viewport shedding, off-window/background pause, and clean resume are not device-proven.
- The RN perf monitor claim is not device-proven. The device gate must show no UI-FPS halving and
  JS at 0 ms during scroll.
- Android coordinator behavior remains unwired by scope; Android only stores private cadence
  metadata in this slice.

## Headless handoff - 2026-07-07

- Reimplemented the lost iOS slice from the task record with the ratified cadence policy applied
  from the start.
- Derived private `cadence` metadata in JS lowering and passed it into hosted and expo-view native
  hosts.
- Added iOS `FxPresentationLoopCoordinator` as a weak participant registry and native
  run/throttle/idle authority. It observes app lifecycle, window/layout visibility, and ancestor
  scroll pressure, coalesces invalidation to one main-run-loop pass, skips unchanged decisions, and
  owns no frame-producing APIs.
- Hooked `FxHostedView` and `FxShaderView` so `.run` uses the normal SwiftUI timeline, `.throttle`
  uses a lower-frequency periodic timeline with shader time advancing, and `.idle` is the only
  frozen-time branch.
- Hooked `FxSurfaceView` so `.run` uses display-rate MTKView scheduling, `.throttle` uses a lower
  preferred frame rate without pausing, and `.idle` pauses the loop. Active press interaction
  bypasses scroll demotion.
- Stored cadence metadata on Android `FxHostedView` and `FxSurfaceView`; coordinator hooks remain
  unwired.
- Updated canonical docs: `02` decision 16, `31` pause contract, `36` RT-008 per-view clocks, and
  `structure.{ios,android}` realization notes.
- Added focused tests for cadence propagation and the coordinator-owns-no-frame-APIs boundary.
- Headless gates passed: root `bun install`; packages `bunx tsc --noEmit`, `bun run build`,
  `bun run lint`, `bun run swift:format`, `bun run swift:lint`, `bun run test`; iOS `pod install`;
  iOS library and example `xcodebuild`; Android `:react-native-fx:compileDebugKotlin`.
- Wrote the device scenario in `evidence/headless.md`.

Next: human iOS device gate on EX-003 `all-api-chat`; scroll the runtime diagnostics strip and
verify no UI-FPS halving, visible animations keep running during scroll, off-viewport surfaces
shed, background/off-window resume cleanly, and JS stays 0 ms during scroll.

## Planner session — 2026-07-07

- **Policy question D RESOLVED (maintainer): option 2, extended.** The ratified cadence policy is
  now in `README.md §Cadence semantics — SETTLED`. Summary: visibility decides *whether* a loop
  runs, scroll pressure decides *how fast*; never `.idle` a visible participant; ambient runs
  full-rate at rest; visible ambient throttles to a ~30 fps band (not 15) during active ancestor
  scroll and the throttle must keep shader time advancing; `display-rate` stays `.run` while
  visible; the interaction exemption stays. No content-density ladder in this pass.
- Maintainer device feedback that drove this: the session-2 build stops ALL animation during
  scroll — visible freeze, wrong feel, against rule #2's spirit (platform animations keep running
  under scroll).
- **State correction:** the 2026-06-30 implementation (Swift coordinator, `Fx.tsx` cadence
  lowering, canonical doc edits to `02`/`31`/`36`/`structure.*`) is absent from this working tree
  and from every branch, stash, and commit — only this untracked task folder and the WIP note
  survived (the signature of discarded tracked changes). Lifecycle boxes `implemented`/
  `commented`/`headless-done` reset accordingly. The next session re-implements from this folder's
  record (or applies the policy deltas if the maintainer restores the code first).
- progress.md row DEF-023 flipped `blocked` -> `in-progress` (trigger fired via EX-003).

## Policy question D — RESOLVED 2026-07-07, see planner session above. Original text kept for the trail.

**D: Steady-state ambient at rest renders at 15 fps (`.throttle`), not display rate.**

`FxPresentationLoopCoordinator.decision(for:)` returns `.throttle` for any `.ambient` cadence
participant that is visible and foregrounded but NOT under active scroll. This means fractal-clouds,
aurora, noise-field, and any other ambient-cadence hosted surface render at 15 fps even when the user
is looking at them statically — not just during scroll.

Two options:

1. **Ratify "ambient = lower-frequency at rest"** — update `0-spine/02` d16 and
   `structure.ios.md` to state this explicitly, then feel-check on device whether 15 fps looks
   acceptable for ambient effects at rest. This is the current behavior; keep it only if the
   feel on device is acceptable.

2. **Make ambient run full-rate at rest, throttle/idle under active scroll only** — change
   the at-rest branch from `.throttle` to `.run`. The scroll-pressure demotion (ambient → idle
   during active scroll) stays.

**Recommendation: option 2.** Ambient cadence was intended to mean "lower scheduling priority under
contention," not "always lower frame rate." Decorative ambient effects look noticeably choppy at 15
fps when the user is looking directly at them; the platform's own ambient animations run full-rate
at rest. Throttling makes sense as a scroll-pressure response, not as a default at-rest rate.
Implement once the maintainer ratifies: change `decision()` at-rest return for `.ambient` from
`.throttle` to `.run`.

## Unverified claims

- iOS human device gate — PARTIAL / FAILED. The simulator RN perf monitor stayed mostly at 51-60
  UI FPS, but the maintainer still sees visible lag when scrolling into the runtime diagnostics strip.
- iOS viewport-intersection throttle (claim 3) — the coordinator's per-participant `.idle` /
  `.throttle` decision during scroll was not directly logged; FPS evidence is consistent with it
  working but a future NSLog-instrumented run would give per-participant proof.
- iOS content-density throttle — implemented headlessly, not device-proven. The coordinator now
  budgets visible participants during active native scroll, idles visible `ambient` participants
  under dense scroll pressure, and throttles visible `display-rate` participants instead of letting
  every visible display-rate loop run full-rate.
- iOS coalesced invalidation — implemented headlessly, not device-proven. Scroll and layout observer
  bursts now schedule one main-run-loop participant-set pass rather than recomputing each participant
  decision synchronously on every KVO callback.
- iOS TimelineView visual continuity on resume (no visible time jump) — not checked; the frozen
  `frozenShaderTime` path hands the last-known time to the static branch, which resumes at the
  correct timestamp, but this was not observed explicitly on screen.
- Physical-device xctrace frame-hitch data not captured (simulator limit).
- Android coordinator hooks remain unwired; hosted, expo-view, and content-distort coordinator
  decisions not yet connected.

## Changed

- Created the DEF-023 task spec for option 1: cadence-aware visibility coordination that preserves
  per-view native clocks.
- Moved DEF-023 from blocked to in-progress because the EX-003 content-density scroll jank triggered
  the deferred cadence-keyed pause coordinator.
- Kept the EX-003 example screen out of scope; the fix belongs in the library runtime.
- Tightened `research/0-spine/02-capability-ir-and-lowering.md` decision 16 so `cadence` covers native
  run/throttle/pause decisions for foreground, attachment, and viewport visibility, and crosses as
  private runtime metadata.
- Updated `research/4-runtime/31-lifecycle-and-teardown.md` so mandatory pause applies to perpetual
  presentation loops across hosted and expo-view substrates, not only off-window GPU loops.
- Updated `research/4-runtime/36-runtime-architecture.md` to pin `FxPresentationLoopCoordinator` as a
  pause/throttle authority that preserves RT-008 per-view native clocks.
- Updated `research/5-realization/structure.ios.md` with the first iOS mechanic: private cadence
  metadata, native `UIScrollView`/layout visibility invalidation, and an `FxHostedProps` hook that
  switches hosted shaders between active timeline, ambient timeline, and static paused branches.
- Updated `research/5-realization/structure.android.md` with the first Android mechanic: private
  cadence metadata, `ViewTreeObserver` visibility invalidation, and participant hooks for
  `FxShaderView`, `FxSurfaceShaderView`, and `FxContentDistortion`.
- Derived private `cadence` metadata from the selected rung in `packages/src/surface/Fx.tsx` and
  passed it into hosted and expo-view native hosts.
- Added native `cadence` props on iOS and Android. Android stores the metadata for this slice but
  does not yet apply coordinator decisions.
- Added `FxPresentationLoopCoordinator` on iOS as a weak participant registry and native lifecycle /
  viewport pause-throttle authority. It observes app lifecycle, bounds, and scroll ancestors, and
  owns no frame callbacks.
- Hooked `FxHostedView` / `FxShaderView` into run, throttle, and idle decisions with native
  pause-time accounting while keeping the SwiftUI timeline as the owned clock.
- Hooked `FxSurfaceView` into the same coordinator while preserving the existing window and
  background gates for both Metal and content motion.
- Added focused cadence propagation and coordinator boundary tests. The tests also assert that the
  coordinator source does not contain frame-producing APIs.
- Ran required headless gates: package lint, build, Jest, Swift lint, Android
  `:react-native-fx:compileDebugKotlin`, iOS `pod install`, and iOS simulator `xcodebuild`.
- Ran required Swift formatting; `FxGlassSurfaceView.swift` has formatter-only normalization.
- Added the iOS follow-up inside `FxPresentationLoopCoordinator`: scroll activity is tracked from
  native `UIScrollView` movement with a short expiry window, scroll/layout invalidations coalesce
  onto one main-run-loop participant-set pass, and dense active scroll idles visible `ambient`
  participants while throttling visible `display-rate` participants.
- Kept per-view clocks owned by `FxShaderView` and `FxSurfaceView`; the coordinator still returns
  only `.run`, `.throttle`, or `.idle`.
- Updated `research/5-realization/structure.ios.md` with the dense-scroll/coalesced-invalidation
  mechanic.
- Re-ran headless gates for the follow-up: package lint, build, Jest 192/192, Swift format, Swift
  lint, iOS `pod install`, and iOS simulator `xcodebuild`.

## iOS device gate — 2026-06-30

- Device: iPhone 17 Pro simulator (iOS 26.5), native rebuild with DEF-023 Swift changes.
- Probe surface: EX-003 all-api-chat with RN perf monitor overlay open (the reported jank trigger).
- Result: PARTIAL / FAILED (iOS slice). Five claims assessed; see `evidence/device-ios.md`.
  - Claim 1 (no ~30 fps halving): PARTIAL / FAILED — UI FPS stayed mostly 51-60, but visible jank
    remains at the runtime diagnostics strip, so RN perf monitor FPS is insufficient proof.
  - Claim 2 (fx-level pause/throttle path): PARTIAL — `FxShaderView` run/throttle/idle branches
    exist, but visible hosted shader branches still schedule SwiftUI timeline work during scroll.
  - Claim 3 (off-viewport load shedding): PARTIAL — the off-viewport path is present, but the
    failing strip creates too many visible live participants for a binary visible/off-viewport gate.
  - Claim 4 (FxSurfaceView background/off-window): PASS — background → foreground 60/60 clean
    resume; off-window (Tasks list) → on-window resume 60/60.
  - Claim 5 (no JS per-frame bridge): PASS — JS stayed at 60 fps throughout; expanded perf overlay
    showed 0ms JS execution time during scroll.
- Identified architectural cause: the first coordinator had no visible content-density or
  scroll-pressure policy. That follow-up is now implemented headlessly, but it still needs the same
  human iOS gate before any device claim can close.
- No instrumentation was added.

## Session 2 changes — 2026-06-30

- (A) Made decision application idempotent: added `lastAppliedDecision` to `Entry`; `flushParticipantUpdates`
  skips `applyPresentationLoopDecision` when the decision is unchanged, eliminating redundant `@Published`
  SwiftUI writes on every scroll tick for unchanged participants (`FxPresentationLoopCoordinator.swift:221-225`).
- (B) Removed `denseScrollParticipantThreshold` and `isDenseActiveScroll` count logic; demotion now fires
  on ANY active ancestor scroll regardless of how many participants are visible — `ambient→idle`,
  `displayRate→throttle` whenever `snapshot.isUnderActiveScroll` (`FxPresentationLoopCoordinator.swift:148-155`).
  Justified: the prior threshold let single-participant viewport entry run at full rate before density
  reached 2, causing a transient full-rate burst during scroll-in.
- (C) Added active-interaction exemption: `isActivelyInteracting: Bool` added to
  `FxPresentationLoopParticipant` protocol. `FxSurfaceView` tracks `isPressingDown` via `handlePressBegin`
  / `handlePressEnd` / `handlePressCancel` and calls `invalidate` on each transition. `FxHostedView`
  returns `false` (decorative, no press). Coordinator exempts interacting surfaces from `activeScroll`
  demotion (`FxSurfaceView.swift:512-528, 778, 798, 808`).
- (D) Surfaced steady-state ambient policy question — see "Open policy question" above. Code unchanged.
- Re-ran headless gates: package lint/tsc/build/Jest 192/192/Swift format+lint; iOS `pod install` +
  simulator `xcodebuild` — all pass.

## Unverified claims (session 2)

- iOS scroll-hitch fix (items A, B, C) — implemented headlessly; not device-proven. Need human iOS
  gate: rebuild, open EX-003, scroll into runtime diagnostics strip, judge visible hitch before/after.
- Interaction exemption (item C) — `isPressingDown` tracks press begin/end/cancel correctly, but
  a mid-scroll-decelerate press restoring full rate was not observed on device.
- Ambient-at-rest feel — not device-checked; `.throttle` (15 fps) at rest may or may not be
  acceptable; this is the open policy question (D) for the maintainer.

Next: human iOS gate — rebuild and run EX-003 on device, judge visible hitch scrolling into the runtime
strip; then resolve policy question D on device feel before closing the iOS slice and moving to Android.
