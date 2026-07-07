# Render-loop scheduling under content density

Status: exploration — findings only, **not authoritative**, no decision, no ledger row.
Plane: 4-runtime (the per-view clock + pause model). Cites shipped code at file:line and the
owning mechanic docs; does not restate per-platform mechanics (see `5-realization/structure.*`,
`4-runtime/31`).

## The question

On a content-dense scrolling screen (the EX-003 `all-api-chat` harness) the UI thread drops to
~30 fps while scrolling. The drop is on the **UI/main thread**, not the JS thread — so it is a
native presentation-cost problem, not a bridge or React problem. This note maps *why* it is
architectural, against fx's own design intent.

## The model as designed

fx's effect/motion scheduling rests on three pieces that are individually coherent:

1. **Per-view native clocks, no global scheduler.** RT-008 (resolved at U9 ratify) and
   `4-runtime/31` Decision 1 deliberately chose: each surface owns its own clock
   (`CADisplayLink` / `Choreographer`), paused off-window; **no global scheduler**. This was the
   right call for the cases tested.
2. **`cadence` as a scheduling band above `clock`.** `0-spine/02` decision 16 (shipped U2-003):
   an animating rung declares `cadence: 'ambient' | 'display-rate' | 'static'` — "the coarse
   scheduling hint above `clock` … the loop-frequency class the rung falls in." It is the lever
   for "this rung does not need every vsync."
3. **A deferred cross-surface coordinator.** DEF-023 names it precisely: "the cross-surface
   app-state / off-window pause coordinator that reads the `cadence` schema field … Today each
   surface self-pauses on attach/focus; this is the centralized cadence-keyed coordinator,
   **deferred until a real need.**"

## As wired — the two-substrate asymmetry

Only piece 1 is built, and it behaves differently across the two substrates a shader can lower
to (the decorative-vs-interactive split, `structure.ios.md §shader:325-335`):

| Substrate | Loop driver | Pauses on |
|---|---|---|
| **expo-view** — interactive shader (`FxSurfaceView`) | `MTKView` + `CADisplayLink`, flat 60 fps free-run (`enableSetNeedsDisplay = false`, `FxSurfaceView.swift:195-197`) | `window == nil \|\| !isAppForegrounded` — `FxSurfaceView.swift:499` |
| **hosted** — decorative shader (`FxHostedView` → `FxShaderView`) | SwiftUI `TimelineView(.animation)` re-running `.colorEffect` every display frame on the main thread (`FxShaderView.swift:37-44`) | **nothing at the fx level** — `FxHostedView` never overrides `pause/resumePresentationLoop`; the base hooks are no-ops (`FxNativeView.swift:36`). It relies entirely on SwiftUI's own visibility heuristics. |

Both pause triggers re-evaluate only on `didMoveToWindow` and app background/foreground
(`FxNativeView.swift:39, 94, 101`) — never on scroll.

`fill` and `material` carry no `cadence` and run no perpetual loop (static); they are not part of
the problem. The looping rungs are the `display-rate` shaders.

## The three gaps

1. **`cadence` is read nowhere in native code.** A search for `cadence` across `packages/ios`
   and `packages/android` returns zero hits. The decorative iOS shader rung declares
   `cadence: 'ambient'` (`manifest.ts:137`) yet `TimelineView(.animation)` runs it at full
   display rate. The whole scheduling vocabulary is inert; nothing runs slower-than-60 and
   nothing idles a rung that could.

2. **The pause predicate is window-membership, not viewport.** Inside a `ScrollView`, content
   stays mounted and on-window at every offset, so a surface scrolled out of view keeps drawing.
   `FxSurfaceView.swift:489` already records the cost ("a hidden but unpaused `MTKView` still
   ticks its `CADisplayLink` every frame and congests the main thread") — but only for the
   hidden-by-no-effect case, not the off-viewport case.

3. **No cross-surface coordination — by design (RT-008), deferred (DEF-023).** N independent
   loops, no coalescing, no central pause authority.

## Why it compounds on `all-api-chat`

The screen mounts many concurrently-animating surfaces. On iOS the *bulk* is the **decorative
SwiftUI `TimelineView` hosts** — header `aurora`, three typing `dots`, `mesh`, per-message
`glow` — each re-rendering a fragment every frame on the main thread with **zero fx-level pause
control** — plus two interactive `MTKView`s (inline `active` dots, the `controlled` chat-pulse).
During a scroll, all of them tick on the main thread alongside UIKit's scroll compositing; the
combined main-thread load overruns the frame budget and the display link skips every other vsync
— the clean halving to ~30. None of the off-viewport surfaces shed load, and none throttle by
cadence.

The key correction to a first-pass read: this is **not** "too many MTKViews." The dominant cost
here is the *hosted* path, which the expo-view pause logic does not touch at all. Any framing
that only gates `FxSurfaceView.isPaused` would miss most of the load on this screen.

## Why the design never caught it

Every loop-cost gate validated a **single active surface**: RT-003 / RT-006 / U8-001 proved
"continuous-while-active is cheap" under rapid touch on one surface; U4-003 / EX-002 proved one
shared `MTLDevice` under a 100-cell stress list (a `FlatList` that recycles cells, so few are
live at once). None exercised *many concurrently-animating surfaces held live inside a scroller*
— which is the assumption-break. The design's own seam for it (DEF-023's cadence-keyed
coordinator) was deferred "until a real need." This screen is that need.

## The design space a future decision must weigh (not a fix)

- **Wire `cadence`** on both substrates so `ambient` rungs tick below display rate and `static`
  rungs never loop — the lever already exists in the manifest and is owned by `02` decision 16.
- **Extend the pause boundary from off-window to off-viewport**, and apply it to **both**
  substrates — including the hosted `TimelineView` path, which today has no fx pause hook. The
  geometry already exists: `FxLayoutObserver` computes the window-space rect
  (`FxLayoutObserver.swift:48, 57`). The open question is the re-evaluation trigger on scroll
  (ancestor `contentOffset` observation vs a cheap shared visibility tick) and how that interacts
  with RT-008's "no global scheduler".
- **Reconcile RT-008 vs DEF-023.** A viewport/cadence pause authority that spans surfaces is, in
  effect, the DEF-023 coordinator. Either it stays strictly per-view (each surface observes its
  own ancestor scroller) or RT-008's "no global scheduler" is revisited. This is the real
  architectural fork.

## Cross-platform peer

Android is structurally identical: per-view `Choreographer`, paused off-window only
(`structure.android.md §Clock:78`), `cadence` unread, no viewport gate. The decorative path is a
plain `View` + `Choreographer` (DOC-017), so it has the same "is there an fx pause hook" question
to check on its own terms.

## Pointers

- Shipped code: `FxSurfaceView.swift`, `FxShaderView.swift`, `FxHostedView.swift`,
  `FxNativeView.swift`, `FxLayoutObserver.swift`; `packages/src/manifest/manifest.ts`.
- Owning mechanic docs: `5-realization/structure.ios.md §shader / §Clock / §Lifecycle`,
  `structure.android.md §Clock / §Lifecycle`, `4-runtime/31 §Pause is mandatory`.
- Design seams: RT-008 (per-view clocks), DEF-023 (deferred cadence coordinator), `02` d16
  (`cadence`), DEF-022 (the `clock` node).
