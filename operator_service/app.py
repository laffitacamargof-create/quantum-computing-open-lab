"""Stateless, bounded small-model planner for QuOLab Nexus.

The service proposes operations only. The authenticated MCP host validates and
executes every step; this process never receives Supabase user tokens or runs tools.
"""
from __future__ import annotations

import hmac
import json
import os
import re
import secrets
import time
from collections import defaultdict
from threading import Lock
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

MAX_BODY_CHARS = 64_000
MAX_TOOLS = 24
MAX_STEPS = 20
MAX_CONTEXT_CHARS = 24_000
WINDOW_SECONDS = 60
MAX_REQUESTS_PER_WINDOW = 60
_BUCKETS: dict[str, tuple[float, int]] = {}
_LOCK = Lock()

app = FastAPI(title="QuOLab Nexus Operator", version="1.0.0")


class OperateRequest(BaseModel):
    request_id: str = Field(default="", max_length=80)
    goal: str = Field(min_length=1, max_length=12_000)
    catalog_version: str = Field(default="", max_length=40)
    available_tools: list[dict] = Field(min_length=1, max_length=MAX_TOOLS)
    modules: list[dict] = Field(default_factory=list, max_length=20)
    context: dict = Field(default_factory=dict)
    agent: str = Field(default="qnexusai", max_length=80)


def _env(name: str) -> str:
    return os.environ.get(name, "").strip()


def _redact(value, depth=0):
    if depth > 8:
        return "[DEPTH_LIMIT]"
    if isinstance(value, dict):
        return {
            str(key): ("[REDACTED]" if re.search(r"secret|token|password|api.?key|credential|authorization", str(key), re.I)
                       else _redact(item, depth + 1))
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [_redact(item, depth + 1) for item in value[:200]]
    if isinstance(value, str):
        return value[:8000]
    if value is None or isinstance(value, (bool, int, float)):
        return value
    return str(value)[:1000]


def _model_configured() -> bool:
    base = _env("QUOLAB_OPERATOR_MODEL_BASE_URL")
    model = _env("QUOLAB_OPERATOR_MODEL_NAME")
    key = _env("QUOLAB_OPERATOR_MODEL_API_KEY")
    parsed = urlparse(base)
    return (
        parsed.scheme == "https"
        and bool(parsed.netloc)
        and not parsed.username
        and not parsed.password
        and not parsed.query
        and not parsed.fragment
        and bool(model)
        and bool(key)
    )


def _authorized(authorization: str | None) -> bool:
    expected = _env("QUOLAB_OPERATOR_API_KEY")
    supplied = authorization[7:].strip() if authorization and authorization.lower().startswith("bearer ") else ""
    return bool(expected and supplied and hmac.compare_digest(expected, supplied))


def _rate_limit(client: str) -> bool:
    now = time.monotonic()
    with _LOCK:
        started, count = _BUCKETS.get(client, (now, 0))
        if now - started >= WINDOW_SECONDS:
            started, count = now, 0
        if count >= MAX_REQUESTS_PER_WINDOW:
            _BUCKETS[client] = (started, count)
            return False
        _BUCKETS[client] = (started, count + 1)
        if len(_BUCKETS) > 10_000:
            for key, (stamp, _) in list(_BUCKETS.items()):
                if now - stamp > WINDOW_SECONDS:
                    _BUCKETS.pop(key, None)
        return True


def _validate_value(value, schema, path="$"):
    if not isinstance(schema, dict):
        raise ValueError("invalid_tool_schema")
    kind = schema.get("type")
    valid = {
        "object": lambda x: isinstance(x, dict),
        "array": lambda x: isinstance(x, list),
        "string": lambda x: isinstance(x, str),
        "integer": lambda x: isinstance(x, int) and not isinstance(x, bool),
        "number": lambda x: isinstance(x, (int, float)) and not isinstance(x, bool),
        "boolean": lambda x: isinstance(x, bool),
        "null": lambda x: x is None,
    }
    if kind in valid and not valid[kind](value):
        raise ValueError("invalid_arguments:" + path)
    if "enum" in schema and value not in schema["enum"]:
        raise ValueError("invalid_arguments:" + path)
    if isinstance(value, str):
        if len(value) > schema.get("maxLength", 1_000_000):
            raise ValueError("invalid_arguments:" + path)
        if len(value) < schema.get("minLength", 0):
            raise ValueError("invalid_arguments:" + path)
        if schema.get("format") == "uuid" and not re.fullmatch(
            r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}", value
        ):
            raise ValueError("invalid_arguments:" + path)
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if "minimum" in schema and value < schema["minimum"]:
            raise ValueError("invalid_arguments:" + path)
        if "maximum" in schema and value > schema["maximum"]:
            raise ValueError("invalid_arguments:" + path)
    if isinstance(value, list):
        if len(value) < schema.get("minItems", 0) or len(value) > schema.get("maxItems", 1_000_000):
            raise ValueError("invalid_arguments:" + path)
        item_schema = schema.get("items")
        if item_schema:
            for index, item in enumerate(value):
                _validate_value(item, item_schema, f"{path}[{index}]")
    if isinstance(value, dict):
        properties = schema.get("properties", {})
        required = schema.get("required", [])
        if any(key not in value for key in required):
            raise ValueError("invalid_arguments:" + path)
        if schema.get("additionalProperties") is False and any(key not in properties for key in value):
            raise ValueError("invalid_arguments:" + path)
        for key, item in value.items():
            if key in properties:
                _validate_value(item, properties[key], path + "." + key)


