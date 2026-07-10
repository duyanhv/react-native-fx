# Runtime: lifecycle & teardown
Status: researched
Phase: v2 (the owned GPU loop lives on the `expo-view` substrate)
Feeds: 50-api-and-presets.md, 33/34/35 (the content-motion runtime it also governs)
Owns: the lifecycle contract (cross-platform). Mechanics → structure.{ios,android}.

## Why this matters

Two kinds of runtime own **native lifetimes**, so lifecycle is non-optional:
(1) perpetual presentation loops (hosted shader timelines, GPU surfaces, and Android draw-time
effects), and (2) the **owned content-motion runtime** (`FxAnimationDriver`/
`FxPresenceCoordinator`, `34`/`35`) owns in-flight animations + coordinator state. Perpetual
loops must pause or throttle from native visibility/cadence decisions and tear down
**idempotently and leak-free**. This doc owns the cross-platform contract; the concrete
`TimelineView`, `MTKView`, `Choreographer`, and native-animator specifics live in
`structure.{ios,android}.md`.

## The owned-resource model

| Resource | Created | Released | Per-frame? |
|---|---|---|---|
| render surface (`MTKView`/equiv) | view init | view dealloc | — |
| device / command queue | once | teardown (or device-shared) | no |
| shader library | once, lazily | teardown | no |
| pipeline state (per shader id) | once, cached | teardown / evict | no |
| uniform storage | once | teardown | reused, not realloc'd |
| drawable + command buffer | every frame | autorelease drain | **yes — never stored** |

## Pause is mandatory

Perpetual presentation loops run **only when the app is foregrounded, the view is attached, and
the participant is visible in its native viewport margin.** A GPU loop running off-screen burns
battery, and rendering to a drawable while backgrounded is invalid (stalls/rejections). Hosted
shader timelines have the same presentation contract even though SwiftUI owns the concrete clock.
Three triggers feed one native decision:

- **Off-window (per-view)** — the attach/detach hook (`didMoveToWindow` /
  `onDetachedFromWindow`) flips the loop.
- **App background/foreground (shared)** — the module's
  `OnAppEntersBackground`/`OnAppEntersForeground` fan out to a **weak registry** of
  live surfaces.
- **Viewport visibility / scroll pressure (per participant)** — native layout and scroll
  invalidations compute whether the participant is visible and whether an ancestor scroll is
  active. Visibility decides run vs idle; scroll pressure decides full rate vs throttle.

Combine into one native decision (`run`, `throttle`, or `idle`). `.idle` is reserved for
off-viewport, off-window, backgrounded, or inactive participants. A visible participant never
idles only because an ancestor scrolls. Visible `ambient` participants run at full rate at rest
and throttle during active scroll; visible `display-rate` participants run. Throttle must keep
time advancing through a lower-frequency native clock, never by freezing shader time. On resume,
re-acquire a fresh drawable each frame — never cache one across the pause.

## Idempotent teardown

Order, most-transient → most-owned, **safe to run twice** (runs from both destroy and
a recycling reset):

1. **Stop the loop first** (pause + drop the delegate / invalidate the display link)
   so no in-flight frame touches a half-freed pipeline.
2. Per-frame transients — nothing to free (autorelease-managed; the rule is *don't
   store them*).
3. Release pipeline cache + library + uniform storage.
4. Release queue, then device, last (or never, if device-shared).

**Retain-cycle discipline:** rely on the weak view delegate; hold the view weakly from
any separate renderer; **always invalidate a `CADisplayLink`** on off-window and
teardown; `[weak self]` in every closure; weak refs in the app-state registry. *If the
destructor never fires, you have one of these cycles.*

## Recycling

Fabric view-recycling is **on by default for general RN views**, but **Expo Modules
views opt out** — `shouldBeRecycled() = false`, so fx's views are **never recycled**
(verified on SDK 56, iOS + Android, 2026-06-08). Recycling is therefore **not an active
Expo-view hazard**; no per-view reset hook is needed.

## The content and program runtime

The content-motion runtime (`33`–`35`) and program coordinator (`37`) own lifetimes and obey the
same contract:

