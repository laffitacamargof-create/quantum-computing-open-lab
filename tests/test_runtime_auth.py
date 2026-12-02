import unittest
from unittest.mock import patch
from app import _bearer_token, _user_is_valid, _profile_is_active


class RuntimeIdentityTests(unittest.TestCase):
    def test_bearer_token_is_required_and_trimmed(self):
        class Headers(dict):
            pass
        class Request:
            headers = Headers({"authorization": "Bearer  abc "})
        self.assertEqual(_bearer_token(Request()), "abc")
        Request.headers = Headers({})
        self.assertEqual(_bearer_token(Request()), "")

    def test_anonymous_and_missing_identity_are_rejected(self):
        self.assertFalse(_user_is_valid({"id": "user-1", "is_anonymous": True}))
        self.assertFalse(_user_is_valid({"is_anonymous": False}))
        self.assertTrue(_user_is_valid({"id": "user-1", "is_anonymous": False}))

    def test_only_single_active_profile_is_accepted(self):
        self.assertTrue(_profile_is_active([{"account_status": "active"}]))
        self.assertFalse(_profile_is_active([{"account_status": "suspended"}]))
        self.assertFalse(_profile_is_active([]))
        self.assertFalse(_profile_is_active([{"account_status": "active"}, {"account_status": "active"}]))


if __name__ == "__main__":
    unittest.main()
