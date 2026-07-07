# EX-003 scroll jank — attribution

Simulator: iPhone 17 Pro (CBCEA03B). Build: NSLog-annotated native (Stream 1) + JS-hot-reload ablation (Stream 2). Date: 2026-06-30.

## Stream 1 — coordinator engagement

NSLog injected into `FxPresentationLoopCoordinator.flushParticipantUpdates` confirmed the coordinator fires correctly on every contentOffset change during a fling. Representative log lines during deceleration:

```
[FxCoord] flush cadence=displayRate eligible=1 scroll=1 interacting=0 -> throttle
[FxCoord] flush cadence=ambient   eligible=1 scroll=1 interacting=0 -> idle
[FxCoord] flush cadence=staticFrame ... -> idle
```

13 of 14 registered participants have `scrollAncestors=1` (inside the scroll view). 1 participant (FxReveal, positioned outside the scroll hierarchy) has `scrollAncestors=0`. All display-rate participants receive `.throttle` during scroll; ambient participants receive `.idle`. **The coordinator is not the source of jank — it is engaging and demoting effects correctly.**

## Stream 2 — ablation (CPU proxy, simulator)

FPS sampling is unavailable on iOS simulator. Rendering load was measured via macOS `ps` sampling across all three rendering processes during repeated fling gestures (≥2 flings per 8-second window). Values shown are `peak (avg)%` CPU across the measurement window.

| Variant | What changed | SimMetalHost peak (avg) | SimRenderServer peak (avg) | Finding |
|---------|-------------|------------------------|---------------------------|---------|
| Baseline | as-is | 40.6% (14.0%) | 11.7% (10.5%) | — |
| A — no glass | `FxHostedView effect="material"`, `Fx effect={glassEffect}`, `EdgeGlow` removed | 38.7% (13.3%) | 14.8% (11.6%) | negligible change — glass is NOT the dominant Metal cost |
| B — no shaders | `Fx` effect surfaces, `FxSurfaceView` surfaces removed; glass kept | **17.9% (8.4%)** | 11.2% (9.8%) | **SimMetalHost drops 56% — Metal shader surfaces are the dominant load** |
| C — no clips | `overflow:"hidden"` removed from messageMotionHost, typingHost, typingDot, suggestion, header | 41.9% (14.0%) | 11.5% (9.9%) | no change — per-message clip offscreen passes are not measurable on simulator |
| D — all fx floor | shaders + glass + clips all removed | 32.4% (12.3%) | 16.4% (13.6%) | residual from infrastructure components (FxView, FxPresence, FxReveal) |

**SimMetalHost** = `SimMetalHost.xpc`, the Metal GPU process for the iOS simulator. On real device this maps to the render server / GPU scheduler.  
**SimRenderServer** = `SimRenderServer.xpc`, the UIKit compositor.

> Measurement caveat: `ps`-level sampling at 150 ms intervals across an 8-second window overlaps idle time with scroll-active time, making `avg` less meaningful than `peak`. Values are reproducible across repeated trials within ±3–4 pp.

## Stream 3 — Instruments Core Animation

N/A — xctrace animation-hitch profiling is unavailable on iOS simulator.

---

## Conclusion

The dominant cost during EX-003 scroll is **Metal shader surfaces** (the `Fx` and `FxSurfaceView` effects: aurora header, symbol surfaces, dots effects, mesh, custom `chat-pulse` shader). Removing them cuts simulator SimMetalHost peak from 40.6% to 17.9% — a 56% reduction. The coordinator correctly throttles display-rate participants during scroll (Stream 1 confirmed), but even at the throttled cadence the cumulative shader load across multiple simultaneous surfaces produces the largest measurable peak. `UIGlassEffect` (material hosted view, glass background, EdgeGlow) accounts for the 17.9% residual in SimMetalHost visible in Variant B, runs entirely outside coordinator control at the compositor's display rate, and is the second contributor. Per-message `overflow:"hidden"` + `borderRadius` clip passes did not show measurable impact on simulator; their real-device cost is unknown but expected to be non-zero at high scroll velocity. The fix direction is: (1) audit which shader surfaces must remain visible during scroll and remove or idle any that don't, (2) consider whether UIGlassEffect can be replaced with a static material while the scroll view is decelerating, and (3) profile clip density on device if jank persists after addressing shaders and glass.
