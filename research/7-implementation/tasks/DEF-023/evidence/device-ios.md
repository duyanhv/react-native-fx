# DEF-023 — iOS device evidence

## Date

2026-06-30

## Platform

- iOS simulator: iPhone 17 Pro, iOS 26.5 (simulator CBCEA03B-5526-4F36-867C-1327245D7671)
- Build: native rebuild via `bun --cwd example ios -d "iPhone 17 Pro"` (exit 0); includes all DEF-023
  Swift changes (`FxPresentationLoopCoordinator`, `FxHostedView`, `FxShaderView`, `FxSurfaceView`).
- Metro: already running on port 8081 (JS bundle live).
- Probe surface: EX-003 all-api-chat screen with the RN perf monitor overlay open (the reported jank
  trigger).

## Result

PARTIAL / FAILED (iOS slice). The simulator run shows RN perf monitor UI FPS mostly in the 51-60
range, but the maintainer's human check still sees visible lag when scrolling into the runtime
diagnostics strip. Treat the iOS device gate as open. Claims 4 and 5 remain useful supporting checks;
claims 1, 2, and 3 do not prove scroll smoothness.

## Evidence — claim by claim

### Claim 1: dense scrolling no longer halves UI-thread frame rate to ~30 fps

Result: PARTIAL / FAILED.

Baseline at rest (EX-003 chat visible, header shader + dots FxSurfaceView + content-distortion
surface all rendering):
- UI: 59 fps, JS: 60 fps (`def023-top.png`)

Mid-scroll down (multiple hosted shader surfaces in view):
- UI: 60 fps, JS: 60 fps (`def023-mid-scroll.png`)

Mid-scroll up:
- UI: 51 fps, JS: 60 fps (`def023-scroll-up.png`)

The previously reported ~30 fps UI-thread halving was not observed. FPS stayed in the 51-60 range
throughout. JS remained at 60 fps in every capture.

This does not close the gate. The visible scroll hitch at the runtime diagnostics strip means the RN
perf monitor misses the failure mode, likely because it samples average FPS rather than frame-time
hitches during the scroll.

### Claim 2: hosted shader surfaces have an fx-level pause/throttle path

Result: PARTIAL.

Architecture verified against shipped code (`packages/ios/FxShaderView.swift:74–86`). The
coordinator's `decision()` output maps directly to three SwiftUI branches:
- `.run` → `TimelineView(.animation)` — display-rate timeline
- `.throttle` → `TimelineView(.periodic(by: 1/15))` — 15 fps ambient timeline
- `.idle` → static frozen frame, no timeline loop

`FxHostedView` receives coordinator decisions and forwards the `loopDecision` value into the
`FxShaderView` body. This path exists and compiles; direct per-participant decision logging was not
instrumented for this run.

The path is not sufficient by itself. Visible hosted shader participants still do SwiftUI timeline
work while the scroll is active: `.throttle` uses `TimelineView(.periodic(by: 1/15))`, and `.run`
uses `TimelineView(.animation)`.

### Claim 3: off-viewport hosted shader work sheds load during scroll

Result: PARTIAL.

`FxPresentationLoopCoordinator.rebuildObservations` attaches KVO observers to `UIScrollView`
ancestor `contentOffset` and `bounds`. Each scroll event triggers `invalidate(participant)`, which
recomputes `isVisible()` using the intersection of the view's window-space frame with the cumulative
visible rect of all scroll ancestors. An off-viewport participant receives `.idle` (or `.throttle`
for ambient cadence).

Supporting FPS evidence: scroll stays 51–60 fps with hosted and expo-view surfaces on screen,
consistent with off-viewport surfaces being throttled or idled rather than running at display rate.

Direct observation (per-participant decision trace) was not captured; would require adding NSLog to
`FxPresentationLoopCoordinator.decision(for:)`.

Off-viewport shedding does not address the failure the maintainer sees. The strip itself puts several
live participants in view at once, so a binary visible/off-viewport gate can pass while the visible
cluster remains too expensive.

### Claim 4: FxSurfaceView still pauses/resumes on off-window and background/foreground

**Background/foreground:**
- App sent to background (Home press): app backgrounded cleanly. `FxPresentationLoopCoordinator`
  receives `UIApplication.didEnterBackgroundNotification`, sets `isAppForegrounded = false`, calls
  `updateAllParticipants()` → all receive `.idle`.
- Foreground resume via `open "expo.modules.fx.example"`: EX-003 chat restored immediately. UI: 60
  fps, JS: 60 fps, no black frame, no stall, all shaders rendering. (`def023-fg-resume.png`)

**Off-window (navigation away):**
- Navigated back to the Tasks list via iOS edge-swipe gesture: EX-003 view hierarchy leaves the
  window. Coordinator's `decision()` hits `view.window == nil → .idle`. UI: 60 fps, JS: 60 fps on
  the Tasks list with no shader work. (`def023-tasks-nav.png`)
- Navigated back to EX-003: on-window resume clean. UI: 60 fps, JS: 60 fps, shaders rendering
  immediately. (`def023-onwindow-resume.png`)

### Claim 5: no JS per-frame scroll/frame channel involved

JS remained at 60 fps across every capture (at rest, mid-scroll, background, off-window, resume).
The RN perf monitor expanded overlay (captured when the nav-bar tap misfired) showed:
- ScriptDownload: 0ms
- ScriptExecution: 0ms
- RAMBundleLoad: 0ms
- NativeModuleInit: 0ms
- NativeModuleMainThread: 0ms

