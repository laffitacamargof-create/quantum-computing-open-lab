# QuOLab Nexus agent and MCP security/architecture audit

**Current snapshot: 2026-12-02.** This document supersedes the historical 2026-12-01 audit below. Repository branch: `feat/nexus-superagent-mcp-core`. Active Supabase project: QCOL2, `rtkcfbnoqbivylejhspv`.

## Current deployment state

- Supabase Edge Function `quolab-nexus-mcp` is **ACTIVE, version 18**, with gateway JWT verification disabled only so public OAuth protected-resource metadata can be read. The handler independently verifies every protected bearer token with Supabase Auth `getUser(token)` and rejects anonymous users.
- Live unauthenticated checks: protected-resource metadata returned HTTP 200; `/api/v1/resources` and `/api/v1/operator/status` returned HTTP 401.
- Fourteen additive migrations are recorded in the active QCOL2 migration history. The workspace, artifact, artifact-share, explicit read/write/execute permission, activity, connector assignment, Vault-secret and private draft tables are present.
- No migration was applied during the latest code update. Two additional workflow-security migrations are committed in the feature branch but remain unapplied: profile privilege defense-in-depth and App Studio readiness/version protection.
- PR #172 remains open and draft; it is not merged to `main`. The Vercel check currently fails because of a build-rate-limit response. GitHub Actions checks were not visible for the latest commits.
- An authenticated MCP end-to-end test has not been run because no real signed-in test-user JWT was available. Do not paste a JWT or provider secret into chat.

## Confirmed existing foundation

- QNexusAi retains the selected large-model connector for reasoning. No silent provider switching or parallel fan-out was introduced.
- Nexus Connectors has separate AI, external API and local connector types; server-side per-user connector credentials use Vault-backed references and private RPC wrappers.
- The legacy QuOLab browser username/password account remains separate from the Supabase Server Vault identity. Users who need MCP, Vault and OAuth access must sign in/register a non-anonymous Server Vault account. Existing local accounts have not been deleted or silently migrated.
- Quantum Notebook and Quantum Open Lab retain their native acknowledged browser protocols.
- Quantum App Studio private drafts are stored server-side for MCP-created drafts; the legacy local private-project flow remains separate.
- Quantum Puzzle published apps and pending submissions remain distinct from private Studio drafts.
- The selected large model remains under Nexus Connectors control. The small operator does not select or replace the large model.

## App Studio submission and Puzzle publication lifecycle\n\n- Draft edits use optimistic version checks and reset readiness to `draft`; a successful isolated Python test marks the exact unchanged version `ready`.\n- `quolab.app.submit_draft` moves a tested owned draft into the pending Puzzle review queue. Submission never publishes.\n- First-party admin tools list/read pending source and approve/reject submissions. Approval creates or increments a published catalogue version; rejection returns the draft to editable state. External OAuth clients cannot moderate.\n- Moderation fails closed until `QUOLAB_FOUNDER_USER_ID` is set to the immutable founder Auth user UUID in Edge Function secrets. The existing column grants already prevent authenticated users from updating `role` or `account_status`; the additional profile trigger is defense-in-depth.\n- Migration `20261202070000_lock_nexus_user_profile_privileged_fields.sql` adds defense-in-depth against authenticated changes to `role` or `account_status`; `20261202071000_lock_app_draft_workflow_fields.sql` prevents users from forging `ready` status or versions. Both are committed but **not applied**; submissions fail closed until `QUOLAB_APP_DRAFT_WORKFLOW_GUARD=true` is configured after the draft guard migration is applied.\n\n## Implemented remote domain operations

- **Quantum Circuit Researcher:** registered as a first-class QNexusAi module; browser adapter supports load, step, play, pause and state inspection with acknowledgements. The shell accepts handoffs only from Open Lab and Notebook, preserves the originating notebook cell, and provides Return and Save with a bounded local research snapshot. External MCP clients can call `quolab.circuit_researcher.prepare` for normalized payloads or `quolab.circuit_researcher.import_code` for Qiskit, Cirq, PennyLane and Amazon Braket source snippets; both return direct researcher URLs. Source parsing is restricted and runs locally on Founder CPU with routing disabled; the MCP service never evaluates or remotely executes source. Ideal/noiseless only, maximum 8 qubits; no measurement collapse, noise, classical feed-forward or QPU dispatch.
- **Quantum Open Lab:** create/read/update saved Qiskit circuit artifacts in an owned workspace; optimistic version checks; isolated runtime execution; saved execution receipts.
- **Quantum Notebook:** create/read/update versioned notebook artifacts with ordered code/Markdown cells; execute a selected code cell; persist outputs only if the notebook version has not changed.
- **Quantum App Studio:** create/read/update private drafts, obtain scoped editor links and run bounded Python tests in the isolated runtime. Agents cannot publish drafts.
- **Quantum Puzzle:** discover/read public published apps and run published Python source in the isolated runtime without modifying the app.
- **Nexus Connectors:** inventory, health test and assignment proposals; connector assignments are not silently applied and provider credentials are not returned.
- **Projects:** public resource discovery/search. Full remote repository editing and storage lifecycle are not implemented.
- The JavaScript MCP SDK and OpenAPI document expose the new REST routes. MCP remains the shared operation contract for external agents.

