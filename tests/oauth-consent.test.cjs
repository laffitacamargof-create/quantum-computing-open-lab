const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const html = fs.readFileSync("oauth/consent.html", "utf8");
const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
  .map((match) => match[1].trim())
  .filter(Boolean);

assert.ok(scripts.length > 0, "OAuth consent page must contain an inline controller");
for (const script of scripts) new vm.Script(script.replace(/^import\\s+.*?;\\s*/m, ""), { filename: "oauth/consent.html" });

assert.match(html, /nexus_set_oauth_client_permissions/);
assert.match(html, /quolab-permission/);
assert.match(html, /first-party QuOLab session/);
process.stdout.write("OAuth consent page syntax and capability controls passed\\n");
