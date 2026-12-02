import json
import os
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient

from operator_service.app import app, _parse_plan, _validate_value

client = TestClient(app)

class OperatorServiceTests(unittest.TestCase):
    @patch.dict(os.environ, {}, clear=True)
    def test_health_reports_unconfigured_without_model(self):
        response = client.get("/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "unconfigured")
        self.assertFalse(response.json()["executes_tools"])

    @patch.dict(os.environ, {"QUOLAB_OPERATOR_API_KEY": "host-key"}, clear=True)
    def test_requires_service_auth(self):
        response = client.post("/v1/operate", json={"goal":"list apps","available_tools":[{"name":"quolab.test","inputSchema":{"type":"object"}}]})
        self.assertEqual(response.status_code, 401)

    def test_plan_rejects_unknown_tool(self):
        with self.assertRaisesRegex(ValueError, "operator_tool_not_allowed"):
            _parse_plan(json.dumps({"steps":[{"tool":"quolab.delete_everything","arguments":{}}]}), {})

    def test_plan_validates_tool_arguments(self):
        allowed = {"quolab.workspace.create":{"inputSchema":{"type":"object","properties":{"name":{"type":"string","minLength":1,"maxLength":10}},"required":["name"],"additionalProperties":False}}}
        self.assertEqual(len(_parse_plan(json.dumps({"steps":[{"tool":"quolab.workspace.create","arguments":{"name":"demo"}}]}), allowed)), 1)
        with self.assertRaisesRegex(ValueError, "invalid_arguments"):
            _parse_plan(json.dumps({"steps":[{"tool":"quolab.workspace.create","arguments":{"name":"demo","owner_id":"forged"}}]}), allowed)

    def test_rejects_missing_required_argument(self):
        with self.assertRaisesRegex(ValueError, "invalid_arguments"):
            _validate_value({}, {"type":"object","properties":{"name":{"type":"string"}},"required":["name"]})

if __name__ == "__main__":
    unittest.main()
