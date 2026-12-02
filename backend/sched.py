# -*- coding: utf-8 -*-
"""SM-2 简化版间隔复习调度。

评分映射：1 = 忘记(forgot)  2 = 模糊(fuzzy)  3 = 记住(known)
粒度按"天"：忘记 -> 当天重排（当天队列末尾再出现）；模糊 -> 1 天后；记住 -> 1/6/interval*ease。
"""
from datetime import date, timedelta

FORGET, FUZZY, KNOWN = 1, 2, 3
MAX_INTERVAL_DAYS = 3650  # 10 年：防止反复「记住」使 interval 指数增长后日期溢出


def grade_card(st, grade):
    """st: dict(interval, ease, reps, lapses, state, due)
    返回更新后的字段 dict。"""
    ease = float(st.get("ease") or 2.5)
    reps = int(st.get("reps") or 0)
    interval = float(st.get("interval") or 0)
    lapses = int(st.get("lapses") or 0)

    if grade == FORGET:
        lapses += 1
        reps = 0
        interval = 0.0                       # 当天队列末尾重排，不推进间隔
        ease = max(1.3, round(ease - 0.2, 2))
        state = "learning"
    elif grade == FUZZY:
        interval = 1.0 if (reps == 0 or interval == 0) else max(1.0, round(interval * 1.2, 1))
        reps += 1
        state = "learning" if reps < 2 else "review"
    elif grade == KNOWN:
        if reps == 0 or interval == 0:
            interval = 1.0
        elif reps == 1:
            interval = 6.0
        else:
            interval = round(interval * ease, 1)
        reps += 1
        if interval >= 10:
            ease = min(2.8, round(ease + 0.05, 2))
        state = "review"
    else:
        raise ValueError("grade must be 1/2/3")

    # 无上限的指数增长会让 timedelta 溢出（真实数据曾出现 263 万天）
    interval = min(interval, MAX_INTERVAL_DAYS)
    due = (date.today() + timedelta(days=interval)).isoformat()
    return {
        "due": due,
        "interval": interval,
        "ease": ease,
        "reps": reps,
        "lapses": lapses,
        "state": state,
        "last_grade": grade,
        "last_review": date.today().isoformat(),
    }
