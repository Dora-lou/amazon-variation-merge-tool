# -*- coding: utf-8 -*-
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import read_only_collectors as collectors


class FeishuConnectionStatusTests(unittest.TestCase):
    def test_authenticated_user_and_target_wiki_are_ready(self):
        with patch.object(collectors, "_run_lark", side_effect=[
            {"ok": True, "identity": "user", "data": {"verified": True}},
            {"data": {"items": [{"name": "至拓-运营"}, {"name": "其他知识库"}]}},
        ]) as run:
            result = collectors.collect_feishu_connection_status("lark-cli")

        self.assertEqual(result["status"], "ok")
        self.assertTrue(result["authenticated"])
        self.assertTrue(result["knowledge_base_found"])
        self.assertEqual(result["space_count"], 2)
        self.assertEqual(run.call_count, 2)
        self.assertEqual(run.call_args_list[0].args[1][:2], ["auth", "status"])
        self.assertEqual(run.call_args_list[1].args[1][:2], ["wiki", "+space-list"])

    def test_authenticated_user_without_target_wiki_is_partial(self):
        with patch.object(collectors, "_run_lark", side_effect=[
            {"ok": True, "identity": "user", "data": {"verified": True}},
            {"data": {"items": [{"name": "其他知识库"}]}},
        ]):
            result = collectors.collect_feishu_connection_status("lark-cli")

        self.assertEqual(result["status"], "partial")
        self.assertTrue(result["authenticated"])
        self.assertFalse(result["knowledge_base_found"])
        self.assertIn("至拓-运营", result["error"])

    def test_auth_failure_stops_before_wiki_read(self):
        with patch.object(collectors, "_run_lark", return_value={"ok": False}) as run:
            result = collectors.collect_feishu_connection_status("lark-cli")

        self.assertEqual(result["status"], "error")
        self.assertFalse(result["authenticated"])
        self.assertEqual(run.call_count, 1)
        self.assertIn("授权状态", result["error"])

    def test_wiki_lookup_failure_keeps_authenticated_user_as_partial(self):
        with patch.object(collectors, "_run_lark", side_effect=[
            {"ok": True, "identity": "user", "data": {"verified": True}},
            collectors.CollectionError("知识库读取权限不足"),
        ]):
            result = collectors.collect_feishu_connection_status("lark-cli")

        self.assertEqual(result["status"], "partial")
        self.assertTrue(result["authenticated"])
        self.assertFalse(result["knowledge_base_found"])
        self.assertIn("权限不足", result["error"])

    def test_duplicate_target_wikis_are_not_treated_as_unique(self):
        with patch.object(collectors, "_run_lark", side_effect=[
            {"ok": True, "identity": "user", "data": {"verified": True}},
            {"data": {"items": [{"name": "至拓-运营"}, {"name": "至拓-运营"}]}},
        ]):
            result = collectors.collect_feishu_connection_status("lark-cli")

        self.assertEqual(result["status"], "partial")
        self.assertTrue(result["authenticated"])
        self.assertFalse(result["knowledge_base_found"])
        self.assertIn("无法唯一定位", result["error"])

    def test_missing_cli_is_reported_without_subprocess(self):
        with patch.object(collectors, "_run_lark") as run:
            result = collectors.collect_feishu_connection_status(None)

        self.assertEqual(result["status"], "error")
        self.assertFalse(result["cli_found"])
        self.assertIn("lark-cli", result["error"])
        run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
