# Optional small-model operator

The small model is an optional operational planner, not a physics, mathematics or programming reasoner. The selected large model remains responsible for domain reasoning and result verification.

## Operational scope inherited from QuOLab

The browser domain adapter is loaded by the existing QNexusAi module connector. It reuses the module's established operation interfaces rather than replacing them:

- Quantum Notebook: add circuit/Markdown cells, write hidden Qiskit source, write Markdown, run a circuit cell and request a noise experiment through the existing acknowledged `OPENQ_AI_*` message protocol.
- Quantum Open Lab: write Qiskit source, run the configured compiler and request noise experiments through its existing acknowledged message protocol.
- Quantum Puzzle, nested App Studio, Projects, Nexus Connectors and Help: inspect the live module and perform bounded visible-control actions through the existing selector validation, role checks and confirmation gates.
- All operations return receipts. A dispatch is not treated as proof of execution; the module's ACK/result is required. The adapter stops a sequence at the first failed step.

The browser adapter is `integrations/domain-adapters/browser-module-adapter.js`; its public browser API is `window.QuOLabNexusDomainOperations`. It is initialized after the existing `QuOLabNexusAgent` frame connector loads.

## Operator service contract

`operator-adapter.js` calls an optional service at `/v1/operate`. It sends a bounded user goal, catalog version, only the allowed tool schemas, module descriptions and sanitized context. The service returns a bounded structured plan.

The host validates every tool name and can validate all arguments before the first side effect. It then executes steps sequentially through a supplied trusted executor. It never trusts the operator to execute its own plan.

## Failure semantics

- No endpoint or no permitted tools: use direct mode.
- Timeout, HTTP error, malformed plan, unlisted tool or preflight schema rejection: use direct mode before any side effect.
- Once a plan starts executing, a failed step stops the sequence. Completed operations are not replayed and the host does not silently fall back and duplicate them.
- The large model receives partial receipts and decides how to recover.
- Operator failure never changes the user's selected large-model provider.

## Security

- Never send provider credentials, raw API keys, passwords, JWTs or session tokens to the operator.
- Module actions retain existing role checks and confirmation dialogs.
- UI selectors are validated by the canonical QNexusAi connector.
- Notebook/Open Lab execution still uses the user's configured runtime and connector permissions.
- Publishing, deletion, connector administration and paid QPU operations remain subject to their existing confirmation/authorization gates.

## Deliberate integration boundary

The browser adapter is available to the native browser ecosystem. The hosted MCP endpoint is a separate server-side interface. Its current remote operations cover app drafts, workspace artifacts, connector/resource metadata and Puzzle/Projects discovery; it does not tunnel an external MCP call into a user's open browser tab. Full remote Notebook/Open Lab/Puzzle runtime adapters require server-side domain services and verified identity/scopes. The small model service is optional and is not deployed or activated by this repository change.
