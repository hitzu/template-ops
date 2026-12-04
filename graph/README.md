# graph/

The **aggregated** cross-repository graph, generated from every product repository's `system.yaml` (and, optionally, a code-graph tool's report).

- Each product repository owns its own `system.yaml` (`docs/system-yaml-spec.md`). That file is internal to the repository and changes with its code.
- This folder only holds the result of aggregating them: which repository exposes what, who consumes it, and the check results.
- **Never edit files here by hand.** Regenerate them.

The graph is an index over the code, not the truth. Use it to narrow a question, then verify in the code.
