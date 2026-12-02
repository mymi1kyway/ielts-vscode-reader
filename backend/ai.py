# -*- coding: utf-8 -*-
"""ai.py — Ollama 本地模型客户端（划词 AI 解释）。

设计：
- urllib 直连 Ollama HTTP API（/api/tags 探测、/api/chat 对话），不引入第三方依赖
- 非流式（7B 级本地模型解释一句话通常 3-15s），后续可加流式
- 结果缓存由 api.py 写入 SQLite ai_cache，本模块不碰库
"""
import json
import urllib.error
import urllib.request

TIMEOUT_STATUS = 3
TIMEOUT_EXPLAIN = 180


def _get(url, timeout):
    with urllib.request.urlopen(url, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _post(url, payload, timeout):
    req = urllib.request.Request(
        url, data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def status(base_url):
    """探测 Ollama 服务与已装模型：{ok, models, error}"""
    try:
        data = _get(base_url.rstrip("/") + "/api/tags", TIMEOUT_STATUS)
        models = [m.get("name") for m in data.get("models", []) if m.get("name")]
        return {"ok": True, "models": models, "error": None}
    except Exception as e:
        return {"ok": False, "models": [],
                "error": ("Ollama 未运行或地址不可达（先启动 ollama serve）: " + str(e))[:180]}


def chat(base_url, model, prompt, system=None):
    """非流式对话：{ok, text, error}"""
    payload = {
        "model": model,
        "stream": False,
        "options": {"temperature": 0.3, "num_predict": 500},
        "messages": ([{"role": "system", "content": system}] if system else [])
        + [{"role": "user", "content": prompt}],
    }
    try:
        data = _post(base_url.rstrip("/") + "/api/chat", payload, TIMEOUT_EXPLAIN)
        text = (data.get("message") or {}).get("content", "").strip()
        if not text:
            return {"ok": False, "text": "", "error": "模型返回空内容（检查模型名是否正确）"}
        return {"ok": True, "text": text, "error": None}
    except urllib.error.URLError as e:
        reason = str(getattr(e, "reason", e))
        return {"ok": False, "text": "",
                "error": ("Ollama 未运行或地址不可达（先启动 ollama serve）: " + reason)[:180]}
    except Exception as e:
        return {"ok": False, "text": "", "error": str(e)[:180]}


def chat_stream(base_url, model, prompt, system=None, on_delta=None):
    """流式对话（Ollama 返回 JSONL，逐行含增量）：on_delta(增量) 实时回调。
    返回 {ok, text(完整), error}。"""
    payload = {
        "model": model,
        "stream": True,
        "options": {"temperature": 0.3, "num_predict": 500},
        "messages": ([{"role": "system", "content": system}] if system else [])
        + [{"role": "user", "content": prompt}],
    }
    parts = []
    try:
        req = urllib.request.Request(
            base_url.rstrip("/") + "/api/chat",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=TIMEOUT_EXPLAIN) as resp:
            for raw in resp:
                line = raw.decode("utf-8").strip()
                if not line:
                    continue
                obj = json.loads(line)
                if obj.get("error"):
                    return {"ok": False, "text": "", "error": str(obj["error"])[:180]}
                delta = (obj.get("message") or {}).get("content", "")
                if delta:
                    parts.append(delta)
                    if on_delta:
                        try:
                            on_delta(delta)
                        except Exception:
                            pass
                if obj.get("done"):
                    break
        text = "".join(parts).strip()
        if not text:
            return {"ok": False, "text": "", "error": "模型返回空内容（检查模型名是否正确）"}
        return {"ok": True, "text": text, "error": None}
    except urllib.error.URLError as e:
        reason = str(getattr(e, "reason", e))
        return {"ok": False, "text": "",
                "error": ("Ollama 未运行或地址不可达（先启动 ollama serve）: " + reason)[:180]}
    except Exception as e:
        return {"ok": False, "text": "", "error": str(e)[:180]}


def build_prompt(text, context, lang):
    if lang == "ko":
        sys = "You are a Korean-learning assistant for a TOPIK learner. Reply in Simplified Chinese. Be concise."
        user = (
            "学生在阅读中选中了以下内容：\n"
            '"""' + text + '"""\n\n'
            "所在段落：\n" + '"""' + (context or "")[:400] + '"""\n\n'
            "请用中文解释（要点列表，不用标题）：\n"
            "- 若为单词/短语：词性+释义（结合段落语境）、常见搭配、一个例句\n"
            "- 若为句子：整句翻译、语法结构简析（助词/词尾/句型）、关键词汇\n"
            "- 总长不超过 200 字，直接给解释，不要复述原文。"
        )
    else:
        sys = "You are an English-learning assistant for an IELTS learner. Reply in Simplified Chinese. Be concise."
        user = (
            "学生在阅读中选中了以下内容：\n"
            '"""' + text + '"""\n\n'
            "所在段落：\n" + '"""' + (context or "")[:400] + '"""\n\n'
            "请用中文解释（要点列表，不用标题）：\n"
            "- 若为单词/短语：音标、词性+释义（结合段落语境）、常见搭配、一个例句\n"
            "- 若为句子：整句翻译、语法结构简析（主干/从句）、关键词组\n"
            "- 总长不超过 200 字，直接给解释，不要复述原文。"
        )
    return sys, user
