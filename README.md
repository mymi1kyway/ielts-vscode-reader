# IELTS VS Code Reader（伪装成 VS Code 的雅思阅读器）

> 全屏像在写代码，其实在精读雅思语篇。

在仿 VS Code 的编辑器里读 IELTS 文章：选中生词，右侧弹出结合上下文的 AI 解释（仅 Ollama 本地模型）；底部 PROBLEMS 面板自动收词；配 Jupyter 风格闪卡页，1 记住 / 2 模糊 / 3 忘记 / 4 释义，按间隔重复复习。

适用：雅思备考、英文文献精读、想低调学习的人。
关键词：雅思阅读 / IELTS reading / VSCode 学英语 / 语篇阅读 / Ollama / 闪卡 / spaced repetition

## Quick start

### Full mode

```bash
pip install pywebview
python app.py
```

On first launch the seed dictionary (~12 MB) is imported; progress is shown in the UI. Personal data is written to `data/app.db`, which is excluded from this repository.

### Demo mode

Open `web/index.html` in a browser. All data lives in `localStorage` and is never written to disk; use the **DEMO** chip in the status bar to reset it.

### AI explanations (optional)

Run [Ollama](https://ollama.com) locally and configure a model in settings. Without it, lookup falls back to the bundled dictionary.

## Architecture

```
backend/
  api.py       # Single bridge for all APIs and all SQLite reads/writes
  db.py        # Schema and seed import
  sched.py     # SM-2 scheduling (10-year interval cap)
  lookup.py    # Lookup normalization
  ai.py        # Streaming Ollama client
  seed/        # Dictionary and article seeds
web/
  index.html   # Single-page shell
  js/          # api.js (pywebview / http / mock), reading.js, flashcards.js,
               # main.js, mock-data.js
  css/         # VS Code-like themes
```

**Invariants**

- The frontend never accesses SQLite directly; every database operation goes through `backend/api.py`.
- `backend/sched.py` and `web/js/mock-data.js` each contain an SM-2 implementation — changes must be applied to both. The same applies to lookup normalization in `backend/lookup.py` and `web/js/mock-data.js`.

## Tests

```bash
python -m unittest tests.test_backend   # backend unit tests
python app.py --check                   # startup self-check
python tests/smoke_test.py              # Playwright end-to-end smoke tests (msedge channel)
```

## 中文简介

一个本地优先的英语阅读与词汇闪卡桌面应用，界面伪装成 VS Code / Jupyter，包含文章阅读、划词释义、生词标注、右侧批注、SM-2 复习队列与老板键。支持三种运行模式：原生窗口（pywebview）、本地 HTTP、以及双击 `web/index.html` 的演示模式（数据存于 localStorage，不落盘）。

首次启动会自动导入词库种子；个人数据保存在 `data/app.db`，不入库。AI 释义为可选项，依赖本地 Ollama，未配置时自动回退本地词库。

## License

Personal project; no open-source license specified.
