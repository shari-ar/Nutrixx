---
name: nutrixx-delivery
description: Review, verify, and hand off Nutrixx changes using the Git diff, affected feature docs, focused regression tests, and copy-ready commit text when requested.
---

# Deliver a Nutrixx change

Read the [repository rules](../../../AGENTS.md), any applicable nested `AGENTS.md`, and the relevant items in [project memory](../../../MEMORY.md). See the [skill guide](README.md) for an invocation example.

1. **Scope the work.** Check Git history, staged and unstaged diffs, and untracked files. Identify the user-visible behavior at stake and preserve unrelated changes. Make routine decisions independently; explore unconventional options when they offer a concrete benefit. The user can override those choices. Get explicit approval before breaking or dropping an existing feature.
2. **Follow the specification.** Update code, complete READMEs in affected project folders, and affected technical docs together. Cross-link them in both directions. Technical docs govern; retain planned requirements and label the implementation gap. For example, consult the next-meal specification and the affected route and package READMEs when changing Planning, and keep its browser-only boundary intact.
3. **Verify what matters.** Choose the best tool for the job. Verify dates and versions online against authoritative sources when they matter to the task. Run a focused regression check against the previous behavior and a check for the new behavior. For example, a Planning performance change can compare ranked results on a fixed case as well as timing and cancellation. Run applicable repository gates before an authorized push; see the [DevOps guide](../../../docs/devops.md). Respect the repository's download and polling rules.
4. **Leave a usable handoff.** Capture a durable, verified finding in project memory only when it will change a future decision. Report the outcome, relevant verification, and any gap. When asked for `Summary` and `Description`, provide short, copy-ready plain text. A handoff does not authorize a commit or push.

Use bold, playful copy that leads with the practical win. Celebrate real progress without clichés, empty hype, or unnecessary caveats. Keep the reply short; use a concrete example, comparison table, or diagram when it helps. End with **one practical recommendation that advances the user's goal**.
