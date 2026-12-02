# QuOLab Nexus agent architecture and MCP

This branch introduces an additive foundation. It does not replace QNexusAi, Nexus Connectors, Quantum Notebook, Quantum Open Lab, Quantum App Studio or Quantum Puzzle.

## Two-model operating contract

- Native QNexusAi keeps the large model selected in Nexus Connectors. The small operator is an optional operational specialist, not a reasoning dependency.
- External AI clients use their own large model for reasoning. The QuOLab small operator may later be delegated to for tool operation and ecosystem knowledge.
- Every operator capability must also be directly callable by the large model/client. Operator failure must not block direct execution.
- The large model handles physics, mathematics, programming and deep reasoning. The operator handles intent normalization, tool discovery, parameters, navigation, operation, monitoring and evidence collection.
- Runtime results are evidence; the large model verifies scientific and programming correctness.

## Initial implementation

- Private app drafts and per-user RLS.
- Agent activity audit records.
- Versioned shared workspaces and artifacts for apps, notebooks, circuits, algorithms, projects, files and execution reports.
- Cross-user share proposals; artifact access is not granted until the recipient explicitly approves through the protected database function.
- Stateless JSON-RPC MCP endpoint with initialize, tools/list, tools/call, resources/list and resources/read.
- Initial tools: ecosystem description, resources list, create/read/update private app draft and obtain direct Studio URL.
- No publish tool is exposed; creating or editing a draft cannot publish it.
- Optional operator delegation is exposed as quolab.operator.execute. It calls a server-side small-operator endpoint only when QUOLAB_OPERATOR_URL and QUOLAB_OPERATOR_API_KEY are configured. Without them, it immediately returns direct mode so the large model can execute the same tools itself.
- The operator returns a bounded operation plan; the MCP host validates allowed tools and arguments, executes sequentially and returns per-step evidence. A partial failure is not automatically replayed.
- MCP uses a signed-in Supabase user JWT and the publishable key. No service-role key or provider secret is sent to an AI client.

## Known integration gaps (must be completed before production claim)

1. This first MCP transport authenticates with a signed-in Supabase JWT. It is not yet a full OAuth 2.1 authorization-code + PKCE server for hosted ChatGPT/Claude connectors.
2. The direct Studio URL uses ?nexusDraft=<uuid>. The Studio deep-link loader/save bridge still needs implementation and browser verification.
3. This first tool set covers app drafts and ecosystem discovery only. Notebook, Open Lab, Puzzle, resources, connector assignment, runtime execution and shared workspace actions still need domain adapters.
4. The native QNexusAi operator adapter and optional small-model service are not yet connected. Direct tool execution is intentionally implemented first.
5. A REST/OpenAPI facade and Python/JS SDK remain to be added over the same operation contracts.

## Security and reliability rules

- Never expose provider credentials. Connector secrets remain in the server-side vault.
- Separate read, create/update, execute, publish, connector administration and destructive scopes.
- Require explicit consent for publish, delete, connector reassignment, paid QPU jobs and other consequential actions.
- Use idempotency keys before exposing non-idempotent execution/job submission.
- Every operation should return structured status, operation ID, evidence references and safe error codes.
- Keep user artifacts, agent sessions and audit records isolated by owner and client identity.
- The operator must be replaceable and optional; do not bake model-specific assumptions into the operation layer.
- QNexusAi and external agents can collaborate through the same artifact IDs and versions. Cross-account access uses recipient-approved grants; same-account agents share the user's workspace under the user's identity.

## Deployment order

1. Apply the additive migration to the configured QuOLab Supabase project.
2. Deploy supabase/functions/quolab-nexus-mcp.
3. Implement and test Studio deep-link loading/saving for nexusDraft.
4. Implement OAuth 2.1 + PKCE and protected-resource metadata for hosted MCP clients.
5. Expand operation adapters, then connect QNexusAi and optional operator service.
6. Complete the server-backed identity migration, then run browser, MCP protocol, OAuth, RLS, ownership, fallback and regression tests before production rollout.
