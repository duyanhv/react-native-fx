# DEF-031 — Peer content backends and spring lifecycle correction

Type: implement. State: todo. Device: yes. Blueprint: Phase P, Unit 18.
Consumes: RT-017, RT-018, REAL-006, REAL-007. Closes: RT-017, RT-018. Blocked by: DEF-030.

## Goal

Execute compiler-core plans over the one managed content wrapper on iOS and Android, then correct
the shared Android spring lifecycle before state, reveal, or program islands reuse it.

## Authority

- Contracts: `4-runtime/31`, `4-runtime/34`, `4-runtime/37`, `4-runtime/51`.
- Mechanics: both `5-realization/structure.*` presentation-program sections.
- Build decision: `blueprint.md` Unit 18.
- Guides: Code Style, Code Comments, Testing, Device Verification, and Contributing guides.

## Scope

- iOS content islands: existing physical spring driver, timed `UIViewPropertyAnimator`, Core
  Animation keyframes/groups, presentation capture, and safe lifecycle rebase.
- Android content islands: `SpringAnimation`, property/keyframe animators, timed-only
  `AnimatorSet` optimization, and lifecycle cancel/rebase.
- Android spring islands capture last value/velocity through
  `DynamicAnimation.OnAnimationUpdateListener`; no velocity getter is assumed.
- Correct shared Android `FxAnimationDriver` pause/resume for state and reveal as well as program
  islands: invalidate generation before cancel, retain value/velocity/target, and resume without a
  completion/interruption leak.
- Connect real islands to the DEF-030 coordinator and its root/marker semantics.

Out: effect targets, public `animation` props, exact mixed-domain synchronization, JSI/C++, and
arbitrary child addressing.

## Proof

- headless: content-island tests, state/reveal lifecycle regressions, package gates, and both native
  library/app builds.
- device: target, keyframe, spring+tween sequence, parallel barrier, finite/infinite repeat,
  retrigger, lifecycle suspend/resume, live reduce-motion change, touch, and JS-thread stall on
  both platforms; Android also proves state/reveal springs stop and resume without callback leaks.
- docs: close RT-017 and RT-018 only after the complete native content graph executes on both
  platforms and the shared-driver lifecycle correction is device-proven.

## Checklist

- [ ] spec/reference preflight
- [ ] rules-gated
- [ ] implemented
- [ ] commented
- [ ] headless-done
- [ ] device-verified
- [ ] reviewed
- [ ] docs-closed
- [ ] merged