- **Suspend off-window/backgrounded** — invalidate queued successors first, then suspend each
  execution island using its platform-safe mechanic. iOS must not change timing on the layer that
  carries React Native descendants; Android springs cancel and later restart from retained value,
  velocity, and target. Timed property animators may use native pause/resume (`37`).
- **Idempotent teardown** — releasing the `FxPresenceCoordinator`/driver stops in-flight
  animations and clears the wrapper handle; safe to run twice.
- **Teardown during exit (the edge, `35`)** — split by whether a JS receiver survives. A
  cancel *while the component still lives* (a `visible` retarget) emits `interrupted:true`.
  But if the view unmounts for a *non-animation* reason **mid-exit** (parent unmounts, app
  teardown), the **JS receiver is gone**, so the coordinator cancels the exit, **releases its
  retained handle** (React unmounts the subtree), and **emits nothing** — no live `FxPresence`
  to hear it. Either way it must **never leak the retained-exiting child**.
- **Recycling** — a recycled content wrapper resets coordinator state (phase, in-flight
  target) from current props — the same self-sufficiency rule as the shader surface.
- **Program teardown** — increment the generation, cancel islands, clear dependency barriers and
  marker queues, then release target registrations. A stale completion can never advance a new
  run.

## Decisions

1. **Perpetual presentation loops obey native visibility/cadence decisions**; pause is
   **mandatory** — attached + foreground + visible participants may run or throttle, while
   off-viewport/off-window/backgrounded participants idle.
2. **Persistent objects once, reused** (device/queue/library/pipeline cached);
   per-frame transients never stored.
3. **Idempotent teardown order** (stop loop → release pipeline/library/uniforms →
   release queue/device); safe to run twice.
4. **Retain-cycle discipline** — weak delegate, weak view-from-renderer, invalidate
   display links, `[weak self]`, weak registry.
5. **Recycling: self-sufficient prop application**; keep heavy resources across a
   same-id rebind, reset per-bind state; no Android view-recycling opt-in in V1.
6. **No native flatten opt-out needed** — a custom host view is never layout-only;
   only a JS-side children container that must survive carries `collapsable={false}`.
7. **The content-motion runtime obeys the same lifecycle** — pause off-window/backgrounded,
   idempotent teardown, and a defined teardown-during-exit path (`35`); never leak the
   retained-exiting child.
8. **Program suspension is primitive-specific, not one generic pause call.** The coordinator
   preserves logical run state while each execution island uses a platform-safe suspend/rebase
   mechanic (`37`).

## Resolved

The three GPU-loop questions (RT-003) closed **by citation** to already-ratified device gates
(DOC-022, 2026-06-13) — no new device run; each rests on a maintainer-ratified gate:

- **One queue per view vs device-shared singleton — resolved: device-shared singleton.** A
  process-wide static device/queue/pipeline cache (U4-003), proven under many simultaneous
  surfaces by EX-002 (exactly one `MTLDevice` + one `MTLCommandQueue` across the 100-cell
  stress list).
- **Drawable-on-resume with no stall — resolved: a fresh drawable on resume, no stall.**
  Mandatory pause re-acquires a fresh drawable on resume (Decision 1); the GPU-resume path
  passed on device (U3-008).
- **On-demand vs continuous for the press/uniform path — resolved: continuous-while-active is
  cheap; no on-demand burst needed.** RT-006 (U8-001) device-proved a ≥30 s rapid tap+drag on
  the active surface stays jank-free (Android gfxinfo 1.23 %, 0 missed vsync), and the loop
  pauses off-window. The continuous-drag path for drag/tilt stays with RT-002/DEF-011 (V2).
- ~~**Expo per-view recycling reset hook**~~ — **resolved: unnecessary.** `shouldBeRecycled() = false`
  is sufficient — Expo views are never recycled on SDK 56 (verified iOS + Android, 2026-06-08).
  No reset hook is needed.

## Sources

- `_legacy/06-lifecycle-and-teardown.md` — the full lifecycle findings (owned-resource
  table, MTKView loop modes, pause hooks, teardown order, retain cycles, recycling).
- `structure.ios.md` — the `MTKView`/Metal resource specifics and code.
- `30-interaction-and-gestures.md` — the recognizer this loop reads uniforms from.
