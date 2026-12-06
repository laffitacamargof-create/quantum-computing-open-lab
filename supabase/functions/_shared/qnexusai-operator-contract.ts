/**
 * QNexusAi operator protocol v1.
 * Shared, dependency-free validation contract for the large-reasoner ↔ small-operator boundary.
 * This module deliberately grants no execution authority: every planned step is revalidated
 * against the authenticated MCP user's allowed tool set before callTool is invoked.
 */
export const OPERATOR_PROTOCOL_VERSION = "1.0.0";
export const MAX_GOAL_CHARS = 12_000;
export const MAX_STEPS = 20;
export const MAX_AVAILABLE_TOOLS = 64;
export const MAX_ARGUMENT_BYTES = 64_000;
export const MAX_CONTEXT_BYTES = 24_000;

export type OperatorTool = { name: string; inputSchema: Record<string, unknown> };
export type OperatorRequest = {
  protocol_version: typeof OPERATOR_PROTOCOL_VERSION;
  request_id: string;
  goal: string;
  catalog_version: string;
  available_tools: OperatorTool[];
  context: Record<string, unknown>;
  /** Distinguishes the authenticated entry path; both paths use this same operator core. */
  caller_type: "internal_qnexusai" | "external_ai";
  agent: "qnexusai" | "external_ai";
};
export type OperatorStep = {
  step_id: string;
  tool: string;
  arguments: Record<string, unknown>;
  purpose?: string;
  verification?: string;
};
export type OperatorPlan = {
  protocol_version: typeof OPERATOR_PROTOCOL_VERSION;
  request_id: string;
  plan_id: string;
  status: "planned";
  steps: OperatorStep[];
};
export type OperatorStepResult = {
  step_id: string;
  tool: string;
  status: "completed" | "failed" | "rejected" | "skipped";
  result?: unknown;
  error_code?: string;
  evidence?: { kind: "tool_result" | "state_snapshot" | "execution_output"; reference?: string };
};
export type OperatorExecution = {
  protocol_version: typeof OPERATOR_PROTOCOL_VERSION;
  request_id: string;
  plan_id: string;
  status: "completed" | "partial" | "failed" | "cancelled";
  steps: OperatorStepResult[];
  large_model_verification_required: true;
};

const encoder = new TextEncoder();
const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const bytes = (v: unknown) => encoder.encode(JSON.stringify(v)).byteLength;
export function redactOperatorText(value: string): string {
  return value
    .replace(/\bBearer\s+[A-Za-z0-9._~+\/-]+=*/gi, "Bearer [REDACTED]")
    .replace(/\bBasic\s+[A-Za-z0-9+/]{16,}={0,2}/gi, "Basic [REDACTED]")
    .replace(/\b(api[-_ ]?key|client[-_ ]?secret|password|access[-_ ]?token|refresh[-_ ]?token)\s*[:=]\s*["']?[^,\s;"']+/gi, "$1=[REDACTED]")
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]{1,8192}?-----END [A-Z ]*PRIVATE KEY-----/g, "[REDACTED_PRIVATE_KEY]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[REDACTED_JWT]")
    .replace(/\b(?:sk|rk|pk)-[A-Za-z0-9_-]{16,}\b/gi, "[REDACTED_API_KEY]")
    .replace(/\bsk_(?:live|test)_[A-Za-z0-9]{12,}\b/gi, "[REDACTED_API_KEY]")
    .replace(/\bgh[pousr]_[A-Za-z0-9]{20,}\b/gi, "[REDACTED_TOKEN]")
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, "[REDACTED_AWS_KEY]")
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[REDACTED_GOOGLE_KEY]");
}
const safeId = (v: unknown) => typeof v === "string" && /^[A-Za-z0-9._:-]{8,128}$/.test(v);

export function validateOperatorRequest(v: unknown): v is OperatorRequest {
  if (!isRecord(v) || v.protocol_version !== OPERATOR_PROTOCOL_VERSION ||
      !safeId(v.request_id) ||
      !["internal_qnexusai", "external_ai"].includes(String(v.caller_type)) ||
      !["qnexusai", "external_ai"].includes(String(v.agent)) ||
      (v.caller_type === "internal_qnexusai" && v.agent !== "qnexusai") ||
      (v.caller_type === "external_ai" && v.agent !== "external_ai") ||
      typeof v.goal !== "string" || !v.goal.trim() || v.goal.length > MAX_GOAL_CHARS ||
      typeof v.catalog_version !== "string" || v.catalog_version.length > 80 ||
      !Array.isArray(v.available_tools) || v.available_tools.length < 1 ||
      v.available_tools.length > MAX_AVAILABLE_TOOLS || !isRecord(v.context) || bytes(v.context) > MAX_CONTEXT_BYTES) return false;
  const names = new Set<string>();
  for (const tool of v.available_tools) {
    if (!isRecord(tool) || typeof tool.name !== "string" || !tool.name.startsWith("quolab.") ||
        tool.name === "quolab.operator.execute" || !isRecord(tool.inputSchema) || names.has(tool.name)) return false;
    names.add(tool.name);
  }
  return true;
}

export function validateOperatorPlan(v: unknown, request: OperatorRequest): v is OperatorPlan {
  if (!isRecord(v) || v.protocol_version !== OPERATOR_PROTOCOL_VERSION ||
      v.request_id !== request.request_id || !safeId(v.plan_id) || v.status !== "planned" ||
      !Array.isArray(v.steps) || v.steps.length < 1 || v.steps.length > MAX_STEPS) return false;
  const allowed = new Set(request.available_tools.map(t => t.name));
  const seen = new Set<string>();
  for (const step of v.steps) {
    if (!isRecord(step) || typeof step.step_id !== "string" || !safeId(step.step_id) || seen.has(step.step_id) ||
        typeof step.tool !== "string" || !allowed.has(step.tool) ||
        !isRecord(step.arguments) || bytes(step.arguments) > MAX_ARGUMENT_BYTES) return false;
    if (step.purpose !== undefined && (typeof step.purpose !== "string" || step.purpose.length > 300)) return false;
    if (step.verification !== undefined && (typeof step.verification !== "string" || step.verification.length > 300)) return false;
    seen.add(step.step_id);
  }
  return true;
}

export function redactOperatorContext(context: Record<string, unknown>): Record<string, unknown> {
  const serialized = JSON.stringify(context, (key, value) =>
    /secret|token|password|api.?key|private.?key|signing.?key|credential|authorization|cookie|session/i.test(key)
      ? "[REDACTED]" : typeof value === "string" ? redactOperatorText(value) : value);
  if (encoder.encode(serialized).byteLength <= MAX_CONTEXT_BYTES) return JSON.parse(serialized);
  return { truncated: true, reason: "context_budget_exceeded", preview: serialized.slice(0, 8_000) };
}

export function buildOperatorExecution(
  requestId: string, planId: string, steps: OperatorStepResult[], cancelled = false,
): OperatorExecution {
  const complete = steps.length > 0 && steps.every(s => s.status === "completed");
  const failed = steps.some(s => s.status === "failed" || s.status === "rejected");
  return {
    protocol_version: OPERATOR_PROTOCOL_VERSION, request_id: requestId, plan_id: planId,
    status: cancelled ? "cancelled" : complete ? "completed" : failed ? "partial" : "failed",
    steps, large_model_verification_required: true,
  };
}
