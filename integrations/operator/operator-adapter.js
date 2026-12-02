(function (root) {
  "use strict";
  const DEFAULT_TIMEOUT_MS = 8000;
  const MAX_PLAN_STEPS = 24;
  const SAFE_TOOL_NAME = /^[a-z][a-z0-9_.-]{1,100}$/;

  function create(options) {
    const cfg = options || {};
    const fetcher = cfg.fetch || root.fetch;
    const endpoint = String(cfg.endpoint || "").replace(/\/+$/, "");
    const timeoutMs = Math.min(Math.max(Number(cfg.timeoutMs) || DEFAULT_TIMEOUT_MS, 1000), 20000);

    async function requestPlan(input) {
      const request = input || {};
      const toolCatalog = Array.isArray(request.toolCatalog)
        ? request.toolCatalog.slice(0, 120)
        : (Array.isArray(request.availableTools) ? request.availableTools.slice(0, 120) : []);
      const allowedTools = new Set(toolCatalog.map(item => typeof item === "string" ? item : item && item.name).filter(Boolean));
      if (!endpoint || typeof fetcher !== "function" || !allowedTools.size) {
        return { available: false, mode: "direct", reason: !allowedTools.size ? "no_allowed_tools" : "operator_not_configured" };
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const headers = { "Content-Type": "application/json", "Accept": "application/json" };
        if (cfg.apiKey) headers.Authorization = "Bearer " + cfg.apiKey;
        const response = await fetcher(endpoint + "/v1/operate", {
          method: "POST",
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            request_id: String(request.requestId || ""),
            goal: String(request.goal || "").slice(0, 12000),
            catalog_version: String(request.catalogVersion || ""),
            available_tools: toolCatalog,
            modules: Array.isArray(request.modules) ? request.modules.slice(0, 20) : [],
            context: request.context && typeof request.context === "object" ? request.context : {},
            agent: String(request.agent || "qnexusai").slice(0, 80)
          })
        });
        if (!response.ok) throw new Error("operator_http_" + response.status);
        const payload = await response.json();
        if (!payload || payload.status !== "planned" || !Array.isArray(payload.steps) || !payload.steps.length) {
          throw new Error("operator_invalid_plan");
        }
        if (payload.steps.length > MAX_PLAN_STEPS) throw new Error("operator_plan_too_large");
        const steps = payload.steps.map(step => {
          const name = String(step && step.tool || "");
          if (!step || typeof step !== "object" || !SAFE_TOOL_NAME.test(name) || !allowedTools.has(name)) {
            throw new Error("operator_tool_not_allowed");
          }
          if (!step.arguments || typeof step.arguments !== "object" || Array.isArray(step.arguments)) {
            throw new Error("operator_invalid_arguments");
          }
          return {
            tool: name,
            arguments: step.arguments,
            purpose: String(step.purpose || "").slice(0, 500),
            verification: String(step.verification || "").slice(0, 500)
          };
        });
        return { available: true, mode: "operator", planId: String(payload.plan_id || ""), steps };
      } catch (error) {
        return {
          available: false,
          mode: "direct",
          reason: error && error.name === "AbortError" ? "operator_timeout" : String(error && error.message || "operator_unavailable").slice(0, 160)
        };
      } finally {
        clearTimeout(timer);
      }
    }

    async function run(input, directExecutor, executeTool, validateToolCall) {
      if (typeof directExecutor !== "function") throw new TypeError("directExecutor is required");
      const plan = await requestPlan(input || {});
      if (!plan.available) {
        return { mode: "direct", operator: plan, result: await directExecutor(input || {}) };
      }
      if (typeof executeTool !== "function") {
        return { mode: "direct", operator: { available:false, mode:"direct", reason:"tool_executor_unavailable" }, result: await directExecutor(input || {}) };
      }

      // Validate the entire plan before the first side effect. A rejected plan falls
      // back to the large model; a runtime failure after execution starts never replays.
      try {
        for (const step of plan.steps) {
          if (typeof validateToolCall === "function") {
            const valid = await validateToolCall(step.tool, step.arguments);
            if (valid !== true) throw new Error("operator_arguments_rejected:" + step.tool);
          }
        }
      } catch (error) {
        const rejected = { available:false, mode:"direct", reason:String(error && error.message || "operator_plan_rejected").slice(0,160) };
        return { mode:"direct", operator:rejected, result:await directExecutor(input || {}) };
      }

      const receipts = [];
      for (let index=0; index<plan.steps.length; index++) {
        const step = plan.steps[index];
        try {
          const result = await executeTool(step.tool, step.arguments, { index, planId:plan.planId, purpose:step.purpose, verification:step.verification });
          const ok = !!(result && result.ok === true);
          receipts.push({ index, tool:step.tool, status:ok?"completed":"failed", result });
          if (!ok) break;
        } catch (error) {
          receipts.push({ index, tool:step.tool, status:"failed", error:String(error && error.message || error).slice(0,500) });
          break;
        }
      }
      const completed = receipts.length === plan.steps.length && receipts.every(item => item.status === "completed");
      return {
        mode:"operator",
        operator:plan,
        completed,
        partial:!completed && receipts.some(item => item.status === "completed"),
        replayed:false,
        receipts,
        nextAction:completed
          ? "Return receipts to the large model for domain-level verification."
          : "Stop. The large model must inspect partial receipts and continue without replaying completed operations."
      };
    }

    return Object.freeze({ requestPlan, run, configured: !!endpoint });
  }

  const api = Object.freeze({ create, version: "0.2.0", maxPlanSteps: MAX_PLAN_STEPS });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.QuOLabNexusOperatorAdapter = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
