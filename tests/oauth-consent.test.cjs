const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const html = fs.readFileSync("oauth/consent.html", "utf8");
const scripts = [];
let cursor = 0;
while (true) {
  const start = html.indexOf("<script", cursor);
  if (start < 0) break;
  const contentStart = html.indexOf(">", start) + 1;
  const end = html.indexOf("</script>", contentStart);
  if (end < 0) break;
  const source = html.slice(contentStart, end).trim();
  if (source) scripts.push(source);
  cursor = end + "</script>".length;
}

assert.ok(scripts.length > 0, "OAuth consent page must contain an inline controller");
for (const script of scripts) {
  const source = script.split("\n").filter((line) => !line.trimStart().startsWith("import ")).join("\n");
  new vm.Script("(async () => {\\n" + source + "\\n})();", { filename: "oauth/consent.html" });
}

assert.match(html, /nexus_set_oauth_client_permissions/);
assert.match(html, /quolab-permission/);
assert.match(html, /first-party QuOLab session/);
process.stdout.write("OAuth consent page syntax and capability controls passed\n");
