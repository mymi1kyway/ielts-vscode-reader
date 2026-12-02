# -*- coding: utf-8 -*-
"""查词候选生成：把文中表层形式（surface）映射到词典基准形。

英语：小写 / 所有格 / 复数三单 / -ing -ed / 比较级最高级 / -ly -ful 派生 / 常见不规则动词。
韩语：助词与终结词尾剥离（은/는/이/가/을/를…），并尝试 +하다/+다/+이다 还原；
      一级剥离未命中时再做二级剥离（먹었어요 -> 먹었 -> 먹 -> 먹다）。
"""


def _dedup(seq):
    seen, out = set(), []
    for s in seq:
        if s and s not in seen:
            seen.add(s)
            out.append(s)
    return out


# ---------------- 英语 ----------------

# 常见不规则动词：变形 -> 原形
_EN_IRREGULAR = {
    "went": "go", "gone": "go", "goes": "go",
    "came": "come", "took": "take", "taken": "take",
    "saw": "see", "seen": "see", "did": "do", "done": "do", "does": "do",
    "made": "make", "got": "get", "gotten": "get",
    "gave": "give", "given": "give",
    "bought": "buy", "brought": "bring", "thought": "think",
    "taught": "teach", "caught": "catch",
    "found": "find", "felt": "feel", "kept": "keep",
    "left": "leave", "lost": "lose", "meant": "mean",
    "met": "meet", "paid": "pay", "ran": "run",
    "said": "say", "sold": "sell", "sent": "send",
    "sat": "sit", "slept": "sleep", "spoke": "speak", "spoken": "speak",
    "spent": "spend", "stood": "stand", "swam": "swim",
    "told": "tell", "understood": "understand",
    "woke": "wake", "woken": "wake", "won": "win", "wrote": "write", "written": "write",
    "read": "read", "put": "put", "cut": "cut", "cost": "cost",
    "ate": "eat", "eaten": "eat", "drank": "drink", "drunk": "drink",
    "began": "begin", "begun": "begin", "broke": "break", "broken": "break",
    "chose": "choose", "chosen": "choose", "drew": "draw", "drawn": "draw",
    "fell": "fall", "fallen": "fall", "flew": "fly", "flown": "fly",
    "grew": "grow", "grown": "grow", "knew": "know", "known": "know",
    "rang": "ring", "rose": "rise", "risen": "rise", "sang": "sing", "sung": "sing",
    "shook": "shake", "shaken": "shake", "threw": "throw", "thrown": "throw",
    "wore": "wear", "worn": "wear", "ate ": "eat",
    "became": "become", "built": "build", "held": "hold",
    "heard": "hear", "hid": "hide", "hidden": "hide", "hit": "hit",
    "hurt": "hurt", "laid": "lay", "led": "lead", "lent": "lend",
    "lit": "light", "rode": "ride", "ridden": "ride",
    "shone": "shine", "shot": "shoot", "shut": "shut",
    "sank": "sink", "sunk": "sink", "stole": "steal", "stolen": "steal",
    "stuck": "stick", "swore": "swear", "sworn": "swear",
    "swung": "swing", "wound": "wind", "wrote ": "write",
    # 系动词与补充高频不规则（首版遗漏，曾致 been/are/was 等查不到）
    "am": "be", "is": "be", "are": "be", "was": "be", "were": "be",
    "been": "be", "being": "be",
    "arose": "arise", "arisen": "arise", "awoke": "awake", "awoken": "awake",
    "bore": "bear", "born": "bear", "borne": "bear", "bit": "bite", "bitten": "bite",
    "blew": "blow", "blown": "blow", "clung": "cling", "crept": "creep",
    "dealt": "deal", "dug": "dig", "drove": "drive", "driven": "drive",
    "fed": "feed", "fought": "fight", "fled": "flee", "forbade": "forbid",
    "forgot": "forget", "forgotten": "forget", "forgave": "forgive",
    "forgiven": "forgive", "froze": "freeze", "frozen": "freeze",
    "lain": "lie", "lay": "lie", "lied": "lie", "mistaken": "mistake",
    "sought": "seek", "spat": "spit", "sped": "speed", "spun": "spin",
    "stung": "sting", "struck": "strike", "tore": "tear", "torn": "tear",
    "underwent": "undergo", "upheld": "uphold", "wove": "weave",
    "wrung": "wring", "swelled": "swell", "shrank": "shrink", "shrunk": "shrink",
    "slew": "slay", "slain": "slay", "strode": "stride", "striven": "strive",
    "threw": "throw", "thrown": "throw", "trodden": "tread", "forwent": "forgo",
}


