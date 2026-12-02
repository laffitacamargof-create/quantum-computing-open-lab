const fs = require("node:fs");
const assert = require("node:assert/strict");

const read = (path) => fs.readFileSync(path, "utf8");
const admin = read("supabase/functions/quolab-nexus-admin/index.ts");
const ai = read("supabase/functions/quolab-nexus-ai/index.ts");
const sandbox = read("quolab_execution_sandbox.py");
const app = read("app.py");
const flask = read("quolab_nexus_server.py");
const runtimeAuth = read("quolab_runtime_auth.py");
const connectorVaultSql = read("supabase/migrations/20261202055046_nexus_connector_vault.sql");
const connectorVaultGrantSql = read("supabase/migrations/20261202055434_nexus_connector_vault_grant_hardening.sql");
const connectorCore = read("quolab-nexus-connectors-core.js");
const connectorPage = read("quolab-nexus-connectors.html");
const shell = read("index.html");
const secureIdentitySql = read("supabase/migrations/20261202055818_nexus_secure_user_identity.sql");
const activeGuardSql = read("supabase/migrations/20261202060121_nexus_active_user_access_guard.sql");
const vaultPrivateSql = read("supabase/migrations/20261202061005_nexus_vault_private_rpc_wrappers.sql");
const sharePrivateSql = read("supabase/migrations/20261202061039_nexus_share_private_rpc_wrappers.sql");
const fkIndexSql = read("supabase/migrations/20261202061309_nexus_foreign_key_indexes.sql");
const artifactExecuteSql = read("supabase/migrations/20261202062214_nexus_artifact_execute_permissions.sql");
const oauthPermissionsSql = read("supabase/migrations/20261202063350_nexus_oauth_client_permissions.sql");
const oauthConsent = read("oauth/consent.html");
const config = read("quolab-nexus-supabase-config.js");
const requirements = read("requirements.txt");
const docker = read("Dockerfile");
const pages = read(".github/workflows/deploy-pages.yml");

assert.match(admin, /const origins = new Set/);
assert.match(admin, /MAX_BODY = 2_300_000/);
assert.match(admin, /async function readBody/);
assert.match(admin, /function rateLimited/);
assert.match(admin, /founderActions/);
assert.match(admin, /repo_is_founder/);
assert.match(admin, /secret\.startsWith\("sb_secret_"\)/);
assert.doesNotMatch(admin, /Access-Control-Allow-Origin["']\s*:\s*["']\*["']/);

assert.match(ai, /supabase\.auth\.getUser\(token\)/);
assert.match(ai, /user\.is_anonymous !== true/);
assert.match(ai, /secure_user_profile_required/);
assert.match(ai, /account_not_active/);
assert.match(ai, /withinRateLimit\(user\.id\)/);
assert.match(ai, /async function readLimitedText/);
assert.match(ai, /payload_too_large/);

