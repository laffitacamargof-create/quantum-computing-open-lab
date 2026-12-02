const assert=require("node:assert/strict");
const fs=require("node:fs");
const source=fs.readFileSync("operator_service/app.py","utf8");
for(const token of [
  "QUOLAB_OPERATOR_API_KEY","QUOLAB_OPERATOR_MODEL_BASE_URL","QUOLAB_OPERATOR_MODEL_NAME",
  "QUOLAB_OPERATOR_MODEL_API_KEY","hmac.compare_digest","operator_tool_not_allowed",
  "parsed.username","parsed.password","parsed.query","parsed.fragment",
  "operator_invalid_json","operator_no_safe_plan","MAX_STEPS = 20",
  'response_format','"execution": "not_started"','"executes_tools": False',
  "_redact(body.context)","_validate_value(arguments"
]) assert.ok(source.includes(token), "operator service contract missing: "+token);
assert.match(source,/def _authorized/);
assert.match(source,/def _parse_plan/);
assert.match(source,/def _request_model/);
assert.match(source,/@app\.post\("\/v1\/operate"\)/);
assert.match(source,/@app\.get\("\/health"\)/);
assert.match(source,/Never invent identifiers/);
console.log("QuOLab small-model operator service security and planner contracts passed.");
