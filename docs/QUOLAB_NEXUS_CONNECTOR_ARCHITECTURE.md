# QuOLab Nexus connector architecture

This branch implements Supabase-backed connector configuration without changing the existing shell layout.

## Source of truth

- `nexus_connector_routes`: per-user, per-tool CPU/QPU/Storage assignments. Every row carries a revision; writes use optimistic concurrency and validate that the connector belongs to the authenticated user and matches the requested slot.
- `nexus_user_api_connections`: external API and AI connector metadata. Credentials are not stored in this table; only a Vault reference is stored.
- Supabase Vault: external API and AI credentials. The browser may restore a credential only for its owner through `quolab-nexus-connector-vault`; the value is re-encrypted in the device Vault before being cached locally.
- `nexus_founder_connector_routes`: the founder's global CPU/QPU/Storage defaults. Only the founder-authorized Edge Function can write this table. A route records the founder account that owns the connector.
- `nexus_ai_provider_routes`: per-user AI provider priority and enablement, separate from CPU/QPU/Storage routes.
- `nexus_published_connectors`: public community catalog. Private/local connector packages remain on the device and are not uploaded automatically.

## Route identities

| Runtime/tool | Route module | Slots |
|---|---|---|
| Quantum Open Lab | `architect` | CPU, QPU, Storage |
| Quantum Notebook | `architect-pro` | CPU, QPU, Storage |
| Quantum Puzzle and its Publish interface | `quantum-puzzle` | CPU, QPU, Storage |
| Published Quantum App runtime | `quantum-app` | CPU, QPU, Storage |
| Quantum App Studio | `quantum-app-studio` | CPU, QPU, Storage |

The published app runtime has its own route identity. It no longer inherits the Quantum Puzzle/Publish or Studio connector assignment. Studio's selected connector is not copied into the published app; a published app resolves its own runtime route.

## Resolution rules

1. Use the tool's own assignment if present and valid.
2. If the tool has no assignment, use the corresponding Founder CPU/QPU/Storage default.
3. If neither exists, return an explicit unavailable-route error. Do not use stale local route values.
4. A Founder request is executed by `quolab-nexus-connector-proxy`; founder credentials remain server-side.
5. The proxy independently checks that the tool has no own connector assignment before using the Founder route.
6. AI providers are tried sequentially by their saved priority. A failed provider advances to the next enabled provider; no provider is silently activated or replaced.

## Edge Functions

- `quolab-nexus-connector-vault`: verifies the authenticated owner and restores that owner's credential from Vault.
- `quolab-nexus-connector-proxy`: executes a request through the configured Founder connector, validates the route and tool slot, blocks private-network destinations, prevents cross-origin paths and redirects, and never returns the secret.
- `quolab-nexus-founder-routes`: lists safe Founder route metadata and writes defaults only after validating the Founder key.

All service credentials are read from Edge Function environment variables. No service-role key or external API secret is committed to browser code or this repository.

## Quantum App Studio publication

Both the direct menu entry and the Studio opened inside Quantum Publish use the same `quantumSync.publishApp` implementation in the Quantum Puzzle publisher. The shell validates the Studio iframe source, queues a request until the shared publisher announces readiness, relays the request, and returns the matching acknowledgement. A timed-out request is removed from the queue. The pending submission RPC is idempotent by app ID, so a retry updates the same pending app instead of creating duplicates.

## Migrations and checks

The branch contains the matching SQL migrations under `supabase/migrations/`. They add the Founder defaults, AI provider priorities, registered-user RLS, first-write revision handling, connector ownership checks, and the independent `quantum-app` route identity.

The deployed Supabase project currently has the tables, RLS policies, RPCs and three Edge Functions. Its connector and route tables are empty, so there are no pre-existing cloud connector records to migrate at the database level. Existing device-local external/AI connectors are migrated to the authenticated account when the Connectors page loads; private local connector packages remain local.

End-to-end tests that require a real Founder key and actual external CPU/QPU/Storage providers must be run after the founder defaults and provider credentials are configured.

## Route invalidation and runtime enforcement

- Every tool identity exposes independent CPU, QPU and Storage slots. Quantum Puzzle may attach multiple connectors to a slot; other tools use one connector per slot.
- Supabase route rows are authoritative. Browser-local tool tags are derived from the route rows after initialization and are never replayed over a newer server assignment.
- The shell broker refreshes route assignments before each API decision. Published app frames are identified by their app ID and use the `quantum-app` route identity, not Quantum Puzzle or Studio routes.
- Published app Python execution and app-side API calls go through the same broker and connector assignments. The legacy server URL is not used as an execution bypass.
- Disabling or deleting a connector removes its ID from all route arrays in the same database transaction and increments the affected route revisions. A tool then resolves through its own assignment, the founder fallback, or an explicit no-route error.
- Cloud connector metadata is refreshed on a short cache window; private local connectors remain device-local.

## AI and community boundaries

- AI providers are stored separately from CPU/QPU/Storage assignments. Multiple providers may be enabled; calls are attempted in ascending priority order until one succeeds.
- API secrets are stored in Supabase Vault and are never included in public connector manifests.
- Private local connectors remain local. A community connector is published only through the explicit review workflow; the public catalog contains its validated manifest and code, not private credentials.