assert.match(sandbox, /shutil\.which\("bwrap"\)/);
assert.match(sandbox, /--unshare-all/);
assert.match(sandbox, /sandbox_runtime_status/);
// Bubblewrap maps the invoking container user to namespace root by default.
// Do not request an unmapped nobody UID/GID in restricted hosted containers.
assert.doesNotMatch(sandbox, /"--uid"|"--gid"/);
assert.ok(sandbox.includes("os.path.realpath(path)"));
assert.ok(sandbox.includes('"--ro-bind",source,path'));
assert.match(sandbox, /--unshare-all/);
assert.match(sandbox, /No se ejecutó código fuera del aislamiento/);
assert.match(app, /execute_isolated\(code\)/);
assert.match(flask, /execute_isolated\(code\)/);
assert.doesNotMatch(app, /\bexec\s*\(/);
assert.doesNotMatch(flask, /\bexec\s*\(/);
assert.match(app, /verify_supabase_user/);
assert.match(app, /allow_execution/);
assert.match(flask, /verify_supabase_user/);
assert.match(flask, /allow_execution/);
assert.ok(runtimeAuth.includes("/auth/v1/user"));
assert.match(runtimeAuth, /is_anonymous/);
assert.match(runtimeAuth, /MAX_REQUESTS_PER_WINDOW/);
assert.match(connectorVaultSql, /vault\.create_secret/);
assert.match(connectorVaultSql, /vault\.update_secret/);
assert.match(connectorVaultSql, /vault\.decrypted_secrets/);
assert.match(connectorVaultSql, /enable row level security/i);
assert.match(connectorVaultSql, /signed_in_user_required/);
assert.match(connectorVaultSql, /service_role_required/);
assert.match(connectorVaultSql, /nexus_connector_secret_cleanup/);
assert.match(connectorVaultGrantSql, /revoke execute.*from service_role/i);
assert.match(connectorCore, /nexus_store_connector_secret/);
assert.match(connectorCore, /quolab_nexus_server_auth_v1/);
assert.match(connectorCore, /ServerVault/);
assert.match(connectorPage, /NC\.ServerVault\.sync/);
assert.match(connectorPage, /server credential cleanup still needs attention/);
const secureRegister = shell.slice(shell.indexOf("async function doRegister"), shell.indexOf("function doFounder"));
assert.ok(secureRegister.includes("/auth/v1/signup"));
assert.ok(!secureRegister.includes("dbSet('users'") && !secureRegister.includes('dbSet("users"'));
assert.match(shell, /SERVER_AUTH_STORAGE_KEY/);
assert.match(shell, /secureSession/);
assert.ok(secureIdentitySql.includes("create or replace function public.nexus_handle_new_user"));
assert.ok(secureIdentitySql.includes("revoke update on public.nexus_user_profiles from authenticated"));
assert.ok(activeGuardSql.includes("account_status = 'active'"));
assert.match(activeGuardSql, /nexus_connector_active_owner_guard/);
assert.ok(vaultPrivateSql.includes("connector_private.nexus_store_connector_secret"));
assert.match(vaultPrivateSql, /security invoker/);
assert.ok(sharePrivateSql.includes("connector_private.nexus_approve_agent_share"));
assert.match(sharePrivateSql, /security invoker/);
assert.match(fkIndexSql, /nexus_agent_artifact_shares_grantee_user_id_idx/);
assert.match(fkIndexSql, /nexus_connector_assignment_proposals_connector_id_idx/);
assert.match(artifactExecuteSql, /array\[\x27read\x27,\x27write\x27,\x27execute\x27\]/);
assert.match(artifactExecuteSql, /Owners and shared users read agent artifacts/);

assert.match(secureIdentitySql, /username_ci/);
assert.match(oauthConsent, /quolab_nexus_server_auth_v1/);
assert.ok(oauthConsent.includes("quolab-nexus-connectors.html?server-auth=1"));



assert.match(config, /sb_publishable_/);
assert.doesNotMatch(config, /sb_secret_|SUPABASE_SERVICE_ROLE_KEY/);
assert.doesNotMatch(requirements, /^(<<<<<<<|=======|>>>>>>>)/m);
assert.match(docker, /bubblewrap/);
assert.match(docker, /USER 10001:10001/);
assert.match(pages, /path: dist/);
assert.ok(pages.includes("cp oauth/consent.html dist/oauth/consent.html"));
assert.ok(oauthConsent.includes("getAuthorizationDetails"));
assert.ok(oauthConsent.includes("approveAuthorization"));
assert.ok(oauthConsent.includes("denyAuthorization"));
assert.ok(oauthConsent.includes("textContent"));
assert.doesNotMatch(oauthConsent, /sb_secret_|service_role/i);
assert.match(pages, /cp quolab-nexus-\*\.js dist/);
assert.match(pages, /test ! -e dist\/quolab_execution_sandbox\.py/);

console.log("QuOLab Nexus security invariants passed.");
