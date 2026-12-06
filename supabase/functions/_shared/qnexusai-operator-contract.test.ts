import {
  buildOperatorExecution, redactOperatorContext, redactOperatorText, validateOperatorPlan,
  validateOperatorRequest, type OperatorRequest,
} from "./qnexusai-operator-contract.ts";

const request: OperatorRequest = {
  protocol_version: "1.0.0",
  request_id: "request-12345678",
  goal: "Inspect the active notebook",
  catalog_version: "test-catalog",
  caller_type: "internal_qnexusai",
  agent: "qnexusai",
  available_tools: [{ name: "quolab.quantum.notebook.get", inputSchema: { type: "object" } }],
  context: { active_module: "architect-pro" },
};

Deno.test("accepts a bounded, authenticated operator request envelope", () => {
  if (!validateOperatorRequest(request)) throw new Error("valid request rejected");
});

Deno.test("rejects duplicate or unapproved plan steps", () => {
  const plan = {
    protocol_version: "1.0.0", request_id: request.request_id,
    plan_id: "plan-12345678", status: "planned",
    steps: [
      { step_id: "step-00000001", tool: "quolab.quantum.notebook.get", arguments: {} },
      { step_id: "step-00000001", tool: "quolab.quantum.notebook.get", arguments: {} },
    ],
  };
  if (validateOperatorPlan(plan, request)) throw new Error("duplicate step accepted");
  plan.steps[1].step_id = "step-00000002";
  plan.steps[1].tool = "quolab.admin.delete_everything";
  if (validateOperatorPlan(plan, request)) throw new Error("unapproved tool accepted");
});

Deno.test("rejects request-id substitution and oversized step arguments", () => {
  const plan = {
    protocol_version: "1.0.0", request_id: "request-87654321",
    plan_id: "plan-12345678", status: "planned",
    steps: [{ step_id: "step-00000001", tool: "quolab.quantum.notebook.get", arguments: {} }],
  };
  if (validateOperatorPlan(plan, request)) throw new Error("request ID mismatch accepted");
  plan.request_id = request.request_id;
  plan.steps[0].arguments = { payload: "x".repeat(64_001) };
  if (validateOperatorPlan(plan, request)) throw new Error("oversized step arguments accepted");
});

Deno.test("redacts secrets recursively before operator context leaves gateway", () => {
  const safe = redactOperatorContext({ nested: { apiKey: "never-show", note: "ok" }, access_token: "never-show" });
  const serialized = JSON.stringify(safe);
  if (serialized.includes("never-show") || !serialized.includes("[REDACTED]")) throw new Error("secret redaction failed");
});

Deno.test("partial result envelope requires large-model verification", () => {
  const result = buildOperatorExecution("request-12345678", "plan-12345678", [
    { step_id: "step-00000001", tool: "quolab.quantum.notebook.get", status: "completed" },
    { step_id: "step-00000002", tool: "quolab.quantum.notebook.update", status: "failed", error_code: "conflict" },
  ]);
  if (result.status !== "partial" || result.large_model_verification_required !== true) throw new Error("partial result semantics invalid");
});

Deno.test("accepts external AI requests through the same operator contract", () => {
  const external: OperatorRequest = {
    ...request,
    request_id: "external-12345678",
    caller_type: "external_ai",
    agent: "external_ai",
  };
  if (!validateOperatorRequest(external)) throw new Error("external request rejected");
});

Deno.test("supports a bounded 64-tool gateway catalog without caller-supplied tool names", () => {
  const bounded: OperatorRequest = {
    ...request,
    available_tools: Array.from({ length: 64 }, (_, i) => ({
      name: `quolab.capability.tool_${String(i).padStart(2, "0")}`,
      inputSchema: { type: "object", properties: {} },
    })),
  };
  if (!validateOperatorRequest(bounded)) throw new Error("64-tool gateway catalog rejected");
  bounded.available_tools.push({ name: "quolab.capability.tool_64", inputSchema: { type: "object" } });
  if (validateOperatorRequest(bounded)) throw new Error("65-tool catalog accepted");
});

Deno.test("marks cancellation as distinct from completion or failure", () => {
  const result = buildOperatorExecution("request-12345678", "plan-12345678", [
    { step_id: "step-00000001", tool: "quolab.quantum.notebook.get", status: "completed" },
  ], true);
  if (result.status !== "cancelled") throw new Error("cancelled execution reported as completed");
});

Deno.test("redacts bearer tokens, JWTs and common provider keys embedded in free text", () => {
  const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signaturewithlongvalue";
  const providerKey = "sk-or-v1-abcdefghijklmnopqrstuvwxyz123456";
  const safe = redactOperatorText(`Authorization: Bearer ${jwt}; key=${providerKey}`);
  if (safe.includes(jwt) || safe.includes(providerKey)) throw new Error("free-text credential leaked");
  if (!safe.includes("[REDACTED]")) throw new Error("bearer token was not redacted");
  const pem = "-----BEGIN PRIVATE KEY-----\\nnot-a-real-private-key-material\\n-----END PRIVATE KEY-----";
  const broader = redactOperatorText("api_key=secret-value-123; Basic abcdefghijklmnopqrstuvwxyz123456; " + pem);
  if (broader.includes("secret-value-123") || broader.includes("abcdefghijklmnopqrstuvwxyz123456") || broader.includes("not-a-real-private-key-material")) throw new Error("additional credential pattern leaked");
});
