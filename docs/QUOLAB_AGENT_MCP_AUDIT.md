# QuOLab Nexus agent and MCP security/architecture audit

Audit basis: repository main at 2026-12-01, active configured Supabase project metadata and schema, current Edge Function versions, and the first additive implementation on feat/nexus-superagent-mcp-core. Static review only; no production writes or deployments were performed.

## Confirmed existing foundation

- QNexusAi 1.9.0 already has a module tool catalog, live iframe inspection, bounded UI actions, event deltas, multi-turn task execution and evidence checks.
- Nexus Connectors has separate AI, external API and local connector types; resource slots include CPU, QPU and storage.
- The selected large-model connector remains a user choice in Nexus Connectors. This audit does not change that selection.
- Quantum Notebook and Quantum Open Lab are integrated through existing module protocols.
- Quantum App Studio has Python/HTML editing, preview, backend execution and local private projects. The normal private Studio repository is stored in browser localStorage.
- Quantum Puzzle reads published applications and handles pending submissions. Private Studio projects are not the same thing as published or pending apps.
- The configured Supabase URL in the repository points to project rtkcfbnoqbivylejhspv (QCOL2), which was ACTIVE_HEALTHY during the audit. The older QCOL project was INACTIVE. The branch does not target the inactive projects.
- The active project already contains user profiles, user API connection records, published/pending app tables, resource repository tables and security-hardened RPC functions.
- Supabase reports 17 applied migrations through 20261119200334. The GitHub repository did not contain the later database migrations 20261118231452, 20261119200318 and 20261119200334 when inspected. This is schema/migration-source drift; reconcile the missing SQL before applying new production migrations.

## Critical identity finding — blocks hosted external-agent production auth

The normal QuOLab web account flow is currently client-side:
- index.html stores users and passwords in browser localStorage and keeps the current user in openq_cur_user.
- Registration and login compare local browser records; they do not authenticate a Supabase Auth user.
- quolab-nexus-account.html changes passwords in that same local browser store.
- The AI gateway separately creates an anonymous Supabase Auth session in sessionStorage under quolab_nexus_ai_auth_v1.

The active database policies for nexus_user_profiles and nexus_user_api_connections explicitly reject anonymous Supabase identities. Therefore the current local QuOLab username/role cannot be treated as a trusted MCP identity, and the anonymous AI-gateway session is not a valid substitute for an authenticated user account.

Do not connect ChatGPT/Claude OAuth to localStorage passwords or trust browser-supplied roles. A production OAuth 2.1 authorization server requires a server-verifiable QuOLab identity and consent flow. The account system must be migrated to a real server-backed identity provider (preferably Supabase Auth with a deliberate username/email migration) before production MCP OAuth can be completed safely. Existing local accounts/data must not be deleted during that migration.

## Other important findings

- Nexus Connectors' browser vault encrypts secrets with AES-GCM and an IndexedDB non-extractable key, but connector records/assignments are device-local. This is not a cross-device central vault.
- The active project has a server-side nexus_user_api_connections table with RLS and secret_ref fields; it had zero connection rows during the audit. The new MCP connector list intentionally omits secret_ref and credential material.
- The current AI connector policy limits the QNexusAi selection to the first eligible AI connector. The UI and routing behavior are already covered by regression tests. Do not replace this with parallel fan-out or silent model switching. A quota-aware failover policy must preserve the selected primary model and be separately designed/tested.
- quolab-nexus-tool-connector.js is a sanitized telemetry/context bridge. It is not a stable public domain API and must not become the sole MCP execution interface.
- QNexusAi continues to use the selected large model for reasoning. This branch now loads a typed browser domain adapter into the native shell and exposes its operations as validated QNexusAi action blocks. The optional small-operator planner remains unconfigured and is not connected to the live model loop; this is deliberate for the current phase.
- Published app policies have duplicate permissive SELECT policies. Supabase advisors also report leaked-password protection disabled. These are existing project warnings, not introduced by this branch.
- SECURITY.md says a historical Supabase secret key appeared in old repository revisions and should be considered compromised until verified revoked. This audit did not inspect or disclose secret values and cannot verify revocation.

## Additions in this branch

- Private quantum_app_drafts table with per-user RLS.
- nexus_agent_activity audit table with per-user RLS.
- Private, expiring, per-draft capability-link token table. Only SHA-256 token hashes are stored; raw link tokens are returned once in a URL fragment, scoped to one draft, and expire after 24 hours.
- MCP endpoint with direct tools for ecosystem discovery, user connector inventory, connector assignment proposals, public Puzzle app discovery, public Projects search, agent activity, and private Studio draft create/read/update/open-link.
- Studio deep-link loader and save bridge for private MCP-created drafts.
- Optional small-operator adapter with sequential plan execution, preflight validation, direct fallback before side effects, and no-replay partial-failure behavior.
- Native browser module adapter wired to QNexusAi: Notebook and Open Lab use their inherited acknowledged action protocols; Puzzle, nested Studio, Projects, Nexus Connectors and Help use the guarded UI connector.
- JavaScript REST/MCP client SDK with signed-in token injection and modern protocol headers.

## Not yet production complete

1. Supabase Auth identity migration and OAuth 2.1 + PKCE authorization server.
2. MCP client compatibility tests against ChatGPT and Claude.
3. Browser E2E test of Studio fragment link, draft load, preview and save.
4. Full domain operations for Notebook, Open Lab, Puzzle lifecycle, resource status, connector assignments/approval, runtime jobs and verification.
5. REST/OpenAPI facade and Python/JS SDK over the same operation contracts.
6. Native QNexusAi integration of the optional operator while keeping the large-model selection intact.
7. Small-operator server deployment, catalog/context packaging, monitoring and failure recovery.
8. Shared Workspace versioning and explicit cross-agent project permissions.
9. Provider quota-aware rotation that preserves the selected primary model and does not double-bill by parallel racing.

## Deployment safety

No migration or Edge Function in this branch has been deployed to the active Supabase project. No production database records were modified. Do not merge/deploy this as a completed integration until the identity/OAuth blocker and listed end-to-end tests are resolved.
