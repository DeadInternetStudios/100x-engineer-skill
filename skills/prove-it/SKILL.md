---
name: prove-it
description: "Use before claiming work is done, fixed, working or passing, and before committing or opening a PR. Runs the smallest real check that could prove the claim wrong, shows the evidence, and states exactly what was checked and what was not. Triggers: done, fixed, works, passing, ready, ship it, tests green, verified."
license: MIT
metadata:
  author: "DeadInternetStudios"
  version: "0.1.0"
  repository: "https://github.com/DeadInternetStudios/100x-engineer-skill"
---

# Prove it

A claim without a check is a guess. Before you say done, run the check.

## The rule

1. **Name the claim.** One sentence: what exactly is supposed to work now.
2. **Pick the smallest check that could prove it wrong.** A test that fails without the change and passes with it, a build, running the thing itself, a screenshot for anything visual. Reading the code again is not a check.
3. **Run it for real.** Show the output, or a short summary that says where the full output lives. Never report a result you did not see.
4. **State the scope plainly.** "Checked X on Y" is honest. "The app works" from one passing test is not. If you used a formal check, say whether it was exhaustive, bounded or sampled, and on what model.
5. **Say what is unverified.** If a check cannot run here, name it, say why, and say what would settle it. An honest "not checked" beats a confident guess.

## What counts

- Tests that ran on this change, with the count and any failures, not just "green".
- A build or type check that finished after the last edit.
- The program doing the thing, with its output.
- A screenshot for visual work, actually looked at, not just taken.

## What does not count

- "It looks right."
- A check you ran before the last change.
- A green CI badge from a different commit.
- Effort. Time spent is not evidence.

## The sentence to end with

End with one plain sentence: what was checked, on what, and what was not checked. Like: "Ran the 42 unit tests on this commit, all pass; the export flow is not checked."

---

Part of the [100x Engineer Skill](https://github.com/DeadInternetStudios/100x-engineer-skill) suite. This skill works on its own; no other files needed.