def _en_bases(low):
    """low（已小写）的一级派生候选。"""
    cands = [low]
    if low.endswith("'s"):
        cands.append(low[:-2])
    if low.endswith("ies") and len(low) > 4:
        cands.append(low[:-3] + "y")
    if low.endswith("ied") and len(low) > 4:
        cands.append(low[:-3] + "y")  # carried -> carry, accompanied -> accompany
    if low.endswith("es") and len(low) > 3:
        cands += [low[:-2], low[:-1]]
    if low.endswith("s") and not low.endswith(("ss", "us", "is")) and len(low) > 2:
        cands.append(low[:-1])
    if low.endswith("ing") and len(low) >= 5:
        b = low[:-3]
        cands += [b, b + "e"]
        if len(b) >= 2 and b[-1] == b[-2]:
            cands.append(b[:-1])
    if low.endswith("ed") and len(low) > 4:
        b = low[:-2]
        cands += [b, b + "e"]
        if len(b) >= 2 and b[-1] == b[-2]:
            cands.append(b[:-1])
        cands.append(low[:-1])
    if low.endswith("en") and len(low) > 4:
        cands.append(low[:-2])  # shown -> show
    # 英式 -ise / 美式 -ize 变体互通（prioritise -> prioritize 等）
    if low.endswith("isation"):
        cands.append(low[:-7] + "ization")
    if low.endswith("ising"):
        cands.append(low[:-4] + "izing")
    if low.endswith("ised"):
        cands.append(low[:-3] + "ized")
    if low.endswith("ise") and len(low) > 4:
        cands.append(low[:-3] + "ize")
    if low.endswith("ization"):
        cands.append(low[:-7] + "isation")
    if low.endswith("izing"):
        cands.append(low[:-4] + "ising")
    if low.endswith("ized"):
        cands.append(low[:-3] + "ised")
    if low.endswith("ize") and len(low) > 4:
        cands.append(low[:-3] + "ise")
    if low.endswith("ier") and len(low) > 4:
        cands += [low[:-3] + "y", low[:-2]]
    if low.endswith("iest") and len(low) > 5:
        cands += [low[:-4] + "y", low[:-3]]
    if low.endswith("er") and len(low) > 3:
        cands += [low[:-2], low[:-1]]
    if low.endswith("est") and len(low) > 4:
        cands += [low[:-3], low[:-2]]
    if low.endswith("ily") and len(low) > 4:
        cands.append(low[:-3] + "y")
    elif low.endswith("ly") and len(low) > 3:
        cands.append(low[:-2])
    return _dedup(cands)


def en_candidates(surface):
    s = (surface or "").strip().strip("'’")
    low = s.lower()
    cands = [s, low]
    bases = _en_bases(low)
    cands += bases
    # 不规则动词
    if low in _EN_IRREGULAR:
        cands.append(_EN_IRREGULAR[low])
    # -ful 二段派生：beautifully -> beautiful -> beauty / wonder
    extra = []
    for b in bases:
        if b.endswith("ful") and len(b) > 4:
            stem = b[:-3]
            extra.append(stem)
            if stem.endswith("i"):
                extra.append(stem[:-1] + "y")
    cands += extra
    return _dedup(cands)


# ---------------- 韩语 ----------------

# 终结/助词词尾（按长度从长到短尝试剥离）
KO_TAILS = [
    "입니다", "이에요", "예요", "이었", "이어요", "였다", "였어", "이야", "인가요",
    "셨어요", "셨어", "으셨", "셨", "었어요", "었어", "었다", "었", "앗",
    "았어요", "았어", "았다", "습니다", "하는", "한테", "해서", "서요", "하고",
    "하다", "할게", "하면", "해야", "잖아", "에서", "에게", "으로", "려고",
    "싶다", "싶어", "도록", "으니까", "니까", "는데", "은데", "지만", "으나",
    "다가", "어서", "아서", "으면", "했", "햇", "함", "합", "닷", "걸", "건", "줄",
    "를", "을", "는", "은", "이", "가", "도", "만", "에", "와", "과", "의", "나",
    "랑", "처럼", "같이", "보다", "부터", "까지", "이나", "야", "아", "여", "고",
    "서", "며", "요", "죠", "지", "해요", "어요", "아요", "세요", "으세요",
    "마세요", "대요", "래요", "면서", "던", "오", "니", "냐", "라", "자", "시",
    "한", "할", "해", "하", "는다", "다",
]
KO_TAILS_SORTED = sorted(set(KO_TAILS), key=len, reverse=True)


def _ko_strip_candidates(s, depth=1):
    out = []
    for tail in KO_TAILS_SORTED:
        if len(s) - len(tail) < 1 or not s.endswith(tail):
            continue
        stem = s[: -len(tail)]
        if not stem:
            continue
        out += [stem + "하다", stem + "다", stem + "이다", stem]
        if depth > 1:
            for tail2 in KO_TAILS_SORTED:
                if len(stem) - len(tail2) < 1 or not stem.endswith(tail2):
                    continue
                stem2 = stem[: -len(tail2)]
                if not stem2:
                    continue
                out += [stem2 + "하다", stem2 + "다", stem2 + "이다", stem2]
    return out


