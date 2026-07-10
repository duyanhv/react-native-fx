# Session handoff — 2026-07-10 (WORK IN PROGRESS across TWO worktrees. One task is mid-flight: **DEF-028 FxReveal chrome step 2 is `device-pending`, review round 1 returned ONE BLOCKING finding (B1)** — the round-1 fix targets a mechanism nothing in the mounting stack invokes; the prime candidate is now the U14-001 FrameLayout re-stack. Fix round 2 is specified below and is the next action. Separately, **DOC-036 (native presentation programs) is MERGED locally on `integration/0.1.x` — local only, NOT pushed** — and Phase P is renumbered DEF-029→033. Supersedes the 2026-06-30 handoff.)

This is a resume point, not a stopping point. Two streams are live: the DEF-028 device-gate chase
(active, in its own worktree) and the post-DOC-036 build queue (waiting behind it). Everything a
fresh session needs — including the exact fix-round-2 spec and the wrong-checkout guard — is on this
page.

## The repo topology (read this first — a session already went wrong here)

| Path | Branch | State |
|---|---|---|
| `/Users/duyanhv/works/react-native-fx` | `task/def-023-presentation-loop` | DIRTY on purpose — 14 modified files + the untracked DEF-022 phase prototype (`FxPhaseCoordinator.{kt,swift}`, `FxPhaseView.{kt,swift,tsx}`, ~840 lines). Do NOT run implementation sessions here. Do NOT clean it. |
| `/Users/duyanhv/works/react-native-fx-def028` | `task/def-028-chrome-regate` | The ACTIVE worktree, based on `integration/0.1.x`. DEF-028 work happens here. Clean except committed work. |
| (no checkout) | `integration/0.1.x` | The merge target. Carries the DOC-036 merge (`d79db9b` + `1eb246f`). **Local only — not pushed anywhere.** |
| (no checkout) | `@duyanhv/doc-036-native-programs` | The branch that carried the DOC-036 docs to integration. Historical. |

Hard-learned guards:

