"""Server-side Supabase identity verification for the remote quantum runtime.

The runtime never trusts browser-supplied user IDs. Every execution request must
carry a Supabase access token which is verified against Supabase Auth.
"""
from __future__ import annotations

import json
import os
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlparse
from urllib.request import Request, urlopen

class RuntimeAuthError(Exception):
    def __init__(self, code: str, status: int = 401):
        super().__init__(code)
        self.code = code
        self.status = status

_lock = threading.Lock()
_buckets: dict[str, tuple[float, int]] = {}
WINDOW_SECONDS = 60
MAX_REQUESTS_PER_WINDOW = 30

def verify_supabase_user(access_token: str, timeout: float = 5.0) -> dict:
    if not isinstance(access_token, str) or not access_token.strip():
        raise RuntimeAuthError("bearer_token_required", 401)
    base = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    api_key = (os.environ.get("SUPABASE_PUBLISHABLE_KEY") or
               os.environ.get("SUPABASE_ANON_KEY") or "").strip()
    parsed = urlparse(base)
    if parsed.scheme != "https" or not parsed.netloc or not api_key:
        raise RuntimeAuthError("runtime_auth_not_configured", 503)
    request = Request(
        base + "/auth/v1/user",
        headers={
            "Authorization": "Bearer " + access_token.strip(),
            "apikey": api_key,
            "Accept": "application/json",
        },
        method="GET",
    )
    try:
        with urlopen(request, timeout=timeout) as response:
            payload = json.loads(response.read(65536).decode("utf-8"))
    except HTTPError as exc:
        if exc.code in (401, 403):
            raise RuntimeAuthError("invalid_or_expired_access_token", 401) from exc
        raise RuntimeAuthError("identity_provider_unavailable", 503) from exc
    except (URLError, TimeoutError, OSError, ValueError, UnicodeDecodeError) as exc:
        raise RuntimeAuthError("identity_provider_unavailable", 503) from exc
    if not isinstance(payload, dict) or not isinstance(payload.get("id"), str):
        raise RuntimeAuthError("invalid_identity_response", 503)
    if payload.get("is_anonymous") is not False:
        raise RuntimeAuthError("signed_in_user_required", 401)

    profile_url = (
        base + "/rest/v1/nexus_user_profiles?user_id=eq."
        + quote(payload["id"], safe="") + "&select=account_status"
    )
    profile_request = Request(
        profile_url,
        headers={
            "Authorization": "Bearer " + access_token.strip(),
            "apikey": api_key,
            "Accept": "application/json",
        },
        method="GET",
    )
    try:
        with urlopen(profile_request, timeout=timeout) as response:
            profiles = json.loads(response.read(65536).decode("utf-8"))
    except HTTPError as exc:
        if exc.code in (401, 403):
            raise RuntimeAuthError("secure_user_profile_required", 403) from exc
        raise RuntimeAuthError("identity_provider_unavailable", 503) from exc
    except (URLError, TimeoutError, OSError, ValueError, UnicodeDecodeError) as exc:
        raise RuntimeAuthError("identity_provider_unavailable", 503) from exc
    if not isinstance(profiles, list) or not profiles or profiles[0].get("account_status") != "active":
        raise RuntimeAuthError("active_user_profile_required", 403)
    return payload

def allow_execution(user_id: str, now: float | None = None) -> bool:
    if not isinstance(user_id, str) or not user_id:
        return False
    current_time = time.monotonic() if now is None else now
    with _lock:
        started, count = _buckets.get(user_id, (current_time, 0))
        if current_time - started >= WINDOW_SECONDS:
            started, count = current_time, 0
        if count >= MAX_REQUESTS_PER_WINDOW:
            _buckets[user_id] = (started, count)
            return False
        _buckets[user_id] = (started, count + 1)
        if len(_buckets) > 10000:
            cutoff = current_time - WINDOW_SECONDS
            for key, (bucket_start, _) in list(_buckets.items()):
                if bucket_start < cutoff:
                    _buckets.pop(key, None)
        return True