No JS execution time during scroll or lifecycle transitions. The coordinator is entirely native.

## Architectural cause

The current iOS slice fixes one class of waste: off-window and off-viewport participants stop running.
It does not budget live participants inside the visible viewport.

The runtime strip composes multiple effect surfaces inside two short rows:
- `example/screens/all-api-chat.tsx:450` starts the "Runtime strip" section.
- `example/screens/all-api-chat.tsx:460` mounts an interactive public `<Fx effect="dots">`.
- `example/screens/all-api-chat.tsx:482` mounts a controlled `FxSurfaceView` directly.
- `example/screens/all-api-chat.tsx:512` and `example/screens/all-api-chat.tsx:517` mount hosted
  direct views.
- `example/screens/all-api-chat.tsx:526` and `example/screens/all-api-chat.tsx:527` add public
  hosted/background effects in the same visible cell.
- `example/screens/all-api-chat.tsx:537` mounts the content-distortion `FxSurfaceView`.

The public `<Fx>` path forwards the selected rung's private cadence metadata to native hosts
(`packages/src/surface/Fx.tsx:100`, `packages/src/surface/Fx.tsx:104`,
`packages/src/surface/Fx.tsx:142`, and `packages/src/surface/Fx.tsx:163`). The direct
`FxSurfaceView` path in the strip does not pass cadence, so the native default stays
`.displayRate` (`packages/ios/FxSurfaceView.swift:96`).

`FxPresentationLoopCoordinator.decision(for:)` is a binary viewport gate plus a cadence switch
(`packages/ios/FxPresentationLoopCoordinator.swift:119`). If the view is foregrounded, attached,
active, and intersects the visible rect, `.ambient` becomes `.throttle` and `.displayRate` becomes
`.run` (`packages/ios/FxPresentationLoopCoordinator.swift:129`). There is no content-density budget,
no scroll-active policy, and no priority between visible participants.

That means every visible display-rate participant keeps a full-rate loop during scroll.
`FxSurfaceView.applyPresentationLoopDecision(.run)` sets the Metal view to 60 FPS and unpauses it
(`packages/ios/FxSurfaceView.swift:524`). Visible ambient hosted shaders still schedule SwiftUI work
through the throttled timeline branch (`packages/ios/FxShaderView.swift:79`).

The scroll invalidation path can also contribute main-thread work. Every observed `contentOffset`
change calls `invalidate(participant)` for each registered participant
(`packages/ios/FxPresentationLoopCoordinator.swift:101`), and each invalidation recomputes window-space
visibility through `isVisible(_:)` (`packages/ios/FxPresentationLoopCoordinator.swift:139`). The code
does not coalesce those invalidations across participants or across a scroll tick.

## Recommended follow-up slice

Keep DEF-023 in the library runtime. Do not change EX-003 by lazy mounting or hiding diagnostics.

The smallest next slice is an iOS scroll-pressure policy inside `FxPresentationLoopCoordinator`:
- Track whether a participant sits under an actively scrolling `UIScrollView`.
- Coalesce scroll/layout invalidations so a scroll tick recomputes decisions once per participant set,
  not once per KVO callback.
- While the ancestor scroll is active, demote visible ambient participants to static/idle and demote
  visible display-rate participants to throttle unless a participant reports an active fx interaction.
- Keep each participant's own `TimelineView` or `MTKView` clock. The coordinator still only returns
  run/throttle/idle decisions.

No instrumentation was added for this investigation. If the next pass needs participant proof, add a
DEBUG-only coordinator trace for decision counts and remove it before ending the slice.

## Screenshots captured

- `def023-tasklist.png` — Tasks list on first open
- `def023-ex003.png` — EX-003 all-api-chat initial view (shaders visible)
- `def023-scroll1.png` — Scrolled to bottom; diagnostics overlay and hosted surfaces visible;
  UI: 59 fps at rest
- `def023-top.png` — Top of chat; UI: 59 fps, JS: 60 fps baseline
- `def023-mid-scroll.png` — Mid-scroll down; UI: 60 fps, JS: 60 fps
- `def023-scroll-up.png` — Mid-scroll up; UI: 51 fps, JS: 60 fps
- `def023-offvp.png` — After 4x scroll down (surface still visible); UI: 60 fps
- `def023-bg.png` — Home screen (app backgrounded)
- `def023-fg-resume.png` — EX-003 on foreground resume; UI: 60 fps, JS: 60 fps
- `def023-tasks-nav.png` — Tasks list after edge-swipe back; UI: 60 fps (off-window)
- `def023-onwindow-resume.png` — EX-003 on-window resume; UI: 60 fps, JS: 60 fps

## Limitations and open items

- **Simulator only**: `perf frames` is unavailable on iOS simulators; FPS evidence comes from the
  RN perf monitor overlay. Physical-device xctrace animation-hitch data is still needed.
- **Visible hitch remains**: the maintainer's human check sees lag at the runtime diagnostics strip,
  so the iOS gate is not passed.
- **No per-participant coordinator logging**: the `FxPresentationLoopCoordinator` has no NSLog
  output. Claim 3 (off-viewport throttle) is inferred from FPS stability and the code path; it was
  not directly observed via log entries.
- **Dense content**: EX-003 has ~4–6 effect surfaces, not a 100-cell list. The scroll FPS
  improvement is real but a denser harness would give a cleaner before/after comparison.
- **Android coordinator hooks unwired**: Android accepts the private `cadence` prop but the hosted,
  expo-view, and content-distort coordinator decisions are not yet connected. Android device rows
  cannot be run until the Android slice is implemented.
