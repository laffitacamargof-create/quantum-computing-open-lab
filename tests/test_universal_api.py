"""Regression tests for the public API's security helpers."""
import unittest

from starlette.requests import Request

from quolab_universal_api import _api_keys, _authorized


def make_request(authorization=None):
    headers = []
    if authorization is not None:
        headers.append((b"authorization", authorization.encode("latin-1")))
    scope = {"type": "http", "method": "GET", "path": "/", "headers": headers,
             "query_string": b"", "server": ("test", 80), "client": ("test", 1),
             "scheme": "http", "http_version": "1.1"}
    return Request(scope)


class UniversalApiAuthTests(unittest.TestCase):
    def setUp(self):
        import os
        self.previous = os.environ.get("QUOLAB_API_KEYS")

    def tearDown(self):
        import os
        if self.previous is None:
            os.environ.pop("QUOLAB_API_KEYS", None)
        else:
            os.environ["QUOLAB_API_KEYS"] = self.previous

    def test_key_list_is_trimmed(self):
        import os
        os.environ["QUOLAB_API_KEYS"] = " alpha , beta ,, "
        self.assertEqual(_api_keys(), ["alpha", "beta"])

    def test_missing_key_is_rejected(self):
        import os
        os.environ["QUOLAB_API_KEYS"] = "secret"
        self.assertFalse(_authorized(make_request()))

    def test_invalid_key_is_rejected(self):
        import os
        os.environ["QUOLAB_API_KEYS"] = "secret"
        self.assertFalse(_authorized(make_request("Bearer wrong")))

    def test_valid_bearer_is_accepted(self):
        import os
        os.environ["QUOLAB_API_KEYS"] = "secret"
        self.assertTrue(_authorized(make_request("Bearer secret")))

    def test_no_configured_keys_fails_closed(self):
        import os
        os.environ.pop("QUOLAB_API_KEYS", None)
        self.assertEqual(_api_keys(), [])
        self.assertFalse(_authorized(make_request("Bearer anything")))


if __name__ == "__main__":
    unittest.main()
