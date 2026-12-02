import unittest
from unittest.mock import patch
from quolab_runtime_auth import RuntimeAuthError, allow_execution, verify_supabase_user

class RuntimeAuthTests(unittest.TestCase):
    def test_missing_bearer_is_rejected(self):
        with self.assertRaises(RuntimeAuthError) as ctx:
            verify_supabase_user("")
        self.assertEqual(ctx.exception.status, 401)

    @patch.dict("os.environ", {}, clear=True)
    def test_missing_server_auth_configuration_fails_closed(self):
        with self.assertRaises(RuntimeAuthError) as ctx:
            verify_supabase_user("token")
        self.assertEqual(ctx.exception.code, "runtime_auth_not_configured")
        self.assertEqual(ctx.exception.status, 503)

    def test_rate_limit_is_per_user(self):
        uid = "runtime-auth-test-user"
        self.assertTrue(all(allow_execution(uid, 1000.0) for _ in range(30)))
        self.assertFalse(allow_execution(uid, 1000.0))
        self.assertTrue(allow_execution(uid + "-other", 1000.0))
        self.assertTrue(allow_execution(uid, 1061.0))

    def test_rejects_missing_user_identity(self):
        self.assertFalse(allow_execution("", 1000.0))

if __name__ == "__main__":
    unittest.main()
