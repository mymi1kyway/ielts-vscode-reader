# -*- coding: utf-8 -*-
"""后端单元测试：种子导入 / 查词归一化 / 标注闭环 / SM-2 调度。"""
import os
import sys
import tempfile
import unittest
from datetime import date

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from backend import db as dbm  # noqa: E402
from backend.api import ApiBridge  # noqa: E402
from backend.lookup import en_candidates, ko_candidates  # noqa: E402
from backend.sched import grade_card  # noqa: E402


class TestCandidates(unittest.TestCase):
    def test_en(self):
        self.assertIn("run", en_candidates("running"))
        self.assertIn("beauty", en_candidates("beautifully"))
        self.assertIn("student", en_candidates("students"))
        self.assertIn("study", en_candidates("studies"))
        self.assertIn("happy", en_candidates("happier"))
        self.assertIn("stop", en_candidates("stopped"))
        self.assertIn("write", en_candidates("writing"))

    def test_ko(self):
        self.assertIn("학생", ko_candidates("학생이에요"))
        self.assertIn("가다", ko_candidates("가요"))
        self.assertIn("공부하다", ko_candidates("공부해요"))
        self.assertIn("서울", ko_candidates("서울에서"))


class TestSched(unittest.TestCase):
    def test_first_known(self):
        st = {"interval": 0, "ease": 2.5, "reps": 0, "lapses": 0, "state": "new"}
        out = grade_card(st, 3)
        self.assertEqual(out["interval"], 1.0)
        self.assertEqual(out["reps"], 1)
        self.assertEqual(out["state"], "review")

    def test_second_known(self):
        st = {"interval": 1.0, "ease": 2.5, "reps": 1, "lapses": 0, "state": "learning"}
        out = grade_card(st, 3)
        self.assertEqual(out["interval"], 6.0)

    def test_fuzzy_grows(self):
        st = {"interval": 6.0, "ease": 2.5, "reps": 2, "lapses": 0, "state": "review"}
        out = grade_card(st, 2)
        self.assertAlmostEqual(out["interval"], 7.2)

    def test_interval_capped_to_avoid_date_overflow(self):
        st = {"interval": 2635990.0, "ease": 2.8, "reps": 15, "lapses": 0, "state": "review"}
        out = grade_card(st, 3)
        self.assertLessEqual(out["interval"], 3650)
        date.fromisoformat(out["due"])  # 不能抛 OverflowError

    def test_forget_resets_and_penalizes(self):
        st = {"interval": 20.0, "ease": 2.5, "reps": 4, "lapses": 1, "state": "review"}
        out = grade_card(st, 1)
        self.assertEqual(out["interval"], 0.0)
        self.assertEqual(out["reps"], 0)
        self.assertEqual(out["lapses"], 2)
        self.assertAlmostEqual(out["ease"], 2.3)


