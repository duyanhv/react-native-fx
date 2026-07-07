# DEF-023 - cadence-aware visibility coordinator

Type: `implement` + paired docs-closed runtime rework. Device-gated.
Trigger: EX-003/all-api-chat exposed content-density scroll jank when many native effect loops stay
live inside one scroll surface.

This task tries option 1 first: wire runtime cadence and visibility coordination while preserving
RT-008's per-view native clocks. Do not build a global frame scheduler unless this path fails and a
separate decision revisits RT-008.

## Subtask

Subtask: cadence-aware visibility coordinator (DEF-023)
- Contract anchors: `0-spine/02` decision 16 (`cadence`), `4-runtime/31` pause contract,
  `4-runtime/36` RT-008, `5-realization/structure.ios.md` and
  `5-realization/structure.android.md` clock mechanics, and
  `research/wip/render-loop-scheduling-and-content-density.md` as findings only.
- Decision: implement the deferred cadence-keyed coordinator as a pause/throttle authority, not as a
  frame producer. Each surface keeps its own `CADisplayLink`, `Choreographer`, or hosted renderer
  clock.
- Reference (HOW): existing `FxNativeView` lifecycle hooks, `FxSurfaceView` pause logic,
  Android `FxShaderView`/`FxSurfaceShaderView` loop controls, and `FxScrollView` pause fan-out.
  Reject EX-003 lazy mounting as the fix; reject JS scroll callbacks and per-frame bridge traffic.
- Guides: `agents/session-protocol.md`, `research/7-implementation/subtask-protocol.md`,
  `guides/Code Style Guide.md`, `guides/Code Comments Guide.md`,
  `guides/Testing Guide.md`, `guides/Device Verification Guide.md`,
  `guides/Contributing Guide.md`, and `guides/Writing Style Guide.md`.
- Rules gate: #1 native owns frame loops, #2 one agnostic vocabulary with native defaults, #3 two
  substrates, #4 no iOS RN-content sampling, #7 Expo Modules/Fabric only, #8 no native frame stream
  to JS, and #9 reads layout but never writes it.
- Device-verify: yes. Prove a content-dense scroll surface with hosted and expo-view effects no
  longer halves UI-thread frame rate while off-viewport loops stay paused or throttled.
- Done when: native runtime consumes `cadence`, both hosted and expo-view loops obey foreground,
  window, viewport, and cadence decisions, the source docs describe the mechanic, headless gates pass,
  and the device runbook proves the runtime behavior.

## Why this task exists

`0-spine/02` decision 16 already gives every perpetual rung a coarse scheduling band:
`ambient`, `display-rate`, or `static`. `4-runtime/31` requires native loops to pause when the view
is off-window or the app backgrounds. `4-runtime/36` RT-008 keeps scheduling per-view: each surface
owns its own native clock, and fx has no shared global scheduler.

The shipped code only wires part of that model. `FxSurfaceView` owns an `MTKView` loop and pauses it
for off-window/background. Hosted iOS shaders use `TimelineView(.animation)` and do not expose an
fx-level pause hook through `FxHostedView`. Android hosted and expo-view shaders have
`Choreographer` loops with local pause controls. Native code does not read `cadence`, and the pause
predicate uses window membership, not viewport visibility inside a scroller.

The EX-003/all-api-chat diagnostics tab made the deferred DEF-023 trigger concrete: many mounted
hosted shader views continue to tick while scrolling, including off-viewport content. The fix belongs
in the library runtime, not in the example screen.

## Scope

Build a native coordination layer that decides whether a presentation participant should run, idle, or
throttle. The coordinator may span surfaces, but it must not own their frames. A participant still owns
the concrete clock and renderer for its substrate.

The first implementation should cover these surfaces:

- iOS hosted shader path: `FxHostedView` -> `FxShaderView` using SwiftUI `TimelineView`.
- iOS expo-view shader path: `FxSurfaceView` using `MTKView`.
- Android hosted shader path: `FxShaderView` using `Choreographer`.
- Android expo-view shader path: `FxSurfaceShaderView` through `FxSurfaceView`.
- Android content-distort path: `FxContentDistortion`, because it also owns a perpetual
  `Choreographer` loop.

The pause decision must combine:

- app foreground/background,
- window attach/detach,
- viewport intersection or an equivalent native visibility predicate,
- the selected rung's `cadence`,
- local effect presence, such as no active effect meaning no loop.

## Out of scope

- No example-screen lazy mounting or diagnostic-tab workaround as the architectural fix.
- No global frame scheduler, global renderer object, or shared display-link owner.
- No JS scroll callback, JS visibility polling, or per-frame bridge update.
- No public API change unless native cannot learn `cadence` from the existing lowering path.
- No new effect visuals, shader rewrites, or component-level design changes.
- No iOS RN-content sampling or distortion.

## Open forks to settle before code

### Cadence delivery

Native currently has zero `cadence` reads. The implementation must decide how native learns the
selected rung's cadence:

- pass `cadence` as a generated native prop during JS lowering,
- map effect and selected rung to cadence inside native,
- or generate a native manifest table consumed by both platforms.

Prefer the smallest path that keeps `0-spine/02` as the vocabulary authority and does not introduce
per-frame JS.

### Viewport visibility

Window membership is not enough for a mounted child inside `ScrollView`. The implementation must choose
a native invalidation source:

