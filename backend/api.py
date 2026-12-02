# -*- coding: utf-8 -*-
"""pywebview JS API 桥。

前端通过 window.pywebview.api.<method>(...) 调用这里的方法；
所有 SQLite 读写都收敛在本类，返回可 JSON 序列化的 dict/list。
"""
import hashlib
import json
import os
import re
import threading
import traceback

from . import ai as aim
from . import db as dbm
from .lookup import AWL_HEADWORDS, awl_hit, candidates, candidates_deep
from .sched import grade_card as sm2_grade


def _word_dict(row):
    if not row:
        return None
    def_cn = (row["def_cn"] or "").strip()
    def_en = (row["def_en"] or "").strip()
    return {
        "word_id": row["id"],
        "word": row["word"],
        "lang": row["lang"],
        "phonetic": row["phonetic"] or "",
        "def_cn": def_cn,
        "def_en": def_en,
        "examples": json.loads(row["examples"] or "[]"),
        "source": row["source"],
        "known": bool(def_cn or def_en),
    }


def _read_text_file(path):
    """按 utf-8 -> gbk -> 替换字符 的顺序读取，兼容中文 Windows 下保存的 .md/.txt。"""
    for enc in ("utf-8", "gbk"):
        try:
            with open(path, encoding=enc) as f:
                return f.read()
        except (UnicodeDecodeError, LookupError):
            continue
    with open(path, encoding="utf-8", errors="replace") as f:
        return f.read()