def ko_candidates(surface, deep=False):
    s = (surface or "").strip()
    s = s.strip(".,?!…\"'‘’()[]{}<>:;~")
    cands = [s]
    if s:
        cands += _ko_strip_candidates(s, depth=2 if deep else 1)
        if not s.endswith("다"):
            cands.append(s + "다")
        if not s.endswith("하다"):
            cands.append(s + "하다")
    return _dedup(cands)


CANDIDATE_FUNCS = {"en": en_candidates, "ko": ko_candidates}


# ---------------- 学术词表（AWL 核心子集，用于阅读区淡蓝下划线提示） ----------------
# Academic Word List (Coxhead 2000) 的高频核心 headwords 子集，取原形；
# 命中判断走 en_candidates 词形还原，所以文中各种变形都会命中。
AWL_HEADWORDS = frozenset({
    # Sublist 1 核心
    "analyse", "analyze", "analysis", "approach", "area", "assess", "assessment",
    "assume", "authority", "available", "benefit", "concept", "consistent",
    "constitute", "context", "contract", "create", "data", "define", "derive",
    "distribute", "economy", "environment", "establish", "estimate", "evident",
    "export", "factor", "finance", "financial", "formula", "function", "identify",
    "income", "indicate", "individual", "interpret", "involve", "issue", "labour",
    "labor", "legal", "legislate", "major", "method", "occur", "percent", "period",
    "policy", "principle", "procedure", "process", "require", "requirement",
    "research", "respond", "role", "section", "significant", "significance",
    "similar", "source", "specific", "specifically", "structure", "theory", "vary",
    "variation", # Sublist 2-3
    "achieve", "acquire", "administer", "affect", "appropriate", "assist",
    "category", "chapter", "commission", "community", "complex", "complexity",
    "compute", "consume", "consumer", "credit", "culture", "cultural", "design",
    "distinct", "distinction", "element", "equate", "evaluate", "evaluation",
    "feature", "final", "focus", "impact", "injure", "institute", "institution",
    "invest", "investment", "item", "journal", "maintain", "maintenance", "normal",
    "obtain", "participate", "perceive", "positive", "potential", "previous",
    "primary", "purchase", "range", "region", "regulate", "regulation", "relevant",
    "reside", "resource", "restrict", "secure", "security", "seek", "select",
    "selection", "site", "strategy", "strategic", "survey", "text", "tradition",
    "traditional", "transfer", # Sublist 4-6
    "alternative", "circumstance", "comment", "compensate", "component",
    "consent", "considerable", "convene", "coordinate", "criterion", "criteria",
    "dominate", "emphasize", "emphasise", "ensure", "exclude", "framework",
    "illustrate", "immigrate", "innovate", "innovation", "isolate", "modify",
    "negative", "outcome", "partner", "philosophy", "physical", "proportion",
    "publish", "purchase", "reveal", "scheme", "sequence", "sufficient", "technical",
    "technology", "valid", "volume", # Sublist 7-10
    "accompany", "accumulate", "ambiguous", "append", "appreciate", "arbitrary",
    "automatic", "bias", "bulk", "cease", "challenge", "channel", "chemical",
    "commodity", "companion", "compound", "consequence", "consequent", "considerably",
    "contribute", "contribution", "demonstrate", "demonstration", "document",
    "dominant", "emphasis", "encounter", "expert", "generate", "generation",
    "global", "graduate", "hypothesis", "implement", "implication", "imply",
    "impose", "integrate", "integration", "interval", "intervention", "isolation",
    "label", "mechanism", "obvious", "occupy", "option", "output", "paradigm",
    "phenomenon", "priority", "project", "promote", "promotion", "prospect",
    "radical", "random", "reinforce", "restore", "reverse", "simulate", "solely",
    "somewhat", "submit", "successive", "sufficient", "sustain", "sustainable",
    "transform", "transformation", "transport", "underlie", "underlying", "utilize",
    "utilise", "vehicle", "welfare", "whereby", "widespread",
})


def awl_hit(word, lang):
    """词典基准词是否命中学术词表（仅英语）。"""
    if lang != "en" or not word:
        return False
    return word.lower().strip() in AWL_HEADWORDS


def candidates(surface, lang):
    """一级候选（按优先级排序）。"""
    fn = CANDIDATE_FUNCS.get(lang, en_candidates)
    return fn(surface)


def candidates_deep(surface, lang):
    """二级候选（韩语过去式等两层剥离；英语返回空）。"""
    if lang != "ko":
        return []
    return ko_candidates(surface, deep=True)