- **Wrong-checkout hazard.** A DEF-028 session was dispatched and landed in the dirty
  `task/def-023-presentation-loop` checkout, where the task does not exist (that branch forked from
  integration at `511b4c4`, one commit BEFORE DEF-028's `3a62049`). Every implementation prompt now
  carries a guard: verify `git branch --show-current` and that the task's spec file exists on disk
  before doing anything; STOP and report if either fails.
- **Never merge `task/def-023-presentation-loop` wholesale.** Its tip `2d8169f` is a
  content-duplicate of the DOC-036 docs commit (`d79db9b`) with a different sha; merging it replays
  stale docs over the pinned ones. After DEF-028 closes: cherry-pick its six unique code commits,
  drop `2d8169f`, and reconcile the uncommitted prototype files.
- **A fresh worktree needs bootstrapping**: `bun install` at root, plus
  `bun install` + `bunx expo prebuild --platform android` in `example/` before Android builds work.

## Stream 1 — DEF-028 FxReveal chrome step 2 (`device-pending`, fix round 2 owed)

### Where it stands

- **iOS: all-pass** (unchanged since the 2026-06-30 handoff; untouched since).
- **Android: constructs and G1 (round) + G2 (clip) visibly pass** (SpringForce constructor fix,
  in place and guarded by a conformance test). **One real bug remains:** the collapsed card
  first-mounts at `{x:0, y:240}` (top, in-flow) and recovers to the correct `{x:44, y:1682}` only
  after a full relayout (W8 toggle).
- **Round-1 fix landed and was review-REJECTED as the root cause** (finding B1 below):
  `ceb9301` re-applied the `updateViewLayout` slot-routing override (+ conformance guard);
  `a9f63a5` recorded notes/progress. The override is KEPT (it completes the pinned expo-blur
  routing family and is harmless) but it does not explain or fix the symptom.

### Review round 1 — finding B1 (blocking)

The round-1 root-cause story ("Fabric's post-mount layout-param updates silently failed through
`updateViewLayout`") fails on three counts:

1. **No caller exists.** `grep -rn "updateViewLayout(" references/react-native/.../ReactAndroid` and
   `references/expo/packages/expo-modules-core/android` return zero call sites — Fabric applies
   layout by calling `view.layout()` directly on the child, never through
   `parent.updateViewLayout()`. The only reference hit is expo-blur *overriding* it defensively.
2. **The mechanism is self-contradictory.** Base `ViewGroup.updateViewLayout` THROWS when
   `view.mParent !== this`. Had Fabric been calling it, the pre-fix symptom would have been a crash
   in logcat, not a silent mis-position.
3. **The real configuration matches a device-proven repo gotcha.** `collapsedContainer` and
   `expandedContainer` are `FxRevealLayer : FrameLayout` (`FxRevealView.kt:51,54,513`) with **no
   `onLayout` override**, hosting a non-full-bleed, absolutely-positioned Fabric child. That is
   verbatim the U14-001 FxGroup defect: FrameLayout re-stacks Fabric-framed children to gravity
   top-start on each host layout pass — first-mount-at-top, recovers after a later relayout. The
   `x:0` in the recorded symptom is the gravity-start tell. The shipped fix pattern is
   `FxGroupView.kt:38` (children routed into a `ReactViewGroup`, whose no-op `onLayout` preserves
   Fabric frames); note `FxRevealChromeContainer` in this same file ALREADY has the no-op
   `onLayout` (`FxRevealView.kt:497`) — only the two RN-child slots lack it.

### Fix round 2 (the next action — dispatch or resume the DEF-028 session with exactly this)

1. Stop `FxRevealLayer` from re-laying its RN children: either extend `ReactViewGroup`
   (`com.facebook.react.views.view.ReactViewGroup`, the FxGroupView precedent) or override
   `onLayout` as a no-op — Fabric owns the children's frames. Verify `clipChildren`/`pointerEvents`
   (`BOX_NONE`) behavior is preserved whichever shape is chosen, and that
   `FxRevealView.onLayout`/`seatExpandedFrame` still seat the containers themselves correctly.
2. Correct the `FxRevealView.kt:398` comment and the notes: keep the `updateViewLayout` override as
   routing-family completeness (state the parenthood constraint only); do not assert the
   unobserved Fabric-calls-it mechanism. Record the FrameLayout re-stack as the new prime candidate
   — still device-pending, not asserted as proven.
3. Extend `reveal-conformance.test.ts` to guard the no-op-layout/ReactViewGroup property of the
   slot containers.
4. Re-run all headless gates (lint · tsc · build · Jest · `:react-native-fx:compileDebugKotlin` ·
   `:app:assembleDebug`), commit on `task/def-028-chrome-regate`, update `notes.md` (Unverified
   claims: the container fix is reasoned from U14-001 precedent, not device-verified), STOP for
   review round 2.

### After fix round 2

Review round 2 (planner re-runs all gates independently) → APK build → **device re-gate on the
POCO F1**: first-mount collapsed-slot bounds (`y>1000`, bottom-anchored, no top-flash, BEFORE any
W8 toggle) → G3 (clipped touch) → G4 (interruption) → G5 (reduce-motion) → G6 (no step-1
regression) → iOS smoke → docs-closed → merge to `integration/0.1.x`.

## Stream 2 — the post-DOC-036 queue (everything behind DEF-028)

### DOC-036 is merged locally (`d79db9b` architecture + `1eb246f` closure)

The native presentation-program architecture (plan IR `06`, algebra `43`, surface `58`, runtime
`37`, both platform backend sections) is canon on `integration/0.1.x`. An external architecture
review (verdict: AGREE WITH CHANGES) was fully incorporated; the pins now in canon:

- `FxContentProperty` defined; `origin` is static `to` metadata (conflicting parallel origins
  reject); keyframe values are concrete numbers only; measured `Travel` tokens are excluded from
  keyframe tracks.
- `planSchemaVersion` (named distinctly from the manifest's `schemaVersion`), mandatory from v1.
- Marker ordering pinned: path order at shared logical time; a marker branch inside `parallel`
  neither delays siblings nor becomes a barrier participant.
- Effect values: `number | color | vec2 | vec4` (no vec3, by decision).
- Android spring velocity capture via `DynamicAnimation.OnAnimationUpdateListener` (no public
  velocity getter exists); `areAnimatorsEnabled()` API-26 floor stated with the below-26
  `Settings.Global` fallback.
- iOS qualifications pinned: `UIViewPropertyAnimator` physical-spring duration override and
  `scrubsLinearly` default; `CAMetalDisplayLink` (iOS 17) and `preferredFrameRateRange` on
  display-link paths.

### Phase P is renumbered (id collision with this very DEF-028)

| Task | Unit | Scope | Device |
|---|---|---|---|
| DEF-029 | 16 | `fx.animation.*` builders, plan normalization/validation, phase-compatibility transform, pure TS tests | no |
| DEF-030 | 17 | Expo plan decode, native compiler/coordinator/target-registry seam, fake-island tests | no |
| DEF-031 | 18 | peer content backends + shared Android spring lifecycle correction (RT-018), content device matrix | yes |
| DEF-032 | 19 | ONE backed keyed effect target per surface, typed writers, uniform islands, inert `.animate()`/`.defaults()` removal | yes |
| DEF-033 | 20–21 | public `animation` binding/events, presence integration, phase migration, mixed-domain device proof | yes |

DEF-029 is unblocked (DOC-036 docs-closed) and is pure TypeScript — it can be dispatched any time
via the cold-start prompt + `Task: DEF-029.` in a clean worktree off `integration/0.1.x`.

### The ordered queue

1. **DEF-028 fix round 2 → review → device re-gate → merge** (this handoff's Stream 1).
2. **DEF-023 iOS device gate** on EX-003 (human gate; FAIL criterion: any frozen visible
   animation), then decide whether the Android coordinator hooks are in-scope or a follow-up row.
3. **Transplant `task/def-023-presentation-loop`**: cherry-pick its six unique code commits onto
   integration, DROP the duplicate docs tip `2d8169f`, and commit the untracked DEF-022 phase
   prototype (`FxPhase*`) properly — it is device-relevant work that has survived two prior
   uncommitted-tree losses only by luck.
4. **Dispatch DEF-029** (program IR; the start of Phase P proper).
5. **Push `integration/0.1.x`** when the maintainer considers the local merge settled.

## Working protocol (unchanged)

Planner specs and reviews; the user dispatches fresh sessions (cold-start prompt + forced
`Task: <id>.`) and runs device gates; the maintainer ratifies `device-verified` and `merged`.
Sessions start from `progress.md`, load only what the task cites, and stop at the last
agent-ownable gate. Implementation prompts carry the wrong-checkout guard (top of this page).