- each participant observes its ancestor scroller or visible rect,
- a coordinator runs a cheap visibility invalidation pass during scroll/layout,
- or an existing layout observer can supply enough window-space geometry with a bounded trigger.

The answer must read layout and scroll state only. It must not write Yoga/Fabric layout.

### Hosted iOS control

SwiftUI `TimelineView(.animation)` currently decides its own frame cadence. The implementation must
prove an fx-owned pause/throttle hook for hosted shader rendering. Possible shapes include switching
between animated and static SwiftUI views, driving a lower-rate timeline for `ambient`, or short-circuiting
shader time updates while off-viewport. The source docs must record the proven mechanic.

### Cadence semantics — SETTLED (maintainer, 2026-07-07)

The first implementation's scroll policy (demote every participant on any active ancestor scroll:
`ambient -> idle`, `display-rate -> throttle`) froze all visible animation during scroll. That is the
wrong feel and breaks rule #2's spirit: the platform's own animations keep running while the user
scrolls. The ratified policy:

**Visibility decides whether a loop runs; scroll pressure decides how fast. Never `.idle` a visible
participant.** `.idle` is reserved for participants the user cannot see (off-viewport plus a small
margin, off-window, backgrounded).

| Participant state | `ambient` | `display-rate` |
|---|---|---|
| Off-viewport (small margin) / off-window / backgrounded | idle | idle |
| Visible, at rest | run (full rate) | run |
| Visible, active ancestor scroll | throttle (~30 fps band, never idle) | run |
| Actively interacting | run | run |

- At rest, `ambient` runs at full rate. Throttling is a contention response, not a default rate
  (this resolves the open policy question in `notes.md` as its option 2).
- The scroll-time throttle band is ~30 fps, not 15. 15 fps reads as stutter on-screen; half rate
  during a fling does not. Keep the band a platform-native mechanism per substrate.
- `throttle` must keep shader time advancing — a lower-frequency timeline on the hosted path
  (periodic/minimum-interval schedule), `preferredFramesPerSecond` on `MTKView`. A throttle that
  hands out frozen time is idle with extra steps. The frozen-time static branch serves only the
  idle states.
- `static`: does not own a perpetual loop (unchanged).
- Do not add a content-density ladder (demoting visible `display-rate` under participant-count
  pressure) in this pass. If the device gate still hitches with the table above, that escalation is
  a separate follow-up decision, not a silent addition.

## Candidate implementation shape

A conservative shape is a module-level weak registry plus a small participant protocol/interface:

- participants register on attach and unregister on detach or teardown,
- each participant reports substrate, cadence, local active state, and current window-space bounds,
- the coordinator listens to app foreground/background and native visibility invalidations,
- the coordinator calls participant controls such as pause, resume, or set cadence budget,
- participants keep their own clock and rendering code.

This preserves RT-008 because the coordinator never supplies frame callbacks. It only computes a
presentation eligibility decision.

Name the coordinator after the runtime behavior, not the implementation detail. Candidate names:
`FxPresentationCoordinator`, `FxRenderLoopCoordinator`, or `FxPresentationLoopCoordinator`. Match the
surrounding native naming idiom before coding.

## Required docs work

Pin the mechanic in the owning source docs before or with implementation:

- `research/5-realization/structure.ios.md`: hosted shader pause/throttle control, expo-view cadence
  handling, and viewport visibility source.
- `research/5-realization/structure.android.md`: hosted shader, expo-view shader, and
  content-distort loop handling.
- `research/4-runtime/31-lifecycle-and-teardown.md`: update the pause contract from off-window only to
  foreground + attached + visibility/cadence for perpetual presentation loops.
- `research/4-runtime/36-runtime-architecture.md`: clarify that DEF-023 coordination preserves
  per-view clocks and does not create a global scheduler.
- `research/0-spine/02-capability-ir-and-lowering.md`: keep `cadence` as the scheduling band and record
  how native consumes it if the existing decision needs a wording update.

The WIP note remains findings only until these canonical docs carry the decision.

## Proof

Headless:

- TypeScript build and tests for any JS lowering or manifest changes.
- Swift and Kotlin compile gates for native changes.
- Focused tests for cadence propagation if JS passes cadence to native.

Device:

- iOS: EX-003/all-api-chat or a purpose-built dense harness with the runtime diagnostics tab open. Many
  hosted shader surfaces must no longer keep the UI thread at the observed half-rate during scroll.
- iOS: hosted shader loops pause or throttle when off-viewport, not just when off-window.
- iOS: `FxSurfaceView` still pauses on background/off-window and resumes cleanly.
- Android: hosted shader, expo-view shader, and content-distort loops pause or throttle off-viewport and
  still resume correctly after scroll, navigation, and background/foreground.
- Both platforms: no JS per-frame events or scroll callbacks appear in the proof path.

## Lifecycle

- [x] spec'd
- [x] rules-gated
- [ ] implemented — the 2026-06-30 iOS implementation (`FxPresentationLoopCoordinator.swift`,
  `Fx.tsx` cadence lowering, canonical doc edits) is NOT present in this working tree, any branch,
  stash, or commit; only this task folder survived. Re-verify presence before ticking, and apply
  the ratified cadence policy above either way.
- [ ] commented
- [ ] headless-done
- [ ] device-verified
- [ ] reviewed
- [ ] docs-closed
- [ ] merged
