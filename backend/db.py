# -*- coding: utf-8 -*-
"""SQLite 数据层：建表、连接、种子导入。

数据文件位置：<项目>/data/app.db（首次运行自动创建并导入种子）。
"""
import json
import os
import sqlite3
from datetime import date, datetime

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEED_DIR = os.path.join(BASE_DIR, "backend", "seed")
DATA_DIR = os.path.join(BASE_DIR, "data")
DB_PATH = os.path.join(DATA_DIR, "app.db")

SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT
);
CREATE TABLE IF NOT EXISTS articles (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    title      TEXT NOT NULL,
    filename   TEXT UNIQUE,
    lang       TEXT NOT NULL,
    text       TEXT NOT NULL,
    source     TEXT DEFAULT 'seed',
    created_at TEXT
);
CREATE TABLE IF NOT EXISTS words (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    word       TEXT NOT NULL,          -- 词典基准形（lemma / 原形）
    lang       TEXT NOT NULL,          -- 'en' | 'ko'
    phonetic   TEXT,
    def_cn     TEXT,                   -- 中文释义
    def_en     TEXT,                   -- 英文释义（可为空）
    examples   TEXT,                   -- JSON 数组字符串
    source     TEXT DEFAULT 'manual',  -- 'builtin' | 'manual'
    created_at TEXT,
    UNIQUE (word, lang)
);
CREATE TABLE IF NOT EXISTS annotations (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    article_id INTEGER NOT NULL,
    word_id    INTEGER NOT NULL,
    surfaces   TEXT DEFAULT '[]',      -- JSON: 文中出现过的表层形式
    count      INTEGER DEFAULT 1,
    created_at TEXT,
    UNIQUE (article_id, word_id)
);
CREATE TABLE IF NOT EXISTS review_state (
    word_id      INTEGER PRIMARY KEY,
    due          TEXT,                 -- ISO date，NULL 表示新词待排
    interval     REAL DEFAULT 0,
    ease         REAL DEFAULT 2.5,
    reps         INTEGER DEFAULT 0,
    lapses       INTEGER DEFAULT 0,
    state        TEXT DEFAULT 'new',   -- new | learning | review
    last_grade   INTEGER,
    last_review  TEXT
);
CREATE TABLE IF NOT EXISTS review_log (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    word_id INTEGER,
    grade   INTEGER,
    ts      TEXT
);
CREATE TABLE IF NOT EXISTS highlights (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    article_id INTEGER NOT NULL,
    para       INTEGER NOT NULL,      -- 渲染块序号（文章只读，锚定不漂移）
    start      INTEGER NOT NULL,      -- 块内纯文本偏移
    len        INTEGER NOT NULL,
    color      TEXT DEFAULT 'yellow', -- yellow | blue | green
    note       TEXT DEFAULT '',
    created_at TEXT
);
CREATE TABLE IF NOT EXISTS comments (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    article_id INTEGER NOT NULL,
    para       INTEGER NOT NULL,      -- 段落序号（段尾 // 注释，VS Code 行注释式）
    note       TEXT DEFAULT '',
    created_at TEXT
);
CREATE TABLE IF NOT EXISTS ai_cache (
    key        TEXT PRIMARY KEY,      -- sha1(model + text + context)
    result     TEXT,
    created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_words_lang   ON words(lang, word);
CREATE INDEX IF NOT EXISTS idx_rev_due      ON review_state(due);
CREATE INDEX IF NOT EXISTS idx_ann_article  ON annotations(article_id);
CREATE INDEX IF NOT EXISTS idx_hl_article   ON highlights(article_id);
"""

DEFAULT_SETTINGS = {
    "lang": "en",                # en | ko
    "theme": "dark+",            # dark+ | light+
    "last_mode": "reading",      # reading | flashcards
    "last_article_id": None,
    "review_limit": 20,
    "hover_delay": 320,
    "frameless": True,
    "debug": False,
    "ollama_url": "http://127.0.0.1:11434",
    "ollama_model": "qwen2.5:7b",
}


def connect(db_path=DB_PATH):
    os.makedirs(os.path.dirname(db_path), exist_ok=True)
    conn = sqlite3.connect(db_path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db(db_path=DB_PATH):
    """建表 + 首次导入种子。返回连接。"""
    conn = connect(db_path)
    conn.executescript(SCHEMA)
    for k, v in DEFAULT_SETTINGS.items():
        conn.execute(
            "INSERT OR IGNORE INTO settings(key, value) VALUES (?, ?)",
            (k, json.dumps(v)),
        )
    conn.commit()
    # 种子灌入改由 get_bootstrap 显式调用（首启 12MB 数据灌入期间，前端可显示"正在准备"层）
    return conn


def seed_if_empty(conn):
    """公开入口：get_bootstrap 调用，首启灌入种子文章与词典。"""
    return _seed_if_empty(conn)


def _seed_if_empty(conn):
    n_articles = conn.execute("SELECT COUNT(*) c FROM articles").fetchone()["c"]
    if n_articles == 0:
        p = os.path.join(SEED_DIR, "articles.json")
        if os.path.exists(p):
            with open(p, encoding="utf-8") as f:
                for a in json.load(f):
                    conn.execute(
                        "INSERT INTO articles(title, filename, lang, text, source, created_at)"
                        " VALUES (?,?,?,?, 'seed', ?)",
                        (a["title"], a["filename"], a["lang"], a["text"], _now()),
                    )
            conn.commit()

    n_words = conn.execute("SELECT COUNT(*) c FROM words").fetchone()["c"]
    if n_words == 0:
        for fname, src in (("dict_en.json", "builtin"), ("dict_ko.json", "builtin")):
            p = os.path.join(SEED_DIR, fname)
            if not os.path.exists(p):
                continue
            with open(p, encoding="utf-8") as f:
                data = json.load(f)
            rows = []
            for w in data:
                rows.append((
                    w["word"], w.get("lang") or ("ko" if fname.startswith("dict_ko") else "en"),
                    w.get("phonetic") or "",
                    w.get("def_cn") or "", w.get("def_en") or "",
                    json.dumps(w.get("examples") or [], ensure_ascii=False),
                    src, _now(),
                ))
            conn.executemany(
                "INSERT OR IGNORE INTO words(word, lang, phonetic, def_cn, def_en, examples, source, created_at)"
                " VALUES (?,?,?,?,?,?,?,?)",
                rows,
            )
            conn.commit()
    return conn


def _now():
    return datetime.now().isoformat(timespec="seconds")


def today():
    return date.today().isoformat()
