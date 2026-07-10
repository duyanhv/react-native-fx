# DEF-028 notes

## updateViewLayout slot-routing re-applied (headless-done, not device-verified)

- **Re-applied the `updateViewLayout` override** on `FxRevealView.kt`, routing to whichever
  container (`collapsedContainer`/`expandedContainer`) actually owns the child — mirroring the
  existing `removeView` routing pattern. Root cause: the base `ViewGroup.updateViewLayout`
  requires `view.mParent === this` and throws otherwise; since routed children live in the nested
  containers, Fabric's post-mount layout-param updates silently failed, leaving the collapsed slot
  at its natural in-flow (top) position until a full remount re-added it through the already-routed
  `addView` path. This matches the on-device evidence recorded in `progress.md` (first mount
  `{x:0,y:240}` → correct `{x:44,y:1682}` after a W8 relayout/remount).
- **Kept the `SpringForce` constructor fix** in place (`FxRevealView.kt:105-107` — unchanged this
  session).
- **Did not re-add `removeViews`/`removeViewsInLayout` routing overrides** from the prior reverted
  commit — device evidence only implicated `updateViewLayout` (the position bug specifically); adding
  the range-removal overrides now would be unverified scope creep. Flagged as a residual below if a
  future device gate surfaces a bulk-removal symptom.
- **Added a conformance guard** (`reveal-conformance.test.ts`) asserting the override exists and
  routes to both containers, alongside the existing `SpringForce` guard.
- iOS untouched.

## Unverified claims (device-only, this session)

- **First-mount collapsed-slot position.** The fix is reasoned from the Fabric/`ViewGroup` contract
  and matches the recorded symptom, but is not itself device-verified this session. The maintainer
  re-gate must confirm first mount lands at `{x:44, y:bottom-anchored}` (`y>1000` on the reference
  device) with no top-flash, before any remount/W8 toggle.
- **G3–G6** (clipped touch, interruption sync, reduce-motion, no step-1 regression) were never
  reached in the prior device pass (blocked on G6/first-mount) — still owed in full.
- **iOS smoke** (card-tap opens, shutter increments, radius round, no overflow) — unregressed by
  this change (iOS files untouched), but re-confirm on the device gate per the row's standing ask.

## Known residuals (non-blocking)

- **`removeViews`/`removeViewsInLayout` not routed.** The base `ViewGroup` versions operate on
  `FxRevealView`'s real (2-element: `collapsedContainer`, `chromeContainer`) child list by index, not
  the flattened slot view `getChildCount`/`getChildAt` already present. If Fabric ever issues a
  range-removal mutation on this view, it would misfire the same way `updateViewLayout` did. No
  evidence this path is hit today; add routed overrides (mirroring `FxSurfaceView.kt`'s pattern) only
  if a device gate proves it.

## Fixed before device gate

- **Android construction crash fixed** — `SpringAnimation(FloatValueHolder).spring` is null until a
  `SpringForce` is installed. `FxRevealView` now assigns `SpringForce().apply { ... }` before setting
  chrome spring stiffness/damping, so the constructor no longer dereferences a null spring.
- **Unproven child-routing rework removed** — the prior `updateViewLayout`/bulk-remove routing patch
  came from fallback-layout evidence captured while `FxRevealView` failed to construct. Keep the
  diff minimal until a real constructing-view device gate proves a routing bug.
- **Android chrome damping corrected** — chrome springs were `DAMPING_RATIO_NO_BOUNCY`; corrected to
  `DAMPING_RATIO_MEDIUM_BOUNCY` to match the geometry driver default (`FxAnimationDriver.kt:107`).
  With mismatched damping the transform bounces while the radius glides, causing visible desync at the
  settle tail and on interrupted retargets.
- **Radii exaggerated for G1 visibility** — coordinator constants bumped to collapsed=20pt/dp,
  expanded=36pt/dp (from 12/20). An 8pt delta on a small card makes elliptical vs circular corners
  hard to spot mid-morph; the larger delta makes G1 unmistakable. Tune back to final product values
  after the gate confirms the mechanic. Example card `borderRadius` updated to 20 to match the
  collapsed chrome endpoint.

## Unverified claims (device-only)

- **Android mount-smoke.** Headless gates compile the constructor but do not instantiate the Android
  Expo view. The maintainer must confirm no `Couldn't create view` / `InvocationTargetException` /
  `SpringForce.setStiffness` crash appears in logcat and that the screen renders one collapsed card.
- **Android first-mount collapsed position.** Prior bounds were captured while Android had fallen
  back to raw stacked slot Views. The maintainer must judge first-mount position only after the
  mount-smoke row proves `FxRevealView` constructs.
- **G1 — round-corner fidelity under non-uniform morph.** The CA mask path animation on iOS
  and the spring-driven outline on Android are designed to stay circular, but visual verification
  under the actual scaleX≠scaleY flight requires the device gate.
- **G4 — chrome/transform retarget sync.** On iOS the geometry driver switches to a display-link
  integrator on retarget; the chrome uses a separate CASpringAnimation. The visual lock-step is
  expected (same spring constants) but not proven — device gate G4.
- **G2/G3 — clip overflow and clipped touch (Android).** `ViewOutlineProvider`+`clipToOutline`
  is visually-only (does not restrict touch bounds); G3 should trivially pass since `TouchTargetHelper`
  uses layout bounds, not clip bounds. G2 is device-proven only.
- **iOS < 17 degradation.** Below iOS 17 the motion ladder is empty; the chrome snaps to the
  target on initial seat. Unverified without a sub-17 device.

## What changed

- `manifest.ts` — added `cornerRadius` IR channel to `motion.properties`.
- `FxRevealView.swift` — layer split: `chromeLayer` outer chrome/clip boundary added;
  `expandedContainer` moved inside it; `CAShapeLayer` mask added; `snapChrome`/`animateChrome`
  methods added; `hitTest` updated.
- `FxRevealCoordinator.swift` — chrome calls added alongside every geometry call;
  `collapsedRadius`/`expandedRadius` constants; `collapsedChrome()`/`expandedChrome()` helpers.
- `FxRevealView.kt` — layer split: `FxRevealChromeContainer` inner class; `chromeContainer`
  wraps `expandedContainer`; `FloatValueHolder`/`SpringAnimation` chrome drivers;
  `snapChrome`/`animateChrome` methods; `addView` passthrough updated; `onLayout`/`onMeasure`
  updated; `shouldReduceMotion()` helper.
- `FxRevealView.kt` construction fix — assigns `SpringForce` to each chrome `SpringAnimation` before
  setting stiffness/damping.
- `FxRevealCoordinator.kt` — chrome calls added alongside every geometry call; density-aware
  radius constants; `collapsedChrome()`/`expandedChrome()` helpers.
- `reveal-conformance.test.ts` — three new assertions guarding the IR-channel contract.
- `example/screens/reveal.tsx` — labels updated to mention step 2.

## Known residuals (non-blocking)

- **`shouldReduceMotion()` duplication** — `FxRevealView.kt` carries its own copy of the logic
  that lives in `FxAnimationDriver.kt:177`. Both copies are functionally identical and consistent;
  the duplication is harmless today. A clean refactor (extract to an internal top-level function or
  a companion object) is a natural follow-on once a third caller appears.

## Next

Next: maintainer Android re-gate — first-mount collapsed-slot bounds (expect `y>1000`, bottom-anchored,
no top-flash) with the `updateViewLayout` routing fix installed, then the full G1–G6 set, then iOS
smoke → planner docs-closed.