**Boundary:** remote circuit/notebook operations persist workspace artifacts. They do not mirror or control an already-open browser tab. The OCI runtime host is not provisioned, so runtime-dependent calls cannot execute yet.

## External-agent and browser-session boundary

- External MCP clients can use the server-side REST/MCP tools for saved circuits, notebooks, private drafts, tested-draft submission, public Puzzle execution, connector proposals and operator plans.
- Circuit Researcher MCP tools currently prepare validated deep links for normalized circuits or supported source code. They do **not** remotely drive an already-open Circuit Researcher iframe or stream its live simulation state back to the external MCP request.
- Native QNexusAi can operate the Researcher through the same-origin browser domain adapter and acknowledged iframe protocol.
- The legacy browser username/password profile is separate from the Supabase Server Vault identity used by MCP/OAuth. A secure per-user browser-session bridge (and consistent sign-in context) is still required before external agents can remotely operate arbitrary UI-only tools.
- Do not bridge browser control by disabling RLS, exposing service-role keys to the page, or trusting a client-supplied user ID. The remaining design must bind the browser channel to the verified Supabase user and enforce per-tool permissions.

## Two-model operator architecture

- A separate FastAPI service in `operator_service/app.py` is implemented. It accepts only bounded tool catalogs and redacted context, authenticates with a dedicated service key, validates every proposed step against supplied JSON schemas and returns a plan. It has no Supabase credentials and cannot execute tools.
- The OCI bootstrap is configured to run the operator beside the isolated Qiskit runtime, with a dedicated service key generated at first boot and model configuration intentionally empty.
- Native QNexusAi now requests operator plans through the authenticated Server Vault session. The browser never receives the operator service key. The trusted shell validates and executes bounded navigation/domain actions through the native module adapter.
- External MCP clients can use the server-side operator execution tool. The MCP host prevalidates the entire plan before the first side effect, executes sequentially, stops on failure and does not replay completed steps.
- If the operator URL/key/model is absent or the service fails, the same large-model action path remains available. The selected large-model provider is not changed.
- **No small model is connected.** The OCI host and operator service have not been provisioned; after deployment, adding the small model requires its HTTPS OpenAI-compatible endpoint, exact model identifier and provider key.

## Remaining production gates

1. **Database security migration:** the 32 applied migrations are now reconciled; after explicit approval, apply `20261202070000_lock_nexus_user_profile_privileged_fields.sql` and `20261202071000_lock_app_draft_workflow_fields.sql`; configure `QUOLAB_FOUNDER_USER_ID` and `QUOLAB_APP_DRAFT_WORKFLOW_GUARD=true` in Supabase Edge Function secrets before enabling submissions/moderation.\n2. **OCI deployment:** provision the Oracle Linux runtime/operator host using `deploy/oci/README.md`; then set `QUOLAB_RUNTIME_URL`, `QUOLAB_OPERATOR_URL` and `QUOLAB_OPERATOR_API_KEY` in Supabase Edge Function secrets.
3. **OAuth client onboarding:** Supabase OIDC discovery and the OAuth authorization/token endpoints are live. Discovery advertises authorization-code and refresh-token grants plus PKCE (S256 and plain); clients must use S256. Publish the consent page from the default branch, register clients in the Supabase Dashboard, then test code exchange, refresh, denial and revocation with ChatGPT/Claude or other target clients.
4. **Authenticated E2E:** run MCP discovery, tools/list, workspace/artifact permissions, runtime execution and operator status with a dedicated test user. Use a GitHub Actions secret for the token; never commit it or paste it into chat.
5. **Quantum hardware:** implement and verify real provider adapters/QPU job dispatch. Local Qiskit/Aer runtime execution is not QPU execution.
6. **Circuit source interoperability:** Circuit Researcher accepts normalized circuit payloads and a restricted straight-line source subset for Qiskit, Cirq, PennyLane and Amazon Braket. Arbitrary Python, loops, dynamic control flow, custom gates and unsupported framework features are rejected rather than evaluated or approximated.
7. **App lifecycle:** full HTML/JS App Studio preview and verification; Puzzle save/duplicate/evolve, review/submission and publication approval workflows.
8. **Broader connector operations:** live provider execution adapters and quota-aware failover, preserving the selected primary model and avoiding duplicate billing.
9. **Collaboration:** current sharing is artifact-level with explicit read/write/execute grants and approval. Full workspace-level multi-agent collaboration and conflict resolution remain incomplete.

## Existing project warnings

- Supabase security advisors report leaked-password protection disabled and RLS init-plan performance warnings. These are existing project settings/policies, not introduced by this branch.
- Published-app policies have duplicate permissive SELECT policies.
- A historical Supabase secret key appeared in old repository revisions and should be considered compromised until the owner verifies revocation. This audit did not inspect or disclose secret values.
- Do not disable RLS or expose service-role/provider secrets to make tests pass.

## Release rule

The architecture is materially implemented but **not production-complete**. Keep PR #172 in draft until the OCI runtime/operator host, OAuth client/token flow, authenticated end-to-end tests and the remaining provider/app lifecycle gates are verified. Do not merge or claim that only the small model remains while those gates are still open.
