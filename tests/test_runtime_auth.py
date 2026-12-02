import json
import unittest
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from unittest.mock import patch
from quolab_runtime_auth import RuntimeAuthError, allow_execution, verify_supabase_user

class FakeResponse:
    def __init__(self, payload):
        self.payload = json.dumps(payload).encode()
    def __enter__(self): return self
    def __exit__(self, *_args): return False
    def read(self, _limit): return self.payload

class RuntimeAuthTests(unittest.TestCase):
    @patch.dict("os.environ", {}, clear=True)
    def test_missing_server_auth_configuration_fails_closed(self):
        with self.assertRaises(RuntimeAuthError) as ctx:
            verify_supabase_user("token")
        self.assertEqual(ctx.exception.code, "runtime_auth_not_configured")
        self.assertEqual(ctx.exception.status, 503)

    def test_missing_bearer_is_rejected(self):
        with self.assertRaises(RuntimeAuthError) as ctx:
            verify_supabase_user("")
        self.assertEqual(ctx.exception.status, 401)

    @patch.dict("os.environ", {"SUPABASE_URL":"https://example.supabase.co","SUPABASE_ANON_KEY":"public-key"})
    @patch("quolab_runtime_auth.urlopen")
    def test_signed_in_user_is_verified_server_side(self, open_url):
        open_url.side_effect = [FakeResponse({"id":"user-123","is_anonymous":False}), FakeResponse([{"account_status":"active"}])]
        user = verify_supabase_user("valid-access-token")
        self.assertEqual(user["id"], "user-123")
        request = open_url.call_args_list[0].args[0]
        self.assertEqual(request.full_url, "https://example.supabase.co/auth/v1/user")
        self.assertEqual(request.get_header("Authorization"), "Bearer valid-access-token")
        self.assertEqual(open_url.call_count, 2)
        profile_request = open_url.call_args_list[1].args[0]
        self.assertIn("/rest/v1/nexus_user_profiles?user_id=eq.user-123", profile_request.full_url)

    @patch.dict("os.environ", {"SUPABASE_URL":"https://example.supabase.co","SUPABASE_ANON_KEY":"public-key"})
    @patch("quolab_runtime_auth.urlopen")
    def test_anonymous_user_is_rejected(self, open_url):
        open_url.return_value = FakeResponse({"id":"anon-123","is_anonymous":True})
        with self.assertRaises(RuntimeAuthError) as ctx:
            verify_supabase_user("anonymous-token")
        self.assertEqual(ctx.exception.code, "signed_in_user_required")

    @patch.dict("os.environ", {"SUPABASE_URL":"https://example.supabase.co","SUPABASE_ANON_KEY":"public-key"})
    @patch("quolab_runtime_auth.urlopen")
    def test_inactive_profile_is_rejected(self, open_url):
        open_url.side_effect = [FakeResponse({"id":"user-456","is_anonymous":False}), FakeResponse([{"account_status":"suspended"}])]
        with self.assertRaises(RuntimeAuthError) as ctx:
            verify_supabase_user("valid-access-token")
        self.assertEqual(ctx.exception.code, "active_user_profile_required")
        self.assertEqual(ctx.exception.status, 403)

    @patch.dict("os.environ", {"SUPABASE_URL":"https://example.supabase.co","SUPABASE_ANON_KEY":"public-key"})
    @patch("quolab_runtime_auth.urlopen")
    def test_missing_profile_is_rejected(self, open_url):
        open_url.side_effect = [FakeResponse({"id":"user-789","is_anonymous":False}), FakeResponse([])]
        with self.assertRaises(RuntimeAuthError) as ctx:
            verify_supabase_user("valid-access-token")
        self.assertEqual(ctx.exception.code, "active_user_profile_required")

    def test_rate_limit_is_per_user_and_windowed(self):
        uid = "runtime-auth-test-user"
        self.assertTrue(all(allow_execution(uid, 1000.0) for _ in range(30)))
        self.assertFalse(allow_execution(uid, 1000.0))
        self.assertTrue(allow_execution(uid + "-other", 1000.0))
        self.assertTrue(allow_execution(uid, 1061.0))

    def test_rejects_missing_user_identity(self):
        self.assertFalse(allow_execution("", 1000.0))

if __name__ == "__main__":
    unittest.main()
