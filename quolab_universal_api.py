"""Versioned, provider-neutral API and minimal MCP JSON-RPC endpoint.

API credentials are supplied only through QUOLAB_API_KEYS (comma-separated).
The execution path always uses the existing fail-closed Bubblewrap sandbox.
"""
import hmac
import os
import uuid
from threading import BoundedSemaphore
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from quolab_execution_sandbox import execute_isolated, is_safe, sandbox_runtime_status

router = APIRouter()
MAX_API_CODE_BYTES = 20_000
_API_SLOTS = BoundedSemaphore(2)

PROVIDERS = [
    {"id": "qiskit-aer", "framework": "qiskit", "kind": "local-simulator", "execution": "sandbox", "status": "runtime-dependent"},
    {"id": "cirq", "framework": "cirq", "kind": "local-simulator", "execution": "sandbox", "status": "runtime-dependent"},
    {"id": "pennylane", "framework": "pennylane", "kind": "quantum-ml", "execution": "sandbox", "status": "runtime-dependent"},
    {"id": "qutip", "framework": "qutip", "kind": "quantum-dynamics", "execution": "sandbox", "status": "runtime-dependent"},
]

def _api_keys() -> list[str]:
    return [value.strip() for value in os.environ.get("QUOLAB_API_KEYS", "").split(",") if value.strip()]

def _authorized(request: Request) -> bool:
    header = request.headers.get("authorization", "")
    if not header.startswith("Bearer "):
        return False
    supplied = header[7:].strip()
    if not supplied:
        return False
    return any(hmac.compare_digest(supplied, configured) for configured in _api_keys())

def _error(status: int, code: str, message: str, request_id: str | None = None):
    return JSONResponse(
        {"error": {"code": code, "message": message}, "request_id": request_id or str(uuid.uuid4())},
        status_code=status,
    )

def _capabilities() -> dict[str, Any]:
    runtime = sandbox_runtime_status()
    return {
        "api_version": "v1",
        "protocols": ["REST", "OpenAPI", "MCP-JSON-RPC"],
        "execution": {"language": "python", "sandbox": "bubblewrap", "fail_closed": True, "ready": runtime["ready"]},
        "providers": PROVIDERS,
        "limits": {"max_code_bytes": MAX_API_CODE_BYTES, "max_concurrent_executions": 2},
    }

@router.get("/v1")
async def api_root():
    return {"name": "QuOLab Nexus Universal Quantum API", **_capabilities()}

@router.get("/v1/capabilities")
async def api_capabilities():
    return _capabilities()

@router.get("/v1/providers")
async def api_providers():
    return {"providers": PROVIDERS, "runtime": sandbox_runtime_status()}

@router.post("/v1/execute")
async def api_execute(request: Request):
    request_id = str(uuid.uuid4())
    if not _api_keys():
        return _error(503, "api_auth_not_configured", "El servidor no tiene QUOLAB_API_KEYS configurado.", request_id)
    if not _authorized(request):
        return _error(401, "unauthorized", "Se requiere un token Bearer válido.", request_id)
    try:
        body = await request.json()
    except Exception:
        return _error(400, "invalid_json", "El cuerpo debe ser JSON válido.", request_id)
    if not isinstance(body, dict) or not isinstance(body.get("code"), str):
        return _error(422, "invalid_request", "Se requiere el campo code como texto.", request_id)
    code = body["code"]
    if len(code.encode("utf-8")) > MAX_API_CODE_BYTES:
        return _error(413, "code_too_large", "El código supera el límite de 20 KB.", request_id)
    safe, reason = is_safe(code)
    if not safe:
        return _error(400, "unsafe_code", reason, request_id)
    if not _API_SLOTS.acquire(blocking=False):
        return _error(429, "capacity_exceeded", "El motor está ocupado; inténtalo de nuevo.", request_id)
    try:
        result = await run_in_threadpool(execute_isolated, code)
    finally:
        _API_SLOTS.release()
    return {"request_id": request_id, "provider": "local-sandbox", "result": result}

@router.post("/mcp")
async def mcp_endpoint(request: Request):
    """Small MCP-compatible JSON-RPC tools/list + tools/call endpoint.

    This is a stateless HTTP JSON-RPC subset, not the full Streamable HTTP
    transport (sessions, notifications and SSE are intentionally not claimed).
    """
    request_id = str(uuid.uuid4())
    if not _api_keys():
        return _error(503, "api_auth_not_configured", "El servidor no tiene QUOLAB_API_KEYS configurado.", request_id)
    if not _authorized(request):
        return _error(401, "unauthorized", "Se requiere un token Bearer válido.", request_id)
    try:
        payload = await request.json()
    except Exception:
        return _error(400, "invalid_json", "JSON-RPC inválido.", request_id)
    if not isinstance(payload, dict) or payload.get("jsonrpc") != "2.0" or "method" not in payload:
        return JSONResponse({"jsonrpc": "2.0", "id": payload.get("id") if isinstance(payload, dict) else None,
                             "error": {"code": -32600, "message": "Invalid Request"}})
    rpc_id = payload.get("id")
    method = payload.get("method")
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": rpc_id, "result": {"tools": [
            {"name": "quantum.capabilities", "description": "Lista capacidades y disponibilidad del motor.", "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False}},
            {"name": "quantum.execute", "description": "Ejecuta código Python cuántico en el sandbox aislado.", "inputSchema": {"type": "object", "properties": {"code": {"type": "string"}}, "required": ["code"], "additionalProperties": False}},
        ]}}
    if method != "tools/call":
        return JSONResponse({"jsonrpc": "2.0", "id": rpc_id,
                             "error": {"code": -32601, "message": "Method not found"}})
    params = payload.get("params") or {}
    name = params.get("name") if isinstance(params, dict) else None
    arguments = params.get("arguments") or {} if isinstance(params, dict) else {}
    if name == "quantum.capabilities":
        result = {"content": [{"type": "text", "text": __import__("json").dumps(_capabilities(), ensure_ascii=False)}], "isError": False}
        return {"jsonrpc": "2.0", "id": rpc_id, "result": result}
    if name != "quantum.execute":
        return JSONResponse({"jsonrpc": "2.0", "id": rpc_id,
                             "error": {"code": -32602, "message": "Unknown tool"}})
    code = arguments.get("code") if isinstance(arguments, dict) else None
    if not isinstance(code, str) or len(code.encode("utf-8")) > MAX_API_CODE_BYTES:
        return JSONResponse({"jsonrpc": "2.0", "id": rpc_id,
                             "error": {"code": -32602, "message": "A valid code string (max 20 KB) is required"}})
    safe, reason = is_safe(code)
    if not safe:
        return {"jsonrpc": "2.0", "id": rpc_id, "result": {"content": [{"type": "text", "text": reason}], "isError": True}}
    if not _API_SLOTS.acquire(blocking=False):
        return {"jsonrpc": "2.0", "id": rpc_id, "result": {"content": [{"type": "text", "text": "Execution capacity exceeded"}], "isError": True}}
    try:
        execution = await run_in_threadpool(execute_isolated, code)
    finally:
        _API_SLOTS.release()
    return {"jsonrpc": "2.0", "id": rpc_id,
            "result": {"content": [{"type": "text", "text": __import__("json").dumps(execution, ensure_ascii=False)}],
                       "isError": not execution.get("success", False)}}
