# Optional small-model operator

The small model is not a reasoning model and is not a dependency for the ecosystem.

## Responsibilities

- Interpret the user's operational intent.
- Read the canonical tool/module catalog and current UI/runtime state.
- Choose the correct tool, required parameters and operation order.
- Explain module capabilities and how to use them.
- Monitor action receipts, syntax errors, runtime errors and state changes.
- Ask a large reasoner for code, mathematics, physics or complex logic when required.

It does not generate scientific algorithms or complex application code. It does not replace the large model selected in Nexus Connectors.

## Contract

The operator-adapter.js module calls an optional operator service at /v1/operate. It sends a bounded user goal, catalog version, available tool names and a sanitized context snapshot. The service receives request_id, goal, catalog_version, available_tools (full tool schemas), modules, a sanitized context snapshot and agent identity. It returns a bounded structured operation plan with status=planned and steps containing tool, arguments, purpose and verification.

The host validates every tool against the exact per-request allowed_tools set, then validates arguments, permissions and confirmation requirements before execution. The operator cannot invent tools or expand its own permissions. The operator never receives provider API keys or raw connector secrets.

## Failure semantics

- No endpoint configured: return mode=direct.
- Timeout, HTTP error, malformed response or invalid tool plan: return mode=direct.
- The large model continues with the same domain tools; there is no wait loop and no model-selection change.
- A plan is not an execution receipt. The host executes and verifies each operation.
- Never replay a non-idempotent action after an ambiguous result.

## Two integrations

- Native QNexusAi: the large model remains the selected Nexus Connectors model. The adapter can later be inserted before the existing action loop as an optional operational planner.
- External MCP clients: the external large model can later call an operator delegation tool. When unavailable, the same MCP tools remain directly available to the external model.

The adapter is deliberately not wired into the live agent in this first stage. That avoids changing current QNexusAi behavior before the operator server and account authorization are ready.