class TestApi(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp(prefix="vocab-test-")
        cls.db = os.path.join(cls.tmp, "test.db")
        cls.api = ApiBridge(cls.db)
        # A-P0-04：种子灌入改由 get_bootstrap 显式触发，单测需自行灌入
        from backend import db as _dbm
        _dbm.seed_if_empty(cls.api.conn)

    def test_seed_loaded(self):
        en = self.api.get_stats("en")
        ko = self.api.get_stats("ko")
        self.assertGreater(en["dict_words"], 500)
        self.assertGreater(ko["dict_words"], 300)
        self.assertEqual(len(self.api.list_articles()), 6)

    def test_annotate_loop(self):
        arts = [a for a in self.api.list_articles() if a["lang"] == "en"]
        art = arts[0]
        res = self.api.annotate(art["id"], "environment", "en", 2)
        self.assertTrue(res["ok"])
        wid = res["word"]["word_id"]
        anns = self.api.get_annotations(art["id"])
        self.assertTrue(any(a["word_id"] == wid for a in anns))
        cards = self.api.get_due_cards("en", 10)["cards"]
        self.assertTrue(any(c["word_id"] == wid for c in cards))
        out = self.api.grade_card(wid, 2, "en", 10)
        self.assertIn("cards", out)
        self.api.unannotate(art["id"], wid)
        self.assertFalse(any(a["word_id"] == wid for a in self.api.get_annotations(art["id"])))

    def test_unknown_word_creates_placeholder(self):
        arts = [a for a in self.api.list_articles() if a["lang"] == "en"]
        res = self.api.annotate(arts[0]["id"], "zzzqqqxxx", "en", 1)
        self.assertTrue(res["ok"])
        self.assertFalse(res["word"]["known"])
        saved = self.api.save_definition(
            res["word"]["word_id"], "/x/", "测试词", "test word", ["an example"]
        )
        self.assertTrue(saved["word"]["known"])
        self.api.unannotate(arts[0]["id"], res["word"]["word_id"])

    def test_ko_lemma(self):
        arts = [a for a in self.api.list_articles() if a["lang"] == "ko"]
        res = self.api.annotate(arts[0]["id"], "학생이에요", "ko", 1)
        self.assertEqual(res["word"]["word"], "학생")
        self.api.unannotate(arts[0]["id"], res["word"]["word_id"])

    def test_settings_roundtrip(self):
        self.api.set_setting("review_limit", 7)
        self.assertEqual(self.api.get_settings()["review_limit"], 7)
        self.api.set_setting("review_limit", 20)

    def test_import_article_dialog_filter_is_valid(self):
        """回归：pywebview 的 file_types 描述段只允许 [\\w ]，带 '/' 会抛 ValueError 导致导入失败。"""
        try:
            from webview.util import parse_file_type
        except ImportError:
            self.skipTest("pywebview 未安装（用 venv python 跑可覆盖此项）")

        class FakeWindow:
            def create_file_dialog(self, dialog_type, file_types=()):
                for f in file_types:
                    parse_file_type(f)  # 非法格式在这里就会炸
                return None  # 模拟用户取消

        api = ApiBridge(self.db)
        api.bind_window(FakeWindow())
        res = api.import_article("en")
        self.assertEqual(res, {"ok": False, "cancelled": True})

    def test_import_article_no_window_signals_frontend(self):
        """无窗口环境必须返回 no-native-dialog（让前端走 file input），
        而不是悄悄塞一篇演示文章——那正是用户看到的『自动跳出 imported-note』。"""
        api = ApiBridge(self.db)
        res = api.import_article("ko")
        self.assertEqual(res, {"ok": False, "error": "no-native-dialog"})

    def test_import_text_inserts_real_content(self):
        api = ApiBridge(self.db)
        res = api.import_text("my-note.md", "# My Note\n\nHello vocabulary.\n", "en")
        self.assertTrue(res["ok"])
        art = api.get_article(res["article"]["id"])
        self.assertEqual(art["filename"], "my-note.md")
        self.assertIn("Hello vocabulary", art["text"])
        api.conn.execute("DELETE FROM articles WHERE id=?", (res["article"]["id"],))
        api.conn.commit()

    def test_import_text_rejects_empty(self):
        api = ApiBridge(self.db)
        res = api.import_text("empty.md", "   \n  ", "en")
        self.assertFalse(res["ok"])

    # ---------- 窗口控制回归 ----------

    def test_window_action_calls_and_reports(self):
        class FakeWin:
            def __init__(self):
                self.calls = []
                self.maximized = False
            def minimize(self): self.calls.append("minimize")
            def toggle_fullscreen(self): self.calls.append("toggle_fullscreen")
            def destroy(self): self.calls.append("destroy")

        api = ApiBridge(self.db)
        win = FakeWin()
        api.bind_window(win)
        self.assertEqual(api.window_action("minimize"), {"ok": True, "maximized": False})
        res = api.window_action("toggle-maximize")
        self.assertTrue(res["ok"])
        self.assertTrue(res["maximized"])
        self.assertEqual(api.window_action("close"), {"ok": True})
        self.assertEqual(win.calls, ["minimize", "toggle_fullscreen", "destroy"])
        # 无窗口环境必须明确报错，而不是悄悄返回成功
        bare = ApiBridge(self.db)
        self.assertEqual(bare.window_action("minimize"), {"ok": False, "error": "no-window"})

    def test_pywebview_api_surface_is_clean(self):
        """回归：pywebview 注入 JS API 时会枚举 js_api 的公开属性并递归暴露其对象图。
        ApiBridge 的 window 属性一旦公开，枚举器会递归进整个 pywebview Window /
        .NET 控件对象图直至 RecursionError，拖垮 window.pywebview.api 注入
        （症状：标题栏窗口按钮全部无响应）。窗口对象必须保持 _ 前缀私有。"""
        import inspect

        def enumerate_like_pywebview(obj, functions=None, seen=None):
            """复刻 pywebview util.inject_pywebview.get_functions 的枚举算法。"""
            if functions is None:
                functions = set()
            if seen is None:
                seen = set()
            if id(obj) in seen:
                return functions
            seen.add(id(obj))
            for name in dir(obj):
                if name.startswith("_"):
                    continue
                attr = getattr(obj, name)
                if inspect.ismethod(attr) or inspect.isfunction(attr):
                    functions.add(name)
                elif inspect.isclass(attr) or (
                    isinstance(attr, object) and not callable(attr) and hasattr(attr, "__module__")
                ):
                    enumerate_like_pywebview(attr, functions, seen)
            return functions

        api = ApiBridge(self.db)
        api.bind_window(object())  # 占位窗口：若被枚举，其属性会混进暴露面
        funcs = enumerate_like_pywebview(api)
        self.assertIn("window_action", funcs)   # 前端窗口按钮依赖的入口必须在列
        self.assertIn("get_bootstrap", funcs)
        self.assertNotIn("window", funcs)       # pywebview Window 对象绝不能被暴露
        self.assertNotIn("minimize", funcs)     # Window 的方法不能被整体灌进 api


if __name__ == "__main__":
    unittest.main(verbosity=2)