def _parse_plan(raw: str, allowed: dict[str, dict]) -> list[dict]:
    try:
        payload = json.loads(raw)
    except (TypeError, json.JSONDecodeError) as exc:
        raise ValueError("operator_invalid_json") from exc
    if not isinstance(payload, dict) or not isinstance(payload.get("steps"), list):
        raise ValueError("operator_invalid_plan")
    steps = payload["steps"]
    if not steps or len(steps) > MAX_STEPS:
        raise ValueError("operator_plan_size_invalid")
    clean = []
    for step in steps:
        if not isinstance(step, dict):
            raise ValueError("operator_step_invalid")
        name = step.get("tool")
        arguments = step.get("arguments", {})
        if not isinstance(name, str) or name not in allowed:
            raise ValueError("operator_tool_not_allowed")
        if not isinstance(arguments, dict):
            raise ValueError("operator_arguments_invalid")
        _validate_value(arguments, allowed[name].get("inputSchema", {"type": "object"}))
        clean.append({
            "tool": name,
            "arguments": arguments,
            "purpose": str(step.get("purpose", ""))[:500],
            "verification": str(step.get("verification", ""))[:500],
        })
    return clean


def _request_model(payload: dict) -> str:
    base = _env("QUOLAB_OPERATOR_MODEL_BASE_URL").rstrip("/")
    model = _env("QUOLAB_OPERATOR_MODEL_NAME")
    api_key = _env("QUOLAB_OPERATOR_MODEL_API_KEY")
    parsed = urlparse(base)
    if parsed.scheme != "https" or not parsed.netloc or parsed.username or parsed.password or parsed.query or parsed.fragment or not model or not api_key:
        raise RuntimeError("operator_model_not_configured")
    endpoint = base if base.endswith("/chat/completions") else base + "/chat/completions"
    system = (
        "You are QuOLab Nexus's small operational planner. You do not execute tools, "
        "reason about physics, write scientific solutions, or choose model providers. "
        "Return ONLY JSON: {\"steps\":[{\"tool\":\"exact allowed tool name\","
        "\"arguments\":{},\"purpose\":\"short\",\"verification\":\"short\"}]}. "
        "Use only supplied tools and their schemas. Plan the smallest safe sequence. "
        "Never invent identifiers. Do not request publishing, deletion, paid QPU work, "
        "or permission escalation. If the goal cannot be completed with the supplied "
        "tools, return {\"steps\":[]}."
    )
    body = json.dumps({
        "model": model,
        "temperature": 0,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": json.dumps(payload, ensure_ascii=False)},
        ],
    }).encode("utf-8")
    request = Request(endpoint, data=body, headers={
        "Authorization": "Bearer " + api_key,
        "Content-Type": "application/json",
        "Accept": "application/json",
    }, method="POST")
    try:
        with urlopen(request, timeout=25) as response:
            result = json.loads(response.read(256_000).decode("utf-8"))
    except HTTPError as exc:
        raise RuntimeError("operator_model_http_" + str(exc.code)) from exc
    except (URLError, TimeoutError, OSError, ValueError, UnicodeDecodeError) as exc:
        raise RuntimeError("operator_model_unavailable") from exc
    try:
        return result["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise RuntimeError("operator_model_invalid_response") from exc


@app.get("/health")
def health():
    configured = _model_configured() and bool(_env("QUOLAB_OPERATOR_API_KEY"))
    return {
        "status": "ready" if configured else "unconfigured",
        "service": "quolab-nexus-operator",
        "model_configured": _model_configured(),
        "execution_authority": "none",
        "executes_tools": False,
        "fallback": "large_model_direct_mode",
    }


@app.post("/v1/operate")
def operate(body: OperateRequest, authorization: str | None = Header(default=None)):
    if not _authorized(authorization):
        raise HTTPException(status_code=401, detail="operator_service_auth_required")
    if not _model_configured():
        raise HTTPException(status_code=503, detail="operator_model_not_configured")
    client = "mcp-host"
    if not _rate_limit(client):
        raise HTTPException(status_code=429, detail="operator_rate_limit_exceeded")
    allowed = {}
    for tool in body.available_tools:
        name = tool.get("name") if isinstance(tool, dict) else None
        if not isinstance(name, str) or name in allowed:
            raise HTTPException(status_code=400, detail="operator_tool_catalog_invalid")
        allowed[name] = tool
    safe_context = json.dumps(_redact(body.context), ensure_ascii=False)
    if len(safe_context) > MAX_CONTEXT_CHARS:
        raise HTTPException(status_code=413, detail="operator_context_too_large")
    request_payload = {
        "request_id": body.request_id or secrets.token_hex(12),
        "goal": body.goal,
        "catalog_version": body.catalog_version,
        "available_tools": body.available_tools,
        "modules": body.modules,
        "context": _redact(body.context),
        "agent": body.agent,
    }
    if len(json.dumps(request_payload, ensure_ascii=False)) > MAX_BODY_CHARS:
        raise HTTPException(status_code=413, detail="operator_request_too_large")
    try:
        raw = _request_model(request_payload)
        steps = _parse_plan(raw, allowed)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    if not steps:
        raise HTTPException(status_code=422, detail="operator_no_safe_plan")
    return {
        "status": "planned",
        "plan_id": secrets.token_hex(16),
        "request_id": request_payload["request_id"],
        "steps": steps,
        "execution": "not_started",
    }
