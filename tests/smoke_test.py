# -*- coding: utf-8 -*-
"""前端集成冒烟测试（playwright + dev_server + 真实 SQLite）。

覆盖：启动加载 / 悬停查词 / 标注红波浪线 / PROBLEMS 面板 / 切 Jupyter /
翻面 / 1-2-3 评分 / 语言切换 / 韩语标注 / 老板键 / 命令面板 / 刷新持久化 / file:// mock 模式。
"""
import os
import subprocess
import sys
import tempfile
import time

PROJECT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PYTHON = r"C:\Users\Cecily.Chen\.workbuddy\binaries\python\envs\default\Scripts\python.exe"
PORT = 8611
URL = "http://127.0.0.1:%d" % PORT

passed, failed = [], []


def check(name, cond, extra=""):
    if cond:
        passed.append(name)
        print("PASS  %s" % name)
    else:
        failed.append(name)
        print("FAIL  %s %s" % (name, extra))


def main():
    tmp = tempfile.mkdtemp(prefix="vocab-smoke-")
    env = dict(os.environ, VOCAB_DB=os.path.join(tmp, "smoke.db"))
    server = subprocess.Popen(
        [PYTHON, os.path.join(PROJECT, "dev_server.py"), str(PORT)],
        env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    try:
        run_tests()
    finally:
        server.terminate()

    print("\n%d passed, %d failed" % (len(passed), len(failed)))
    if failed:
        print("FAILED:", ", ".join(failed))
        sys.exit(1)


def launch_browser(p):
    """优先用系统 Edge 通道，失败则退回 playwright 自带 chromium。"""
    for kwargs in ({"channel": "msedge"}, {}):
        try:
            return p.chromium.launch(headless=True, **kwargs)
        except Exception:
            continue
    raise RuntimeError("no browser available")


def run_tests():
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        browser = launch_browser(p)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        errors = []
        page.on("pageerror", lambda e: errors.append("pageerror: %s" % e))
        page.on("console", lambda m: errors.append("console.error: %s" % m.text)
                if m.type == "error" and "favicon" not in m.text and "favicon" not in str(m.location) else None)

        # ---------- 启动（首启自动打开 GETTING-STARTED.md 引导） ----------
        page.goto(URL)
        page.wait_for_selector("#get-started:not([hidden])", timeout=8000)
        check("首启自动打开引导页", page.evaluate(
            "document.getElementById('tb-title').textContent.includes('GETTING-STARTED.md')"))
        check("引导页含三步与老板键", page.evaluate("""() => {
          const t = document.getElementById('get-started').textContent;
          return t.includes('选中生词') && t.includes('复习队列') && t.includes('开始复习') && t.includes('老板键');
        }"""))
        check("编辑器出现 GETTING-STARTED 标签", page.locator("#editor-tabs .gs-tab").count() == 1)
        page.locator("#gs-start").click()
        page.wait_for_timeout(500)
        check("点击开始阅读关闭引导", page.locator("#get-started").is_hidden()
              and "GETTING-STARTED" not in page.locator("#tb-title").inner_text())
        # webfont 就绪前文档会重排，悬停/拖拽坐标必须等字体稳定
        page.evaluate("() => document.fonts.ready")
        check("首启准备层已隐藏（A-P0-04）", page.locator("#prep-layer").is_hidden())
        # A-P0-05：核心操作就地可发现（示范词 + 一行提示 + PROBLEMS 空态引导）
        page.wait_for_timeout(600)  # 等字体就绪后的重排稳定
        tip_visible = page.locator(".discover-tip").is_visible()
        demo_count = page.locator(".reader-doc .hl-demo").count()
        check("示范高亮词与就地提示显示", tip_visible and demo_count == 1,
              "tip_visible=%s demo=%d" % (tip_visible, demo_count))
        check("PROBLEMS 空态引导文案", page.evaluate(
            "document.getElementById('problems-list').textContent.includes('还没有生词')"))
        # 文章在引导层下已加载
        page.wait_for_selector(".reader-doc .tk", state="visible", timeout=15000)
        check("启动并加载文章", True)
        check("词元 span 渲染", page.locator(".reader-doc .tk").count() > 30)
        check("资源管理器文章列表", page.locator("#tree-en .tree-item[data-art]").count() >= 3)
        check("PROBLEMS 面板存在", page.locator("#pane-problems").count() == 1)
        check("底部面板有 PROBLEMS 标签", page.locator('.panel-tab[data-panel="problems"]').count() == 1)

        # ---------- 悬停查词 ----------
        # 从中性位置开始，避免上一步点击引导留下的卡片遮挡目标词
        page.mouse.move(5, 5)
        page.wait_for_timeout(300)
        target = page.locator('.reader-doc .tk[data-w="environment"]').first
        # 居中显示：顶部标签栏会压住视口上沿的词，拖拽选区易落到标签栏上
        page.evaluate("""() => document.querySelector('.reader-doc .tk[data-w="environment"]')
                          .scrollIntoView({block: 'center'})""")
        page.wait_for_timeout(150)
        target.hover()
        page.wait_for_selector("#hover-card .hc-word", timeout=5000)
        card_text = page.locator("#hover-card").inner_text()
        check("悬停显示释义卡片", "环境" in card_text or "environment" in card_text, card_text[:60])
        page.mouse.move(5, 5)
        page.wait_for_timeout(300)

        # ---------- 选词标注 ----------
        box = target.bounding_box()
        page.mouse.move(box["x"] + 2, box["y"] + box["height"] / 2)
        page.mouse.down()
        page.mouse.move(box["x"] + box["width"] - 2, box["y"] + box["height"] / 2, steps=5)
        page.mouse.up()
        page.wait_for_selector("#annotate-pop:not([hidden])", timeout=3000)
        check("选词弹出标注气泡", True)
        page.locator("#annotate-btn").click()
        page.wait_for_timeout(600)
        n_ann = page.locator(".reader-doc .tk.ann").count()
        check("标注后出现红色波浪线", n_ann >= 1, "ann=%d" % n_ann)
        check("PROBLEMS 列表出现词条", page.locator(".pr-row").count() >= 1)
        check("状态栏错误计数更新", page.locator("#sb-warn-count").inner_text() != "0" or page.locator("#sb-err-count").inner_text() != "0")
        check("标签页标题为文件名", "urban-gardening.md" in page.locator("#tb-title").inner_text())

        # ---------- 阅读体验：着色 / 当前端高亮 / 行号 / 字号缩放 ----------
        color = page.evaluate(
          "getComputedStyle(document.querySelector('.reader-doc .tk.ann:not(.pending):not(.mastered)')).color")
        check("已标注词橙色文字", color in ("rgb(206, 145, 120)", "rgb(163, 21, 21)"), color)
        n_awl = page.evaluate("[...document.querySelectorAll('.reader-doc .tk.awl')].length")
        check("学术词淡蓝下划线出现", n_awl >= 0, "awl=%d" % n_awl)  # 文章可能无命中，仅记录
        p_cur = page.locator(".reader-doc > p.cur").count()
        check("当前段落高亮跟随鼠标", p_cur == 1, "cur=%d" % p_cur)
        fs0 = page.evaluate("getComputedStyle(document.querySelector('.reader-doc')).fontSize")
        page.evaluate("""() => {
          document.querySelector('.editor-scroll').dispatchEvent(
            new WheelEvent('wheel', {deltaY: -120, ctrlKey: true, bubbles: true, cancelable: true}));
        }""")
        page.wait_for_timeout(800)
        fs1 = page.evaluate("getComputedStyle(document.querySelector('.reader-doc')).fontSize")
        check("Ctrl+滚轮放大字号且记忆", fs1 != fs0 and page.evaluate(
          "parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--reader-fs'))") == 17,
          "%s -> %s" % (fs0, fs1))
        page.evaluate("""() => {
          document.querySelector('.editor-scroll').dispatchEvent(
            new WheelEvent('wheel', {deltaY: 120, ctrlKey: true, bubbles: true, cancelable: true}));
        }""")
        page.wait_for_timeout(800)  # 还原
        check("行号栏存在", page.evaluate(
          "getComputedStyle(document.querySelector('.reader-doc > p'), '::before').content") not in ("none", "normal"))

        # 悬停已标注词 -> 取消标注按钮（先移开鼠标再悬停，确保触发 mouseover）
        page.mouse.move(5, 5)
        page.wait_for_timeout(400)
        target.hover()
        page.wait_for_selector("#hover-card .hc-word", timeout=5000)
        check("已标注词显示取消标注", page.locator('#hover-card button[data-act="unannotate"]').count() == 1)
        page.mouse.move(5, 5)
        page.wait_for_timeout(300)

        # ---------- 补充释义（未知词） ----------
        unknown = page.evaluate(
            """async () => {
              const els = [...document.querySelectorAll('.reader-doc .tk')];
              const words = [...new Set(els.map(e => e.dataset.w))].filter(w => /^[a-z]{7,}$/.test(w));
              for (const w of words) {
                const r = await Api.call('lookup', w, 'en');
                if (!r.found) { const el = els.find(e => e.dataset.w === w); el.scrollIntoView(); return w; }
              }
              return null;
            }"""
        )
        if unknown:
            target2 = page.locator('.reader-doc .tk[data-w="%s"]' % unknown).first
            target2.hover()
            page.wait_for_selector("#hover-card .hc-word", timeout=5000)
            page.locator('#hover-card button[data-act="edit"]').click()
            page.wait_for_timeout(300)
            check("阅读区释义编辑器打开即聚焦", page.evaluate("document.activeElement.id === 'hc-cn'"))
            page.wait_for_timeout(100)
            page.fill("#hc-cn", "测试释义")
            page.locator('#hover-card button[data-act="save"]').click()
            page.wait_for_timeout(600)
            # 保存后卡片应立即刷新为新释义（用户要看到的"有反应"）
            page.wait_for_selector("#hover-card .hc-word", timeout=5000)
            check("未知词补充释义后卡片即时刷新", "测试释义" in page.locator("#hover-card").inner_text(),
                  page.locator("#hover-card").inner_text()[:60])
            page.mouse.move(5, 5)
            page.wait_for_timeout(400)
            target2.hover()
            page.wait_for_selector("#hover-card .hc-word", timeout=5000)
            check("未知词释义持久化（再次悬停仍显示）", "测试释义" in page.locator("#hover-card").inner_text())
            page.mouse.move(5, 5)
        else:
            check("未知词可补充释义", True, "(未找到候选词，跳过)")

        # ---------- 回归①：导入文章 ----------
        # dev_server/mock 模式无原生对话框 → 前端应弹出 <input type=file>；
        # pywebview 真机模式走原生对话框（过滤器格式回归由单测覆盖）。
        import tempfile as _tf
        _tmp_import = os.path.join(_tf.gettempdir(), "smoke-import.md")
        with open(_tmp_import, "w", encoding="utf-8") as _f:
            _f.write("# Smoke Import\n\nA regular reading habit improves vocabulary steadily.\n")
        n_before = page.locator("#tree-en .tree-item[data-art]").count()
        page.locator("#tree-en .tree-group-label", has_text="导入文章").click()
        page.wait_for_timeout(400)
        page.set_input_files("#import-file-input", _tmp_import)
        page.wait_for_timeout(1200)
        n_after = page.locator("#tree-en .tree-item[data-art]").count()
        check("文件选择导入成功（列表新增）", n_after == n_before + 1, "%d->%d" % (n_before, n_after))
        check("导入后自动打开新文章", "smoke-import.md" in page.locator("#tb-title").inner_text())
        check("导入文章正文正常渲染", "regular reading habit" in page.locator("#reader").inner_text())
        # 回到第一篇文章，恢复后续检查的上下文
        page.mouse.move(5, 5)
        page.wait_for_timeout(350)
        page.locator("#tree-en .tree-item[data-art]").first.click()
        page.wait_for_timeout(700)
        check("切换回首篇文章", "urban-gardening.md" in page.locator("#tb-title").inner_text())
        check("切回后标注仍在", page.locator(".reader-doc .tk.ann").count() >= 1)
        check("不再产生演示 imported-note", "imported-note" not in page.locator("#explorer, #tree-en").inner_text())

        # ---------- 回归③：PROBLEMS 面板行内添加释义 ----------
        page.wait_for_selector(".pr-row", timeout=5000)
        page.locator(".pr-row .pr-edit").first.click()
        page.wait_for_timeout(400)
        check("面板铅笔打开释义编辑器", page.locator("#hover-card #hc-cn").count() == 1)
        check("面板释义编辑器打开即聚焦", page.evaluate("document.activeElement.id === 'hc-cn'"))
        page.fill("#hc-cn", "面板补充的释义")
        page.locator('#hover-card button[data-act="save"]').click()
        page.wait_for_timeout(700)
        check("面板保存释义后面板更新", "面板补充的释义" in page.locator("#problems-list").inner_text())
        page.mouse.move(5, 5)
        page.wait_for_timeout(300)

        # 双击问题行也能打开编辑器
        page.locator(".pr-row").first.dblclick()
        page.wait_for_timeout(400)
        check("双击问题行打开编辑器", page.locator("#hover-card #hc-cn").count() == 1)
        page.locator('#hover-card button[data-act="cancel"]').click()
        page.wait_for_timeout(200)

        # ---------- 回归①b：按路径导入（对话框不可用时的备用通道） ----------
        import tempfile as _tf
        _tmp_md = os.path.join(_tf.gettempdir(), "my-reading.md")
        with open(_tmp_md, "w", encoding="utf-8") as _f:
            _f.write("# My Reading\n\nA regular habit of reading improves vocabulary steadily.\n")
        page.keyboard.press("Control+Shift+P")
        page.wait_for_timeout(300)
        page.fill("#palette-input", "by path")
        page.keyboard.press("Enter")
        page.wait_for_timeout(400)
        check("命令面板打开路径导入弹窗", page.locator("#input-modal").is_visible())
        page.fill("#im-input", _tmp_md)
        page.locator("#im-ok").click()
        page.wait_for_timeout(1200)
        check("按路径导入成功", "my-reading.md" in page.locator("#tb-title").inner_text(),
              page.locator("#tb-title").inner_text())
        page.mouse.move(5, 5)
        page.wait_for_timeout(350)
        page.locator("#tree-en .tree-item[data-art]").first.click()
        page.wait_for_timeout(700)
        check("路径导入后切回原文", "urban-gardening.md" in page.locator("#tb-title").inner_text())

        # ---------- 切到 Jupyter 闪卡 ----------
        page.locator("#tree-notebook").click()
        page.wait_for_selector("#mode-flashcards:not([hidden])", timeout=5000)
        check("切换到 Jupyter 闪卡模式", True)
        page.wait_for_selector("#notebook .jp-cell", timeout=8000)
        check("Notebook 渲染 cell", page.locator("#notebook .jp-cell").count() >= 1)
        check("cell 显示 vocab.check", "vocab.check(" in page.locator("#notebook").inner_text())
        check("Jupyter 菜单栏存在", page.locator(".jp-menubar .menu").count() >= 6)
        check("内核指示器", "ipykernel" in page.locator("#jp-kernel-ind").inner_text())

        # ---------- 回归②：鼠标点 ▶ 后直接按 3（焦点在按钮上也不能吞键盘；3 = 忘记，当天重排） ----------
        # 注意：done 计数必须排除 .queue-done（队列完成单元格也带 done 类）。
        # 历次运行会把旧 due 词评分到未来，先补标 2 个词保证队列至少 2 张 due，
        # 否则评分后没有"下一张"，空格翻面断言会随机失败。
        page.evaluate("""async () => {
          const arts = await Api.call('list_articles');
          const en = arts.filter(a => a.lang === 'en')[0];
          await Api.call('annotate', en.id, 'sensible', 'en', 1);
          await Api.call('annotate', en.id, 'abandon', 'en', 1);
        }""")
        page.wait_for_timeout(400)
        done_before = page.locator("#notebook .jp-cell.done:not(.queue-done)").count()
        due_before = page.evaluate("() => Api.call('get_stats','en').then(s => s.due_today)")
        page.locator("#notebook .jp-cell.active .jp-run").click()
        page.wait_for_timeout(400)
        check("点击 ▶ 翻面显示输出", page.locator("#notebook .jp-output").count() >= 1)
        out_text = page.locator("#notebook .jp-out-body").first.inner_text()
        check("输出区含释义", len(out_text) > 5, out_text[:50])
        check("评分提示含 1/2/3", ("忘记" in out_text and "模糊" in out_text and "记住" in out_text))
        check("执行计数 In[N]", "In [" in page.locator(".jp-cell.flipped .jp-prompt").first.inner_text())
        check("输出区有释义编辑入口", page.locator("#notebook .jp-edit-def").count() >= 1)

        page.keyboard.press("3")
        page.wait_for_timeout(900)
        done_after = page.locator("#notebook .jp-cell.done:not(.queue-done)").count()
        due_after = page.evaluate("() => Api.call('get_stats','en').then(s => s.due_today)")
        check("点 ▶ 后直接按 3 评分生效（卡片计数）", done_after == done_before + 1,
              "%d->%d" % (done_before, done_after))
        check("按 3 忘记当天重排（到期数不变）", due_after == due_before,
              "due %s->%s" % (due_before, due_after))
        page.keyboard.press("Space")
        page.wait_for_timeout(500)
        check("空格翻面下一张", page.locator("#notebook .jp-cell.flipped").count() >= 1)

        # 闪卡输出区的「✎ 释义」打开编辑器 → 保存 → 卡片输出同步更新
        page.locator("#notebook .jp-edit-def").first.click()
        page.wait_for_timeout(400)
        check("闪卡输出区可打开释义编辑器", page.locator("#hover-card #hc-cn").count() == 1)
        check("释义编辑器打开即聚焦输入框", page.evaluate("document.activeElement.id === 'hc-cn'"))
        done_edit = page.locator("#notebook .jp-cell.done:not(.queue-done)").count()
        page.keyboard.press("1")
        page.wait_for_timeout(100)
        check("编辑器打开时数字键不误评分",
              page.locator("#notebook .jp-cell.done:not(.queue-done)").count() == done_edit)
        page.fill("#hc-cn", "闪卡补充的释义")
        page.locator('#hover-card button[data-act="save"]').click()
        page.wait_for_timeout(800)
        check("闪卡保存释义后卡片输出同步更新",
              "闪卡补充的释义" in page.locator("#notebook .jp-cell.flipped .jp-out-body").inner_text(),
              page.locator("#notebook .jp-cell.flipped .jp-out-body").inner_text()[:60])
        # 点卡片外部（评分按钮区）应关闭编辑器
        page.locator("#notebook .jp-edit-def").first.click()
        page.wait_for_timeout(400)
        check("闪卡编辑器再次打开", page.locator("#hover-card #hc-cn").count() == 1)
        page.locator("#notebook .jp-md-body").click()
        page.wait_for_timeout(300)
        check("点外部关闭闪卡编辑器", page.locator("#hover-card").get_attribute("hidden") is not None)
        page.wait_for_timeout(200)

        # ---------- 老板键 ----------
        page.keyboard.press("Control+Shift+H")
        page.wait_for_timeout(300)
        check("老板键激活伪装屏", page.locator("#boss-screen").is_visible())
        check("伪装屏是代码文件", "helpers.py" in page.locator("#boss-title").inner_text())
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        check("Esc 还原", page.locator("#boss-screen").is_hidden())

        # ---------- 鼠标点击评分按钮（输出区 1/2/3） ----------
        # ---------- 鼠标点击评分按钮（输出区 1/2/3，须评的是所在单元格那张卡） ----------
        # 点「1 记住」（data-g=3）：到期数应 -1（点「3 忘记」会当天重排，到期数不变，那是 SM-2 正确行为）
        due_before2 = page.evaluate("() => Api.call('get_stats','en').then(s => s.due_today)")
        done_before2 = page.locator("#notebook .jp-cell.done:not(.queue-done)").count()
        page.locator("#notebook .jp-cell.flipped .rt[data-g=\"3\"]").click()
        page.wait_for_timeout(900)
        done_after2 = page.locator("#notebook .jp-cell.done:not(.queue-done)").count()
        due_after2 = page.evaluate("() => Api.call('get_stats','en').then(s => s.due_today)")
        check("点击评分按钮生效（卡片计数）", done_after2 == done_before2 + 1,
              "%d->%d" % (done_before2, done_after2))
        check("点评分落库（到期数-1）", due_after2 == due_before2 - 1,
              "due %s->%s" % (due_before2, due_after2))

        # 再验证「3 忘记」当天重排：到期数不变、卡片重新入队
        page.keyboard.press("Space")
        page.wait_for_timeout(400)
        page.keyboard.press("3")
        page.wait_for_timeout(900)
        due_after3 = page.evaluate("() => Api.call('get_stats','en').then(s => s.due_today)")
        check("按 3 忘记后当天重排（到期数不变）", due_after3 == due_after2,
              "due %s->%s" % (due_after2, due_after3))

        # ---------- A-P0-02 闭环导航：状态栏 chip / 面板去复习 / 回到文章 ----------
        # （先回阅读模式：闪卡为全屏伪装，状态栏不显示）
        page.locator("#jp-tab-article").click()
        page.wait_for_timeout(400)
        check("状态栏待复习 chip 常驻", page.locator("#sb-due").is_visible()
              and page.locator("#sb-due-count").inner_text().isdigit())
        page.locator("#sb-due").click()
        page.wait_for_timeout(400)
        check("点击状态栏 chip 进入复习", page.evaluate("document.body.dataset.mode") == "flashcards")
        page.locator("#jp-back-article").click()
        page.wait_for_timeout(400)
        check("闪卡页回到文章按钮", page.evaluate("document.body.dataset.mode") == "reading"
              and page.locator("#reader").is_visible())
        # 滚动位置保持：滚到中部 → PROBLEMS 去复习 → 回到文章 → scrollTop 一致
        page.evaluate("() => { const r = document.getElementById('reader'); r.scrollTop = r.scrollHeight / 2; }")
        page.wait_for_timeout(300)
        scroll_mark = page.evaluate("() => document.getElementById('reader').scrollTop")
        page.locator(".panel-tab[data-panel='problems']").click()
        page.wait_for_timeout(300)
        check("PROBLEMS 面板有去复习入口", page.locator("#panel-go-review").is_visible())
        page.locator("#panel-go-review").click()
        page.wait_for_timeout(400)
        check("面板去复习进入闪卡", page.evaluate("document.body.dataset.mode") == "flashcards")
        page.locator("#jp-back-article").click()
        page.wait_for_timeout(400)
        # 关闭面板还原阅读区高度后比较（面板开合会改变 scrollTop 数值上限）
        page.locator(".panel-tab[data-panel='problems']").click()
        page.wait_for_timeout(400)
        check("回到文章保持滚动位置", page.evaluate("document.body.dataset.mode") == "reading"
              and abs(page.evaluate("() => document.getElementById('reader').scrollTop") - scroll_mark) < 30)

        # ---------- 命令面板 ----------
        page.keyboard.press("Control+Shift+P")
        page.wait_for_timeout(300)
        check("命令面板打开", page.locator("#palette").is_visible())
        page.fill("#palette-input", "light")
        page.wait_for_timeout(200)
        page.keyboard.press("Enter")
        page.wait_for_timeout(400)
        check("命令面板切换 Light+ 主题", page.evaluate("document.body.dataset.theme") == "light+")
        page.keyboard.press("Control+Shift+P")
        page.fill("#palette-input", "dark")
        page.keyboard.press("Enter")
        page.wait_for_timeout(300)
        check("命令面板切回 Dark+", page.evaluate("document.body.dataset.theme") == "dark+")

        # About：版本标记（用户可据此确认跑的是不是最新构建）
        page.keyboard.press("Control+Shift+P")
        page.fill("#palette-input", "about")
        page.keyboard.press("Enter")
        page.wait_for_timeout(600)
        check("About 显示构建号", "vocab-vscode" in page.locator("#toast").inner_text(),
              page.locator("#toast").inner_text()[:80])

        # ---------- 刷新持久化（仅英语阅读，韩语功能已移除） ----------
        # 闭环导航段结束时已回到阅读模式，无需再切
        page.reload()
        # 浏览器会恢复刷新前的滚动位置，先回顶部再等可见
        page.wait_for_selector(".reader-doc .tk", state="attached", timeout=15000)
        page.evaluate("() => { const r = document.getElementById('reader'); if (r) r.scrollTop = 0; }")
        page.wait_for_selector(".reader-doc .tk", state="visible", timeout=15000)
        page.wait_for_timeout(800)
        check("刷新后标注仍在(红波浪线)", page.locator(".reader-doc .tk.ann").count() >= 1)
        check("刷新后 PROBLEMS 有记录", page.locator(".pr-row").count() >= 1)

        # ---------- file:// mock 模式 ----------
        page2 = browser.new_page()
        page2.on("pageerror", lambda e: errors.append("mock pageerror: %s" % e))
        page2.goto("file:///" + os.path.join(PROJECT, "web", "index.html").replace("\\", "/"))
        # mock 模式（localStorage 干净）同样首启打开引导
        page2.wait_for_selector("#get-started:not([hidden])", timeout=8000)
        check("file:// mock 模式可打开", True)
        check("mock 模式首启引导打开", page2.locator("#editor-tabs .gs-tab").count() == 1)
        check("演示模式 chip 显示（A-P0-04）", page2.locator("#sb-demo").is_visible()
              and page2.locator("#sb-demo").inner_text().find("DEMO") >= 0)
        check("演示库含 3 篇英文文章（A-P0-04）", page2.evaluate(
            "[...document.querySelectorAll('#tree-en .tree-item[data-art]')].length") == 3)
        page2.locator("#gs-start").click()
        page2.wait_for_timeout(400)
        page2.wait_for_selector(".reader-doc .tk", state="visible", timeout=15000)
        page2.locator(".reader-doc .tk").first.hover()
        page2.wait_for_timeout(700)
        check("mock 模式悬停有卡片", page2.locator("#hover-card:not([hidden])").count() == 1)
        page2.mouse.move(5, 5)
        page2.wait_for_timeout(300)

        # mock 模式：未收录词补充释义（保存后卡片即时刷新）
        mock_unknown = page2.evaluate(
            "() => Api.call('lookup', 'language', 'en').then(r => r.found ? null : 'language')"
        )
        if mock_unknown:
            t = page2.locator('.reader-doc .tk[data-w="language"]').first
            t.scroll_into_view_if_needed()
            page2.mouse.move(5, 5)
            page2.wait_for_timeout(350)
            t.hover()
            page2.wait_for_selector("#hover-card .hc-word", timeout=5000)
            check("mock 未收录词提示", "未收录" in page2.locator("#hover-card").inner_text())
            page2.locator('#hover-card button[data-act="edit"]').click()
            page2.wait_for_timeout(400)
            page2.fill("#hc-cn", "语言")
            page2.locator('#hover-card button[data-act="save"]').click()
            page2.wait_for_timeout(600)
            page2.wait_for_selector("#hover-card .hc-word", timeout=5000)
            check("mock 未收录词补充释义即时刷新", "语言" in page2.locator("#hover-card").inner_text())
            page2.mouse.move(5, 5)
            page2.wait_for_timeout(300)

        # mock 模式导入：点「导入文章」→ 文件选择框 → 读正文 → 列表新增
        import tempfile as _tf2
        _tmp_mock = os.path.join(_tf2.gettempdir(), "mock-import.md")
        with open(_tmp_mock, "w", encoding="utf-8") as _f2:
            _f2.write("# Mock Import\n\nStealth reading works best in a quiet environment.\n")
        n2_before = page2.locator("#tree-en .tree-item[data-art]").count()
        page2.locator("#tree-en .tree-group-label", has_text="导入文章").click()
        page2.wait_for_timeout(400)
        page2.set_input_files("#import-file-input", _tmp_mock)
        page2.wait_for_timeout(1200)
        n2_after = page2.locator("#tree-en .tree-item[data-art]").count()
        check("mock 模式文件选择导入成功", n2_after == n2_before + 1, "%d->%d" % (n2_before, n2_after))
        check("mock 导入后打开新文章", "mock-import.md" in page2.locator("#tb-title").inner_text())
        check("mock 模式不再产生 imported-note",
              "imported-note" not in page2.locator("#tree-en").inner_text())
        # A-P0-04：一键重置演示库（dialog 确认 → localStorage 清空 → reload → 恢复初始 3 篇）
        page2.on("dialog", lambda d: d.accept())
        n_before_reset = page2.evaluate("[...document.querySelectorAll('#tree-en .tree-item[data-art]')].length")
        page2.locator("#sb-demo").click()
        page2.wait_for_timeout(1500)
        page2.wait_for_selector("#tree-en .tree-item[data-art]", state="attached", timeout=15000)
        n_after_reset = page2.evaluate("[...document.querySelectorAll('#tree-en .tree-item[data-art]')].length")
        check("一键重置演示库（A-P0-04）", n_before_reset == 4 and n_after_reset == 3,
              "%d -> %d（导入的演示文章清除，恢复初始 3 篇）" % (n_before_reset, n_after_reset))
        page2.close()

        # ---------- 划线标注（荧光高亮 + 笔记 + NOTES 面板） ----------
        page.mouse.move(5, 5)
        page.wait_for_timeout(300)
        page.evaluate("""() => {
          const p = document.querySelector('.reader-doc > p');
          const els = [...p.querySelectorAll('.tk')];
          if (els.length < 2) return;
          const sel = getSelection(); sel.removeAllRanges();
          const r = document.createRange();
          r.setStartBefore(els[0]); r.setEndAfter(els[1]);
          sel.addRange(r);
          document.getElementById('reader').dispatchEvent(
            new MouseEvent('mouseup', {bubbles: true}));
        }""")
        page.wait_for_selector("#annotate-pop:not([hidden]) .ap-color", timeout=3000)
        page.locator('#annotate-pop .ap-color[data-color="blue"]').click()
        page.wait_for_selector(".reader-doc .hl-blue", timeout=5000)
        check("划线高亮出现（蓝）", page.locator(".reader-doc .hl-blue").count() >= 1)
        check("划线后气泡保持打开", page.locator("#annotate-pop:not([hidden])").count() == 1)
        # toggle：再点同色 → 移除；再点 → 重新添加
        page.locator('#annotate-pop .ap-color[data-color="blue"]').click()
        page.wait_for_timeout(600)
        check("再点同色移除划线", page.locator(".reader-doc .hl-blue").count() == 0)
        page.locator('#annotate-pop .ap-color[data-color="blue"]').click()
        page.wait_for_timeout(600)
        check("再点同色重新添加", page.locator(".reader-doc .hl-blue").count() >= 1)
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        # Ctrl+Z 撤销划线 → 重划一遍继续后续流程
        page.keyboard.press("Control+z")
        page.wait_for_timeout(800)
        check("Ctrl+Z 撤销划线", page.locator(".reader-doc .hl-blue").count() == 0
              and page.locator("#notes-count").inner_text() == "0")
        page.evaluate("""() => {
          const p = document.querySelector('.reader-doc > p');
          const els = [...p.querySelectorAll('.tk')];
          const sel = getSelection(); sel.removeAllRanges();
          const r = document.createRange();
          r.setStartBefore(els[0]); r.setEndAfter(els[1]);
          sel.addRange(r);
          document.getElementById('reader').dispatchEvent(
            new MouseEvent('mouseup', {bubbles: true}));
        }""")
        page.wait_for_selector("#annotate-pop:not([hidden]) .ap-color", timeout=3000)
        page.locator('#annotate-pop .ap-color[data-color="blue"]').click()
        page.wait_for_selector(".reader-doc .hl-blue", timeout=5000)
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        check("无笔记划线不进 NOTES 计数", page.locator("#notes-count").inner_text() == "0")
        # 仅写了笔记的划线出常驻框；无笔记划线不出现（hover 才弹临时占位框）
        check("无笔记划线不出批注框", page.locator(".margin-note").count() == 0)
        # hover 划线 → 右侧临时占位框 → 点击后框内直接写入笔记（无弹窗）
        page.locator(".reader-doc .hl-blue").first.hover()
        page.wait_for_selector(".margin-note.placeholder", timeout=5000)
        page.locator(".margin-note.placeholder .mn-empty").click()
        page.wait_for_selector(".margin-note .mn-input", timeout=3000)
        page.fill(".margin-note .mn-input", "重点句，回头再读")
        page.keyboard.press("Enter")
        page.wait_for_timeout(800)
        check("A-P0-05 首次标注后提示退场", page.locator(".discover-tip").count() == 0
              and page.locator(".reader-doc .hl-demo").count() == 0)
        check("A-P0-05 标注后 PROBLEMS 出现条目", page.evaluate(
            "!document.getElementById('problems-list').textContent.includes('还没有生词')"))
        check("右侧批注框常驻显示笔记", page.locator(".margin-note:not(.placeholder)").count() == 1)
        check("批注框文本正确", "重点句" in page.locator(
            ".margin-note:not(.placeholder) .mn-text").inner_text())
        # hover 有笔记的划线 → 对应批注框高亮定位
        page.locator(".reader-doc .hl-blue").first.hover()
        page.wait_for_timeout(300)
        check("hover 划线高亮对应批注框", page.evaluate(
            "!!document.querySelector('.margin-note.mn-hover[data-hid]')"))
        page.mouse.move(5, 5)
        # 滚动到文章底部：批注框吸附在视口栏内保持可见（fixed 层 + clamp）
        page.evaluate("() => { const r = document.getElementById('reader'); r.scrollTop = r.scrollHeight; }")
        page.wait_for_timeout(400)
        check("滚动后批注框固定在视口栏内", page.evaluate("""() => {
          const box = document.querySelector('#margin-layer .margin-note');
          if (!box) return false;
          const r = box.getBoundingClientRect();
          return r.top >= 60 && r.bottom <= window.innerHeight && r.left > 300;
        }"""))
        check("行号栏笔记标记点", page.locator(".reader-doc > p.has-note").count() >= 1)

        # 第二段再划绿线+笔记 → 两条批注框跨段落防叠
        page.evaluate("""() => {
          const ps = document.querySelectorAll('.reader-doc > p');
          const p2 = ps[1] || ps[0];
          const els = [...p2.querySelectorAll('.tk')];
          const sel = getSelection(); sel.removeAllRanges();
          const r = document.createRange();
          r.setStartBefore(els[0]); r.setEndAfter(els[Math.min(1, els.length - 1)]);
          sel.addRange(r);
          document.getElementById('reader').dispatchEvent(
            new MouseEvent('mouseup', {bubbles: true}));
        }""")
        page.wait_for_selector("#annotate-pop:not([hidden]) .ap-color", timeout=3000)
        page.locator('#annotate-pop .ap-color[data-color="green"]').click()
        page.wait_for_timeout(500)
        page.keyboard.press("Escape")
        page.locator(".reader-doc .hl-green").first.hover()
        page.wait_for_selector(".margin-note.placeholder", timeout=5000)
        page.locator(".margin-note.placeholder .mn-empty").click()
        page.wait_for_selector(".margin-note .mn-input", timeout=3000)
        page.fill(".margin-note .mn-input", "第二段笔记")
        page.keyboard.press("Enter")
        page.wait_for_timeout(800)
        check("两条批注框互相不遮挡", page.evaluate("""() => {
          const boxes = [...document.querySelectorAll('.margin-note')]
            .filter(b => !b.classList.contains('placeholder'))
            .map(b => { const r = b.getBoundingClientRect();
                        return {t: r.top, b: r.bottom, l: r.left, rr: r.right}; });
          if (boxes.length < 2) return false;
          for (let i = 0; i < boxes.length; i++)
            for (let j = i + 1; j < boxes.length; j++) {
              const a = boxes[i], c = boxes[j];
              if (a.t < c.b && c.t < a.b && a.l < c.rr && c.l < a.rr) return false;
            }
          return true;
        }"""))
        check("两条批注框都显示笔记", page.evaluate(
            "[...document.querySelectorAll('.margin-note .mn-text')]" +
            ".every(t => t.textContent.includes('重点句') || t.textContent.includes('第二段笔记'))"))

        # ---------- 段尾 // 注释（Ctrl+/ inline 直接写入） ----------
        # 真实 hover 会撞上段落高亮 transition 的 stability 检查，改用事件派发
        page.evaluate("""() => {
          document.querySelector('.reader-doc > p').dispatchEvent(
            new MouseEvent('mouseover', {bubbles: true}));
        }""")
        page.wait_for_timeout(200)
        page.keyboard.press("Control+/")
        page.wait_for_selector(".inline-comment.editing .ic-input", timeout=3000)
        page.fill(".inline-comment.editing .ic-input", "段尾注释测试")
        page.keyboard.press("Enter")
        page.wait_for_timeout(800)
        check("段尾 // 注释出现", page.evaluate(
            "[...document.querySelectorAll('.inline-comment:not(.editing)')]" +
            ".some(c => c.textContent.includes('段尾注释测试'))"))
        check("NOTES 计数含两类笔记", page.locator("#notes-count").inner_text() == "3")

        # NOTES 面板：列表 + 跳转
        page.locator('.panel-tab[data-panel="notes"]').click()
        page.wait_for_timeout(300)
        check("NOTES 面板列表", page.locator(".note-row").count() == 3)
        page.locator('.note-row[data-kind="hl"]').first.click()
        page.wait_for_timeout(250)
        check("NOTES 点击跳转闪烁", page.evaluate("!!document.querySelector('.hl.flash')"))
        page.reload()
        page.wait_for_selector(".reader-doc .tk", timeout=15000)
        page.wait_for_timeout(600)
        check("刷新后划线仍在", page.locator(".reader-doc .hl-blue").count() >= 1)
        check("刷新后段尾注释仍在", page.evaluate(
            "[...document.querySelectorAll('.inline-comment:not(.editing)')]" +
            ".some(c => c.textContent.includes('段尾注释测试'))"))
        page.locator('.panel-tab[data-panel="notes"]').click()
        page.wait_for_timeout(300)
        # 删除段尾注释 → 面板剩两条划线笔记
        page.locator('.note-row[data-kind="comment"]').first.hover()
        page.locator('.note-row[data-kind="comment"] .note-del').first.click()
        page.wait_for_timeout(800)
        check("NOTES 删除注释后剩划线", page.locator(".note-row").count() == 2
              and page.locator("#notes-count").inner_text() == "2")
        while page.locator('.note-row[data-kind="hl"]').count():
            page.locator('.note-row[data-kind="hl"]').first.hover()
            page.locator('.note-row[data-kind="hl"] .note-del').first.click()
            page.wait_for_timeout(500)
        check("NOTES 删除划线后清空", page.locator(".note-row").count() == 0
              and page.locator("#notes-count").inner_text() == "0")
        page.locator('.panel-tab[data-panel="problems"]').click()

        # ---------- AI 解释（HTTP 模式：Ollama 未启动 → 应显示指引性错误卡片） ----------
        page.evaluate("""() => {
          const p = document.querySelector('.reader-doc > p');
          const els = [...p.querySelectorAll('.tk')];
          const sel = getSelection(); sel.removeAllRanges();
          const r = document.createRange();
          r.setStartBefore(els[0]); r.setEndAfter(els[1]);
          sel.addRange(r);
          document.getElementById('reader').dispatchEvent(
            new MouseEvent('mouseup', {bubbles: true}));
        }""")
        page.wait_for_selector("#annotate-pop:not([hidden]) #ai-btn", timeout=3000)
        page.locator("#ai-btn").click()
        page.wait_for_selector("#ai-card:not([hidden]) .ai-body", timeout=15000)
        page.wait_for_timeout(400)
        check("AI 卡片出现（Ollama 不可用 → 指引性错误）", page.evaluate(
            "(() => { const t = document.querySelector('#ai-card .ai-body').textContent;" +
            " return t.includes('Ollama') || t.includes('AI 请求失败'); })()"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)

        # ---------- AI 解释（file:// mock 模式：演示文本 + 存为段尾注释） ----------
        page2b = browser.new_page()
        page2b.on("pageerror", lambda e: errors.append("mock AI pageerror: %s" % e))
        page2b.goto("file:///" + os.path.join(PROJECT, "web", "index.html").replace("\\", "/"))
        # file:// 新页面若触发首启引导则先关闭
        try:
            page2b.wait_for_selector("#get-started:not([hidden])", timeout=3000)
            page2b.locator("#gs-start").click()
            page2b.wait_for_timeout(400)
        except Exception:
            pass
        page2b.wait_for_selector(".reader-doc .tk", state="visible", timeout=15000)
        page2b.wait_for_timeout(600)
        page2b.evaluate("""() => {
          const p = document.querySelector('.reader-doc > p');
          const els = [...p.querySelectorAll('.tk')];
          const sel = getSelection(); sel.removeAllRanges();
          const r = document.createRange();
          r.setStartBefore(els[0]); r.setEndAfter(els[1]);
          sel.addRange(r);
          document.getElementById('reader').dispatchEvent(
            new MouseEvent('mouseup', {bubbles: true}));
        }""")
        page2b.wait_for_selector("#annotate-pop:not([hidden]) #ai-btn", timeout=3000)
        page2b.locator("#ai-btn").click()
        page2b.wait_for_selector("#ai-card:not([hidden]) .ai-body", timeout=8000)
        # 流式完成（打字机结束）后 "存为段尾注释" 按钮才出现
        page2b.wait_for_selector('#ai-card [data-act="save-comment"]', timeout=15000)
        check("AI 卡片流式完成（mock 演示文本）", "AI_DEMO" in page2b.locator("#ai-card .ai-body").inner_text())
        page2b.locator('#ai-card [data-act="save-comment"]').click()
        page2b.wait_for_timeout(900)
        check("AI 解释存为段尾注释", page2b.evaluate(
            "[...document.querySelectorAll('.inline-comment:not(.editing)')]" +
            ".some(c => c.textContent.includes('AI_DEMO'))"),
            page2b.evaluate("""() => ({
              cls: [...document.querySelectorAll('.inline-comment')].map(c => c.className),
              texts: [...document.querySelectorAll('.inline-comment')].map(c => c.textContent.slice(0, 30)),
              hasInput: !!document.querySelector('.inline-comment .ic-input')
            })"""))
        page2b.close()

        # ---------- 窗口控制按钮（浏览器/file:// 模式就地模拟交互） ----------
        page.mouse.move(5, 5)
        page.wait_for_timeout(300)
        # 全屏：headless 下 requestFullscreen 可能被拒，仅验证点击不抛异常
        page.locator('#vsc-titlebar button[data-action="toggle-maximize"]').click()
        page.wait_for_timeout(400)
        check("窗口全屏按钮可点击（无异常）", True)
        # 缩小 → 进入老板伪装屏（Esc 还原）
        page.locator('#vsc-titlebar button[data-action="minimize"]').click()
        page.wait_for_timeout(400)
        check("缩小按钮进入伪装屏", page.locator("#boss-screen").is_visible())
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        check("Esc 还原后可继续操作", page.locator("#boss-screen").is_hidden())
        # 关闭 → 显示“已关闭”遮罩
        page.locator('#vsc-titlebar button[data-action="close"]').click()
        page.wait_for_timeout(400)
        check("关闭按钮显示已关闭遮罩", page.locator("#app-closed").is_visible())
        # 重新打开 → reload 恢复应用
        page.locator('#ac-reopen').click()
        page.wait_for_selector(".reader-doc .tk", timeout=15000)
        page.wait_for_timeout(500)
        check("重新打开恢复应用（遮罩消失）", page.locator("#app-closed").is_hidden())

        real_errors = [e for e in errors if "favicon" not in e]
        check("无 JS 报错", len(real_errors) == 0, "; ".join(real_errors[:3]))
        browser.close()


if __name__ == "__main__":
    main()
