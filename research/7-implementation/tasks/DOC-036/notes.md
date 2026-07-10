# DOC-036 — notes

## Unverified claims

- All program execution remains unbuilt. Platform matrices describe the required implementation
  and device proof, not shipped behavior.
- Exact content/effect frame synchronization may require logical-time island promotion; DEF-033
  decides from device evidence whether the first release exposes that capability.
- The Android shared driver has a known lifecycle gap for state/reveal springs because pause/resume
  is currently a no-op; RT-018 and DEF-031 own the correction before program reuse.

## What changed and why

- Added canonical plan IR, program semantics, public builder/binding, and native runtime docs.
- Separated static effect topology from dynamic animation topology and assigned removal of the
  unpublished inert effect timing metadata to DEF-032.
- Reclassified the phase implementation as backend/prototype evidence and retained its useful
  generation, completion, retarget, lifecycle, and reduced-motion findings.
- Rebuilt both platform matrices around their strongest private primitives and corrected lifecycle
  rules for the React Native carrier and Android springs.
- Added ledger rows and the Phase P task chain; split compiler core (DEF-030) from peer content
  backends/shared lifecycle correction (DEF-031), then refreshed architecture, data layer,
  capability baseline, handoff, and WIP provenance.
- Reviewed the final doc set with a stale-assumption grep, unique ledger/task-row check, and
  whitespace/error audit; remaining phase/effect timing references are explicitly prototype or
  historical records.

External review agrees with the architecture after the recorded corrections. DOC-036 is merged on
`integration/0.1.x` as a docs-only change, separate from the existing implementation worktree.
Next: finish the in-flight DEF-028 device gate, then start DEF-029 from its task kit.
