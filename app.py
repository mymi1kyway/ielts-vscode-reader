# -*- coding: utf-8 -*-
"""vocab-vscode 启动器。

用法：
    python app.py            # 启动应用（pywebview 窗口）
    python app.py --check    # 仅初始化数据库并跑闭环自检（无窗口）

窗口外观（frameless / 尺寸 / debug）可在 data/config.json 中调整。
"""
import json
import os
import sys

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BASE_DIR)

from backend.api import ApiBridge  # noqa: E402

CONFIG_PATH = os.path.join(BASE_DIR, "data", "config.json")
DEFAULT_CONFIG = {"frameless": True, "debug": False, "width": 1280, "height": 840}


def load_config():
    os.makedirs(os.path.dirname(CONFIG_PATH), exist_ok=True)
    if os.path.exists(CONFIG_PATH):
        try:
            with open(CONFIG_PATH, encoding="utf-8") as f:
                cfg = json.load(f)
            return dict(DEFAULT_CONFIG, **cfg)
        except Exception:
            pass
    with open(CONFIG_PATH, "w", encoding="utf-8") as f:
        json.dump(DEFAULT_CONFIG, f, indent=2)
    return dict(DEFAULT_CONFIG)


def check():
    api = ApiBridge()
    en = api.get_stats("en")
    ko = api.get_stats("ko")
    arts = api.list_articles()
    print("[check] db:", api.db_path)
    print("[check] words en/ko:", en["dict_words"], "/", ko["dict_words"])
    print("[check] articles:", len(arts))
    en_arts = [a for a in arts if a["lang"] == "en"]
    if en_arts:
        art = en_arts[0]
        res = api.annotate(art["id"], "environment", "en", 1)
        assert res.get("ok"), res
        wid = res["word"]["word_id"]
        # 验证标注后该词已进入复习队列（review_state 已建立），
        # 不再依赖「前 5 条待复习卡」——历史学习状态可能让该词不在前 5 条。
        st = api.conn.execute(
            "SELECT state FROM review_state WHERE word_id=?", (wid,)
        ).fetchone()
        assert st is not None, "annotated word not added to review queue"
        out = api.grade_card(wid, 3, "en", 5)
        assert "cards" in out
        api.unannotate(art["id"], wid)
        print("[check] annotate -> review queue -> grade -> unannotate: OK")
    ko_arts = [a for a in arts if a["lang"] == "ko"]
    if ko_arts:
        res = api.annotate(ko_arts[0]["id"], "학생이에요", "ko", 1)
        assert res.get("ok"), res
        assert res["word"]["word"] == "학생", res["word"]
        api.unannotate(ko_arts[0]["id"], res["word"]["word_id"])
        print("[check] korean lemma normalize (학생이에요 -> 학생): OK")
    print("[check] PASS")


def main():
    cfg = load_config()
    api = ApiBridge()
    try:
        import webview
    except ImportError:
        # 用户默认 python 多半没装 pywebview——给出明确指引，而不是一屏 traceback
        print("[错误] 当前 Python 没有安装 pywebview，无法启动窗口。")
        print("       请先执行：  python -m pip install pywebview")
        print("       或直接双击项目里的「启动.bat」。")
        print("       （也可以直接用浏览器打开 web/index.html 体验，功能一致，")
        print("         仅文章导入会改用文件选择框。）")
        sys.exit(2)

    index = os.path.join(BASE_DIR, "web", "index.html")
    if os.name == "nt":
        url = "file:///" + index.replace("\\", "/")
    else:
        url = "file://" + index

    window = webview.create_window(
        "Visual Studio Code",
        url=url,
        js_api=api,
        width=int(cfg.get("width", 1280)),
        height=int(cfg.get("height", 840)),
        min_size=(960, 640),
        frameless=bool(cfg.get("frameless", True)),
        easy_drag=False,      # 只允许标题栏拖动（标题栏带 .pywebview-drag-region），避免影响阅读区选词
        text_select=True,     # 允许选中文本
        resizable=True,
    )
    api.bind_window(window)
    webview.start(lambda w: None, window, debug=bool(cfg.get("debug", False)))


if __name__ == "__main__":
    if "--check" in sys.argv:
        check()
    else:
        main()