class ApiBridge:
    """暴露给前端的 API。方法名即 JS 调用的函数名。"""

    def __init__(self, db_path=None):
        self.db_path = db_path or dbm.DB_PATH
        self.conn = dbm.init_db(self.db_path)
        # 注意：pywebview 注入 JS API 时会枚举所有公开属性并递归暴露其对象图。
        # 窗口对象必须保持私有（_ 前缀）——公开的 self.window 曾导致枚举器
        # 递归进整个 pywebview Window / .NET 控件对象图直至 RecursionError，
        # 拖垮 window.pywebview.api 注入与后续 .NET 调用（窗口按钮全部失灵）。
        self._window = None
        self._fs = False  # 全屏状态标记（pywebview 不便于读取，自行跟踪）
        self._log_path = os.path.join(os.path.dirname(self.db_path), "window.log")
        self._ai_jobs = {}     # 流式 AI 任务：job_id -> {text, done, error, result?}
        self._ai_job_seq = 0

    # ---------- 窗口控制 ----------
    def bind_window(self, window):
        self._window = window

    def _log_action(self, msg):
        """窗口操作留痕：按钮失灵时靠它定位（必须是纯后台行为，绝不抛错）。"""
        try:
            with open(self._log_path, "a", encoding="utf-8") as f:
                f.write("[%s] %s\n" % (dbm._now(), msg))
        except Exception:
            pass

    def _maximized(self):
        try:
            return bool(self._window and self._window.maximized)
        except Exception:
            return False

    def window_action(self, action):
        w = self._window
        if w is None:
            self._log_action("%s -> no-window" % action)
            return {"ok": False, "error": "no-window"}
        try:
            if action == "minimize":
                w.minimize()
            elif action == "toggle-maximize":
                # 真正全屏（覆盖任务栏）；无 toggle_fullscreen 的旧版降级为最大化/还原
                if hasattr(w, "toggle_fullscreen"):
                    w.toggle_fullscreen()
                    self._fs = not self._fs
                else:
                    self._fs = not self._fs
                    if self._fs:
                        w.maximize()
                    else:
                        w.restore()
            elif action == "close":
                w.destroy()
                self._log_action("close -> destroyed")
                return {"ok": True}
            self._log_action("%s -> ok (maximized=%s)" % (action, self._fs))
            return {"ok": True, "maximized": self._fs}
        except Exception as e:  # 环境不支持窗口操作：落盘留痕，返回明确错误让前端提示
            self._log_action("%s -> ERROR: %s\n%s" % (action, e, traceback.format_exc()))
            return {"ok": False, "error": str(e)}

    def log_event(self, msg):
        """前端诊断通道：把前端事件写进 data/window.log（pywebview/http 模式可用）。"""
        self._log_action("front: %s" % (msg or ""))
        return {"ok": True}

    def get_window_state(self):
        return {"maximized": self._maximized()}

    # ---------- 设置 ----------
    def get_settings(self):
        out = dict(dbm.DEFAULT_SETTINGS)
        for r in self.conn.execute("SELECT key, value FROM settings"):
            try:
                out[r["key"]] = json.loads(r["value"])
            except Exception:
                pass
        return out

    def _setting(self, key, default=None):
        r = self.conn.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
        if not r:
            return default
        try:
            return json.loads(r["value"])
        except Exception:
            return default

    def set_setting(self, key, value):
        self.conn.execute(
            "INSERT INTO settings(key, value) VALUES (?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, json.dumps(value)),
        )
        self.conn.commit()
        return {"ok": True}

    # ---------- 文章 ----------
    def list_articles(self):
        arts = []
        for r in self.conn.execute(
            "SELECT id, title, filename, lang, source FROM articles ORDER BY id"
        ):
            n = self.conn.execute(
                "SELECT COUNT(*) c FROM annotations WHERE article_id=?", (r["id"],)
            ).fetchone()["c"]
            arts.append({
                "id": r["id"], "title": r["title"], "filename": r["filename"],
                "lang": r["lang"], "source": r["source"], "annotated": n,
            })
        return arts

    def get_article(self, article_id):
        r = self.conn.execute("SELECT * FROM articles WHERE id=?", (article_id,)).fetchone()
        if not r:
            return None
        return {
            "id": r["id"], "title": r["title"], "filename": r["filename"],
            "lang": r["lang"], "text": r["text"],
        }

    def get_bootstrap(self):
        # 首启种子灌入（12MB 级，可能十几秒）：此时前端"正在准备"层已可见
        dbm.seed_if_empty(self.conn)
        lang = self._setting("lang", "en") or "en"
        return {
            "settings": self.get_settings(),
            "articles": self.list_articles(),
            "stats": self.get_stats(lang),
        }

    def import_article(self, lang=None):
        """打开系统文件对话框导入。无窗口环境（浏览器/file://）返回 no-native-dialog，
        由前端改用 <input type=file> 选择文件后走 import_text。"""
        lang = lang or self._setting("lang", "en") or "en"
        if self._window is None:
            return {"ok": False, "error": "no-native-dialog"}
        try:
            import webview
            res = self._window.create_file_dialog(
                webview.FileDialog.OPEN,
                file_types=("Markdown Text (*.md;*.txt)", "All files (*.*)"),
            )
            if not res:
                return {"ok": False, "cancelled": True}
            path = res[0]
            text = _read_text_file(path)
            filename = os.path.basename(path)
            title = os.path.splitext(filename)[0]
        except Exception as e:
            return {"ok": False, "error": str(e)}
        return self._insert_article(title, filename, lang, text)

    def import_text(self, filename, text, lang=None):
        """直接按文件名+正文导入（浏览器 file input / 粘贴导入通道）。"""
        lang = lang or self._setting("lang", "en") or "en"
        filename = (filename or "").strip() or "imported.md"
        text = text or ""
        if not text.strip():
            return {"ok": False, "error": "文件内容为空"}
        title = os.path.splitext(os.path.basename(filename))[0] or "Imported"
        return self._insert_article(title, os.path.basename(filename), lang, text)

    def import_path(self, path, lang=None):
        """按路径导入（原生文件对话框不可用时的备用通道）。"""
        lang = lang or self._setting("lang", "en") or "en"
        path = (path or "").strip().strip('"').strip("'")
        if not path or not os.path.isfile(path):
            return {"ok": False, "error": "文件不存在: %s" % (path or "(空)")}
        try:
            text = _read_text_file(path)
        except Exception as e:
            return {"ok": False, "error": "读取失败: %s" % e}
        filename = os.path.basename(path)
        title = os.path.splitext(filename)[0]
        return self._insert_article(title, filename, lang, text)

    def _insert_article(self, title, filename, lang, text):
        filename = self._uniq_filename(filename)
        cur = self.conn.execute(
            "INSERT INTO articles(title, filename, lang, text, source, created_at)"
            " VALUES (?,?,?,?, 'import', ?)",
            (title, filename, lang, text, dbm._now()),
        )
        self.conn.commit()
        return {"ok": True, "article": {
            "id": cur.lastrowid, "title": title, "filename": filename, "lang": lang,
        }}

    def _uniq_filename(self, filename):
        base, ext = os.path.splitext(filename)
        cand, i = filename, 1
        while self.conn.execute(
            "SELECT 1 FROM articles WHERE filename=?", (cand,)
        ).fetchone():
            cand = "{}-{}{}".format(base, i, ext)
            i += 1
        return cand

    # ---------- 查词 / 标注 ----------
    def _find_word(self, surface, lang):
        """按优先级尝试一级候选，再尝试二级候选（韩语过去式等）。"""
        for group in (candidates(surface, lang), candidates_deep(surface, lang)):
            for c in group:
                row = self.conn.execute(
                    "SELECT * FROM words WHERE lang=? AND word=?", (lang, c)
                ).fetchone()
                if row:
                    return row
        return None

    def lookup(self, surface, lang):
        surface = (surface or "").strip()
        if not surface:
            return {"found": False}
        row = self._find_word(surface, lang)
        if row:
            w = _word_dict(row)
            w["annotated"] = self.conn.execute(
                "SELECT COUNT(*) c FROM annotations WHERE word_id=?", (row["id"],)
            ).fetchone()["c"]
            return {"found": True, "word": w}
        return {"found": False}

    def annotate(self, article_id, surface, lang, count=1):
        surface = (surface or "").strip()
        if not article_id or not surface:
            return {"ok": False, "error": "empty"}
        row = self._find_word(surface, lang)
        if row is None:  # 词典未收录：建一条可编辑的手动词条
            self.conn.execute(
                "INSERT OR IGNORE INTO words(word, lang, source, created_at)"
                " VALUES (?,?, 'manual', ?)",
                (surface, lang, dbm._now()),
            )
            row = self.conn.execute(
                "SELECT * FROM words WHERE lang=? AND word=?", (lang, surface)
            ).fetchone()
        wid = row["id"]
        self.conn.execute("INSERT OR IGNORE INTO review_state(word_id) VALUES (?)", (wid,))
        ann = self.conn.execute(
            "SELECT * FROM annotations WHERE article_id=? AND word_id=?", (article_id, wid)
        ).fetchone()
        surfaces = json.loads(ann["surfaces"]) if ann else []
        if surface not in surfaces:
            surfaces.append(surface)
        if ann:
            self.conn.execute(
                "UPDATE annotations SET surfaces=?, count=? WHERE id=?",
                (json.dumps(surfaces, ensure_ascii=False), max(int(count), 1), ann["id"]),
            )
        else:
            self.conn.execute(
                "INSERT INTO annotations(article_id, word_id, surfaces, count, created_at)"
                " VALUES (?,?,?,?,?)",
                (article_id, wid, json.dumps(surfaces, ensure_ascii=False),
                 max(int(count), 1), dbm._now()),
            )
        self.conn.commit()
        return {"ok": True, "word": _word_dict(row), "surfaces": surfaces, "count": int(count)}

    def unannotate(self, article_id, word_id):
        self.conn.execute(
            "DELETE FROM annotations WHERE article_id=? AND word_id=?", (article_id, word_id)
        )
        left = self.conn.execute(
            "SELECT COUNT(*) c FROM annotations WHERE word_id=?", (word_id,)
        ).fetchone()["c"]
        if left == 0:
            st = self.conn.execute(
                "SELECT state FROM review_state WHERE word_id=?", (word_id,)
            ).fetchone()
            if st and st["state"] == "new":  # 尚未复习过的才移出队列
                self.conn.execute("DELETE FROM review_state WHERE word_id=?", (word_id,))
        self.conn.commit()
        return {"ok": True}

    def get_annotations(self, article_id):
        """返回文章标注列表；额外带 state（SM-2 状态，前端做已掌握淡化）
        和 awl（学术词标记，前端做淡蓝下划线）。"""
        rows = self.conn.execute(
            "SELECT a.word_id, a.surfaces, a.count, w.word, w.lang, w.phonetic,"
            " w.def_cn, w.def_en, w.examples, rs.state AS rstate"
            " FROM annotations a JOIN words w ON w.id = a.word_id"
            " LEFT JOIN review_state rs ON rs.word_id = a.word_id"
            " WHERE a.article_id=? ORDER BY a.id",
            (article_id,),
        ).fetchall()
        out = []
        for r in rows:
            out.append({
                "word_id": r["word_id"], "word": r["word"],
                "surfaces": json.loads(r["surfaces"] or "[]"),
                "count": r["count"],
                "phonetic": r["phonetic"], "def_cn": r["def_cn"], "def_en": r["def_en"],
                "examples": json.loads(r["examples"] or "[]"),
                "known": bool((r["def_cn"] or "").strip() or (r["def_en"] or "").strip()),
                "state": r["rstate"] or "new",
                "awl": awl_hit(r["word"], r["lang"]),
            })
        return out

    def get_awl_surfaces(self, article_id):
        """返回文章文本中命中的学术词 surface 集合（前端做淡蓝下划线）。"""
        art = self.get_article(article_id)
        if not art or art["lang"] != "en":
            return {"surfaces": []}
        out = set()
        for m in re.finditer(r"[A-Za-z][A-Za-z'’-]+", art["text"]):
            w = m.group(0)
            for c in candidates(w, "en"):
                if c.lower() in AWL_HEADWORDS:
                    out.add(w)
                    break
        return {"surfaces": sorted(out, key=str.lower)}

    # ---------- 划线标注（高亮/笔记） ----------
    HL_COLORS = ("yellow", "blue", "green")

    def get_highlights(self, article_id):
        rows = self.conn.execute(
            "SELECT id, para, start, len, color, note FROM highlights"
            " WHERE article_id=? ORDER BY para, start",
            (article_id,),
        ).fetchall()
        return [
            {"id": r["id"], "para": r["para"], "start": r["start"], "len": r["len"],
             "color": r["color"], "note": r["note"] or ""}
            for r in rows
        ]

    def _hl_overlaps(self, article_id, para, start, ln, exclude_id=None):
        q = ("SELECT id FROM highlights WHERE article_id=? AND para=?"
             " AND start < ? AND start + len > ?")
        args = [article_id, para, start + ln, start]
        if exclude_id:
            q += " AND id != ?"
            args.append(exclude_id)
        return self.conn.execute(q, args).fetchone()

    def add_highlight(self, article_id, para, start, ln, color="yellow", note=""):
        try:
            para, start, ln = int(para), int(start), int(ln)
        except (TypeError, ValueError):
            return {"ok": False, "error": "bad-args"}
        if ln <= 0 or start < 0 or para < 0:
            return {"ok": False, "error": "bad-args"}
        if color not in self.HL_COLORS:
            color = "yellow"
        if self._hl_overlaps(article_id, para, start, ln):
            return {"ok": False, "error": "overlap"}
        cur = self.conn.execute(
            "INSERT INTO highlights(article_id, para, start, len, color, note, created_at)"
            " VALUES (?,?,?,?,?,?,?)",
            (article_id, para, start, ln, color, (note or "").strip(), dbm._now()),
        )
        self.conn.commit()
        return {"ok": True, "id": cur.lastrowid}

    def update_highlight(self, hid, color=None, note=None):
        row = self.conn.execute("SELECT id FROM highlights WHERE id=?", (hid,)).fetchone()
        if not row:
            return {"ok": False, "error": "not-found"}
        if color is not None:
            if color not in self.HL_COLORS:
                return {"ok": False, "error": "bad-color"}
            self.conn.execute("UPDATE highlights SET color=? WHERE id=?", (color, hid))
        if note is not None:
            self.conn.execute("UPDATE highlights SET note=? WHERE id=?", (str(note).strip(), hid))
        self.conn.commit()
        return {"ok": True}

    def delete_highlight(self, hid):
        self.conn.execute("DELETE FROM highlights WHERE id=?", (hid,))
        self.conn.commit()
        return {"ok": True}

    # ---------- 段尾 // 注释（VS Code 行注释式） ----------
    def get_comments(self, article_id):
        rows = self.conn.execute(
            "SELECT id, para, note FROM comments WHERE article_id=? ORDER BY para, id",
            (article_id,),
        ).fetchall()
        return [{"id": r["id"], "para": r["para"], "note": r["note"] or ""} for r in rows]

    def add_comment(self, article_id, para, note=""):
        try:
            para = int(para)
        except (TypeError, ValueError):
            return {"ok": False, "error": "bad-args"}
        if para < 0:
            return {"ok": False, "error": "bad-args"}
        cur = self.conn.execute(
            "INSERT INTO comments(article_id, para, note, created_at) VALUES (?,?,?,?)",
            (article_id, para, (note or "").strip(), dbm._now()),
        )
        self.conn.commit()
        return {"ok": True, "id": cur.lastrowid}

    def update_comment(self, cid, note):
        row = self.conn.execute("SELECT id FROM comments WHERE id=?", (cid,)).fetchone()
        if not row:
            return {"ok": False, "error": "not-found"}
        self.conn.execute("UPDATE comments SET note=? WHERE id=?", ((note or "").strip(), cid))
        self.conn.commit()
        return {"ok": True}

    def delete_comment(self, cid):
        self.conn.execute("DELETE FROM comments WHERE id=?", (cid,))
        self.conn.commit()
        return {"ok": True}

    # ---------- AI（Ollama 本地模型） ----------
    # 注意：复用类上方既有的 _setting(key, default)，不要再定义同名方法

    def _block_text(self, article_id, para):
        """取文章第 para 个渲染块的纯文本（与前端 renderArticle 的分块一致）。"""
        art = self.get_article(article_id)
        if not art:
            return ""
        blocks = [b.strip() for b in re.split(r"\n{2,}", art["text"]) if b.strip()]
        m = re.match(r"^#{1,4}\s+(.*)$", blocks[para]) if 0 <= para < len(blocks) else None
        if m:
            return m.group(1)
        return blocks[para] if 0 <= para < len(blocks) else ""

    def ai_status(self):
        url = self._setting("ollama_url") or aim.DEFAULT_URL
        return aim.status(url)

    def ai_explain(self, text, para=None, article_id=None):
        """兼容保留：同步一次性解释（流式入口 ai_explain_start/poll 的非流式版本）。"""
        prep = self._ai_prepare(text, para, article_id)
        if prep.get("error"):
            return {"ok": False, "text": "", "error": prep["error"]}
        if prep.get("cached_text") is not None:
            return {"ok": True, "text": prep["cached_text"], "cached": True, "error": None}
        system, user = aim.build_prompt(text, context=prep["context"], lang=prep["lang"])
        res = aim.chat(prep["url"], prep["model"], user, system)
        if res["ok"]:
            self._ai_cache_put(prep["key"], res["text"])
        return res

    def _ai_prepare(self, text, para, article_id):
        """公共准备：校验、参数、语境、缓存键。返回 {ok 出错项 / url,model,lang,context,key}"""
        text = (text or "").strip()
        if not text or len(text) > 600:
            return {"error": "选中文本为空或过长"}
        url = self._setting("ollama_url") or aim.DEFAULT_URL
        model = self._setting("ollama_model") or "qwen2.5:3b"
        lang = "en"
        context = ""
        if article_id:
            art = self.get_article(article_id)
            if art:
                lang = art["lang"]
        if para is not None and article_id:
            try:
                context = self._block_text(int(article_id), int(para))
            except (TypeError, ValueError):
                context = ""
        key = hashlib.sha1(("%s|%s|%s|%s" % (model, text, context, lang)).encode("utf-8")).hexdigest()
        return {"url": url, "model": model, "lang": lang, "context": context, "key": key}

    def _ai_cache_put(self, key, result):
        try:
            self.conn.execute(
                "INSERT OR REPLACE INTO ai_cache(key, result, created_at) VALUES (?,?,?)",
                (key, result, dbm._now()),
            )
            self.conn.commit()
        except Exception:
            pass

    def _ai_cache_get(self, key):
        row = self.conn.execute("SELECT result FROM ai_cache WHERE key=?", (key,)).fetchone()
        return row["result"] if row else None

    def ai_explain_start(self, text, para=None, article_id=None):
        """流式解释入口：后台线程生成，前端 ai_explain_poll 轮询增量。
        AI 线程只做网络 IO 不碰 SQLite；缓存写入在 poll（主线程）完成。"""
        prep = self._ai_prepare(text, para, article_id)
        if prep.get("error"):
            return {"job_id": None, "done": True, "error": prep["error"], "text": ""}
        cached = self._ai_cache_get(prep["key"])
        if cached is not None:
            return {"job_id": None, "done": True, "text": cached, "cached": True, "error": None}
        # 清理已完成旧 job，只保留最近 6 个
        done_ids = [j for j, job in self._ai_jobs.items() if job.get("done")]
        for j in sorted(done_ids)[:-6]:
            self._ai_jobs.pop(j, None)
        self._ai_job_seq = getattr(self, "_ai_job_seq", 0) + 1
        job_id = "ai%d" % self._ai_job_seq
        self._ai_jobs[job_id] = {"text": "", "done": False, "error": None}
        t = threading.Thread(
            target=self._ai_worker,
            args=(job_id, prep["url"], prep["model"], prep["key"], text, prep["context"], prep["lang"]),
            daemon=True,
        )
        t.start()
        return {"job_id": job_id, "done": False, "text": "", "error": None}

    def _ai_worker(self, job_id, url, model, key, text, context, lang):
        job = self._ai_jobs[job_id]
        system, user = aim.build_prompt(text, context, lang)

        def on_delta(delta):
            job["text"] += delta

        res = aim.chat_stream(url, model, user, system, on_delta)
        job["done"] = True
        if res["ok"]:
            job["result"] = res["text"]
            job["key"] = key
        else:
            job["error"] = res["error"]

    def ai_explain_poll(self, job_id):
        """轮询流式进度：{done, text(累积), error}。done 且有结果时写缓存。"""
        job = self._ai_jobs.get(job_id)
        if not job:
            return {"done": True, "text": "", "error": "任务丢失（页面刷新？）"}
        if job["done"] and job.get("result") is not None and not job.get("cached_written"):
            job["cached_written"] = True
            self._ai_cache_put(job.get("key") or "", job["result"])
        return {"done": job["done"], "text": job["text"], "error": job["error"]}

    def save_definition(self, word_id, phonetic, def_cn, def_en, examples):
        self.conn.execute(
            "UPDATE words SET phonetic=?, def_cn=?, def_en=?, examples=?, source='manual'"
            " WHERE id=?",
            (phonetic or "", def_cn or "", def_en or "",
             json.dumps(examples or [], ensure_ascii=False), word_id),
        )
        self.conn.commit()
        row = self.conn.execute("SELECT * FROM words WHERE id=?", (word_id,)).fetchone()
        return {"ok": True, "word": _word_dict(row)}

    # ---------- 闪卡调度 ----------
    def _due_rows(self, lang, limit):
        t = dbm.today()
        return self.conn.execute(
            "SELECT w.*, rs.due AS due, rs.reps AS reps, rs.interval AS interval,"
            " rs.ease AS ease, rs.state AS rstate, rs.lapses AS lapses, rs.last_grade AS last_grade"
            " FROM review_state rs JOIN words w ON w.id = rs.word_id"
            " WHERE w.lang=? AND (rs.due IS NULL OR rs.due <= ?)"
            " ORDER BY (rs.due IS NULL) DESC, rs.due, w.id LIMIT ?",
            (lang, t, int(limit)),
        ).fetchall()

    def _due_count(self, lang):
        t = dbm.today()
        return self.conn.execute(
            "SELECT COUNT(*) c FROM review_state rs JOIN words w ON w.id=rs.word_id"
            " WHERE w.lang=? AND (rs.due IS NULL OR rs.due <= ?)", (lang, t)
        ).fetchone()["c"]

    def _card(self, row):
        w = _word_dict(row)
        w.update({
            "due": row["due"], "reps": row["reps"], "interval": row["interval"],
            "ease": row["ease"], "state": row["rstate"],
            "lapses": row["lapses"], "last_grade": row["last_grade"],
        })
        return w

    def get_due_cards(self, lang, limit=20):
        limit = max(1, min(int(limit or 20), 200))
        rows = self._due_rows(lang, limit)
        return {"cards": [self._card(r) for r in rows],
                "remaining": max(0, self._due_count(lang) - len(rows))}

    def grade_card(self, word_id, grade, lang, limit=20):
        grade = int(grade)
        st = self.conn.execute(
            "SELECT * FROM review_state WHERE word_id=?", (word_id,)
        ).fetchone()
        if st:
            new = sm2_grade(dict(st), grade)
            self.conn.execute(
                "UPDATE review_state SET due=?, interval=?, ease=?, reps=?, lapses=?,"
                " state=?, last_grade=?, last_review=? WHERE word_id=?",
                (new["due"], new["interval"], new["ease"], new["reps"], new["lapses"],
                 new["state"], new["last_grade"], new["last_review"], word_id),
            )
            self.conn.execute(
                "INSERT INTO review_log(word_id, grade, ts) VALUES (?,?,?)",
                (word_id, grade, dbm._now()),
            )
            self.conn.commit()
        return self.get_due_cards(lang, limit)

    def get_stats(self, lang):
        by_state = {}
        for r in self.conn.execute(
            "SELECT rs.state AS s, COUNT(*) c FROM review_state rs"
            " JOIN words w ON w.id=rs.word_id WHERE w.lang=? GROUP BY rs.state", (lang,)
        ):
            by_state[r["s"]] = r["c"]
        return {
            "due_today": self._due_count(lang),
            "new": by_state.get("new", 0),
            "learning": by_state.get("learning", 0),
            "review": by_state.get("review", 0),
            "annotated": self.conn.execute(
                "SELECT COUNT(*) c FROM annotations a JOIN words w ON w.id=a.word_id"
                " WHERE w.lang=?", (lang,)).fetchone()["c"],
            "dict_words": self.conn.execute(
                "SELECT COUNT(*) c FROM words WHERE lang=?", (lang,)).fetchone()["c"],
        }
