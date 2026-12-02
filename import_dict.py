# -*- coding: utf-8 -*-
"""把 ECDICT SQLite 词典筛选后增量导入词库。

筛选策略（控制体积、覆盖阅读缺口）：
  bnc/COCA 词频排名 ≤60000，或 tag 含中高考/CET4/6/雅思/托福/GRE，或 Collins 星级 ≥1。
排除：短语（含空格）、含非 ASCII 的脏条目、长度 >30。
写入：
  1) data/app.db 增量 INSERT OR IGNORE（不动已有词条/标注/复习记录）
  2) backend/seed/dict_en.json 整体更新（新环境重建即用大词典）

用法：python import_dict.py <ecdict.db 路径>
"""
import json
import os
import sqlite3
import sys

BASE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(BASE, "data", "app.db")
SEED = os.path.join(BASE, "backend", "seed", "dict_en.json")
FREQ_LIMIT = 60000
TAG_HIT = ("zhkao", "gaokao", "cet4", "cet6", "ielts", "toefl", "gre")


def keep(word, phonetic, trans, defin, collins, tag, bnc, frq):
    w = (word or "").strip()
    if not w or len(w) > 30 or " " in w:
        return None
    if any(ord(ch) > 127 for ch in w):  # 非 ASCII 脏条目
        return None
    w = w.lower()
    tag = (tag or "").lower()
    try:
        hit = (str(bnc).isdigit() and int(bnc) <= FREQ_LIMIT) or \
              (str(frq).isdigit() and int(frq) <= FREQ_LIMIT) or \
              (str(collins).isdigit() and int(collins) >= 1) or \
              any(t in tag for t in TAG_HIT)
    except Exception:
        hit = False
    if not hit:
        return None
    trans = (trans or "").replace("\r\n", "\n").strip()
    defin = (defin or "").replace("\r\n", "\n").strip()
    if not trans and not defin:
        return None
    return {"word": w, "lang": "en", "phonetic": (phonetic or "").strip(),
            "def_cn": trans, "def_en": defin, "examples": []}


def main(src_db):
    kept = {}
    src = sqlite3.connect(src_db)
    src.row_factory = sqlite3.Row
    cols = [r[1] for r in src.execute("PRAGMA table_info(stardict)")]
    word_col = "word"
    has_frq = "frq" in cols
    frq_col = "frq" if has_frq else "coca"
    cur = src.execute(
        "SELECT word, phonetic, translation, definition, collins, tag, bnc, %s FROM stardict" % frq_col
    )
    n = 0
    for row in cur:
        n += 1
        item = keep(row["word"], row["phonetic"], row["translation"],
                    row["definition"], row["collins"], row["tag"], row["bnc"], row[frq_col])
        if item:
            kept.setdefault(item["word"], item)
    src.close()
    print("源词条 %d，筛选后 %d" % (n, len(kept)))

    # 1) 增量导入现有库
    conn = sqlite3.connect(DB)
    before = conn.execute("SELECT COUNT(*) FROM words WHERE lang='en'").fetchone()[0]
    rows = [(v["word"], v["phonetic"], v["def_cn"], v["def_en"], "[]")
            for v in kept.values()]
    conn.executemany(
        "INSERT OR IGNORE INTO words(word, lang, phonetic, def_cn, def_en, examples, source, created_at)"
        " VALUES (?, 'en', ?, ?, ?, ?, 'builtin', datetime('now'))",
        rows,
    )
    conn.commit()
    after = conn.execute("SELECT COUNT(*) FROM words WHERE lang='en'").fetchone()[0]
    print("词库 en: %d -> %d（新增 %d）" % (before, after, after - before))

    # 2) 更新种子 JSON（与 db.py _seed_if_empty 格式一致）
    data = sorted(kept.values(), key=lambda x: x["word"])
    with open(SEED, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    print("种子已更新:", SEED, "(%.1f MB)" % (os.path.getsize(SEED) / 1048576))
    conn.close()


if __name__ == "__main__":
    main(sys.argv[1])
