/* ============================================================
   flashcards.js — 闪卡模块（Jupyter Notebook 伪装）
   cell 折叠显示 vocab.check("词")；▶/空格翻面；1/2/3 评分；[N]=复习次数
   ============================================================ */
window.Flashcards = (function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var state = {
    lang: "en",
    limit: 20,
    cells: [],      // {card, st: 'pending'|'flipped'|'done'|'decor', n}
    remaining: 0,
    todayCount: 0,
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* ---------- 数据 ---------- */
  function open(lang) {
    state.lang = lang;
    return Api.call("get_settings").then(function (s) {
      state.limit = s.review_limit || 20;
      return Api.call("get_due_cards", lang, state.limit);
    }).then(function (res) {
      state.cells = (res.cards || []).map(function (c) { return { card: c, st: "pending", n: null }; });
      state.remaining = res.remaining || 0;
      state.todayCount = state.cells.length;
      render();
    });
  }

  function currentIndex() {
    for (var i = 0; i < state.cells.length; i++) {
      if (state.cells[i].st === "pending") return i;
    }
    return -1;
  }

  /* ---------- 渲染 ---------- */
  function render() {
    var nb = $("#notebook");
    var parts = [mdCell()];
    state.cells.forEach(function (cell, i) { parts.push(cellHtml(cell, i)); });
    // 队列完成 = 没有 pending 也没有未评分的翻面卡
    var hasFlipped = state.cells.some(function (c) { return c.st === "flipped"; });
    if (currentIndex() < 0 && !hasFlipped && state.cells.length) parts.push(doneCell());
    nb.innerHTML = parts.join("");
    scrollToCurrent();
  }

  function mdCell() {
    var langName = state.lang === "ko" ? "한국어 (TOPIK)" : "English (IELTS)";
    return '<div class="jp-md"><div class="jp-md-body">' +
      "<h1>Spaced Review Queue</h1>" +
      '<div class="jp-md-sub">' + esc(langName) + " · 本批 " + state.cells.length + " 张 · 剩余待复习 " + state.remaining +
      " · 评分：1 记住 / 2 模糊 / 3 忘记（空格翻面）</div>" +
      "</div></div>";
  }

  function cellHtml(cell, i) {
    var isCurrent = cell.st === "pending" && i === currentIndex();
    var cls = cell.st === "pending" ? "pending" : cell.st;
    var h = '<div class="jp-cell ' + cls + (isCurrent ? " active" : "") + '" data-i="' + i + '">';
    h += '<div class="jp-prompt">' + (cell.st === "pending" || cell.st === "decor" ? "[ ]:" : "In [" + cell.n + "]:") + "</div>";
    h += '<div class="jp-body">';
    h += '<div class="jp-input"><span>' +
      (cell.card
        ? '<span class="tok-kw">vocab</span>.check(<span class="tok-str">"' + esc(cell.card.word) + '"</span>)'
        : "") + "</span>";
    // 未执行的 cell 都可以单独运行（Jupyter 里 cell 本就可任意顺序执行）
    if (cell.st === "pending") h += '<button class="jp-run" title="Run (Space)">&#9654;</button>';
    h += "</div>";
    if (cell.st === "flipped" && cell.card) h += outputHtml(cell);
    h += "</div></div>";
    return h;
  }

  function outputHtml(cell) {
    var c = cell.card;
    var h = '<div class="jp-output"><div class="jp-out-prompt">Out[' + cell.n + "]:</div>";
    h += '<div class="jp-out-body">';
    h += '<div><span class="jp-src">' + (c.lang === "ko" ? "한국어" : "English") + "</span>" +
      '<span class="jp-word">' + esc(c.word) + "</span>" +
      (c.phonetic ? '<span class="jp-phon">' + esc(c.phonetic) + "</span>" : "") + "</div>";
    if (c.def_cn) h += '<div class="jp-def-cn">' + esc(c.def_cn) + "</div>";
    if (c.def_en) h += '<div class="jp-def-en">' + esc(c.def_en) + "</div>";
    if (c.examples && c.examples.length) {
      h += '<ul class="jp-ex">' + c.examples.map(function (e) { return "<li>" + esc(e) + "</li>"; }).join("") + "</ul>";
    }
    h += '<div class="jp-rate">评价：' +
      '<span class="rt" data-g="3"><kbd>1</kbd> 记住</span>' +
      '<span class="rt" data-g="2"><kbd>2</kbd> 模糊</span>' +
      '<span class="rt" data-g="1"><kbd>3</kbd> 忘记</span>' +
      '<span class="jp-edit-def" data-wid="' + c.word_id + '" title="补充/编辑释义">&#9998; 释义</span>' +
      '<span style="margin-left:auto">当前间隔 ' + (c.interval || 0) + " 天 · ease " + (c.ease || 2.5).toFixed(2) + "</span>" +
      "</div>";
    h += "</div></div>";
    return h;
  }

  function doneCell() {
    return '<div class="jp-cell done queue-done"><div class="jp-prompt">In [' + (state.todayCount + 1) + "]:</div>" +
      '<div class="jp-body"><div class="jp-input"><span><span class="tok-kw">print</span>(<span class="tok-str">"All caught up for today."</span>)</span></div>' +
      '<div class="jp-output"><div class="jp-out-prompt">Out[' + (state.todayCount + 1) + ']:</div>' +
      '<div class="jp-out-body"><div class="jp-print">今日队列已完成 · 剩余待复习 ' + state.remaining +
      " · 继续阅读收集新词，会自动进入本队列</div></div></div></div></div>";
  }

  function scrollToCurrent() {
    var key = currentIndex() + ":" + state.cells.length;
    if (key === state._scrollKey) return; // 翻面/评分不滚动，只有"当前卡切换"才滚
    state._scrollKey = key;
    var i = currentIndex();
    var target = i >= 0 ? $('#notebook .jp-cell[data-i="' + i + '"]') : $("#notebook .jp-cell.queue-done");
    if (target) target.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  /* ---------- 交互 ---------- */
  function runCell(i) {
    var cell = state.cells[i];
    if (!cell || cell.st !== "pending" || !cell.card) {
      if (!cell || !cell.card) toast("空 cell 无法执行");
      return;
    }
    // 同一时间只允许一张卡处于翻面态：翻新卡前把旧翻面卡回退为待复习
    // （否则旧卡变成"僵尸"，队列完成后还能再被评分，复习计划被二次改写）
    state.cells.forEach(function (c) {
      if (c.st === "flipped") { c.st = "pending"; c.n = null; }
    });
    // In/Out 编号与评分数字一致：取该卡上一次评分值（新卡为 1），
    // 评分完成后更新为本次评分值（评 3 显示 In[3]/Out[3]）
    cell.st = "flipped";
    cell.n = 4 - (cell.card.last_grade || 1); // 显示档位 = 4 − 内部值（内部 1=忘记 → 显示 3）
    render();
  }

  function runCurrent() {
    var i = currentIndex();
    if (i < 0) {
      toast("队列已空，先去阅读里标注几个词吧");
      return;
    }
    runCell(i);
  }

  /** 最近一次翻面的 cell（用户正在看的那张卡）。 */
  function lastFlippedIndex() {
    for (var i = state.cells.length - 1; i >= 0; i--) {
      if (state.cells[i].st === "flipped") return i;
    }
    return -1;
  }

  /**
   * 评分。idx 指定单元格（点击输出区按钮时传所在 cell）；
   * 未指定时评「最近翻面的卡」；没有翻面的卡则先翻第一张待复习的。
   */
  function grade(g, idx) {
    var i = (idx != null) ? idx : lastFlippedIndex();
    if (i < 0) { runCurrent(); return; }
    var cell = state.cells[i];
    if (!cell || !cell.card) return;
    if (cell.st !== "flipped") { runCurrent(); return; }
    cell.st = "done";
    cell.n = 4 - g; // 显示档位与按键一致：按 1(记住) → In[1]，按 3(忘记) → In[3]
    var wordId = cell.card.word_id;
    Api.call("grade_card", wordId, g, state.lang, state.limit).then(function (res) {
      state.batch = res.cards || [];
      state.remaining = res.remaining || 0;
      // 即时反馈：明确告知这张卡的下一次排期，避免误以为评分未生效
      var again = state.batch.filter(function (c) { return c.word_id === wordId; })[0];
      if (g === 1) toast("已标记忘记：稍后在队列末尾再出现");
      else if (g === 2) toast("已标记模糊：明天复习");
      else {
        var it = again ? Math.round(again.interval || 1) : 1;
        toast(it <= 1 ? "已标记记住：明天复习" : "已标记记住：" + it + " 天后复习");
      }
      if (window.Main && Main.refreshDueChip) Main.refreshDueChip(); // 状态栏待复习数同步
      if (g === 1) {
        var again = state.batch.filter(function (c) { return c.word_id === wordId; })[0];
        if (again) state.cells.push({ card: again, st: "pending", n: null });
      } else {
        var shown = state.cells.map(function (c) { return c.card ? c.card.word_id : -1; });
        var next = state.batch.filter(function (c) { return shown.indexOf(c.word_id) < 0; })[0];
        if (next) state.cells.push({ card: next, st: "pending", n: null });
      }
      render();
    });
  }

  function restartKernel() {
    toast("Kernel restarted — 重新拉取到期队列");
    open(state.lang);
  }

  /** 释义保存后同步刷新正在复习的卡（阅读区/面板保存释义时调用）。 */
  function updateCard(word) {
    if (!word) return;
    var changed = false;
    state.cells.forEach(function (c) {
      if (!c.card || c.card.word_id !== word.word_id) return;
      ["phonetic", "def_cn", "def_en", "examples", "known", "source"].forEach(function (k) {
        c.card[k] = word[k];
      });
      changed = true;
    });
    if (changed) render();
  }

  function showStats() {
    Api.call("get_stats", state.lang).then(function (s) {
      toast("待复习 " + s.due_today + " · 新词 " + s.new + " · 巩固中 " + s.learning +
        " · 复习中 " + s.review + " · 已标注 " + s.annotated + " · 词典 " + s.dict_words + " 词", 4200);
    });
  }

  /* ---------- 事件 ---------- */
  function bindEvents() {
    $("#notebook").addEventListener("click", function (e) {
      var runBtn = e.target.closest(".jp-run");
      if (runBtn) {
        runBtn.blur(); // 交出焦点，否则之后的空格/1/2/3 会被按钮焦点吞掉
        var cellEl = runBtn.closest(".jp-cell");
        if (cellEl) runCell(+cellEl.dataset.i);
        return;
      }
      var ed = e.target.closest(".jp-edit-def");
      if (ed) {
        e.stopPropagation(); // 防止 document 级“点外部关闭”立刻关掉编辑器
        var cell = state.cells[+ed.closest(".jp-cell").dataset.i];
        if (cell && cell.card && window.Reading && Reading.openDefinitionEditor) {
          // placeAbove: 编辑器向上展开，避免盖住下方的评分按钮
          Reading.openDefinitionEditor(cell.card, ed, { placeAbove: true });
        }
        return;
      }
      var rt = e.target.closest(".rt[data-g]");
      if (rt) {
        var rtCell = rt.closest(".jp-cell");
        grade(+rt.dataset.g, rtCell ? +rtCell.dataset.i : null);
      }
    });
    $("#jp-run").addEventListener("click", function (e) {
      e.currentTarget.blur();
      runCurrent();
    });
    $("#jp-restart").addEventListener("click", restartKernel);
    $("#jp-restart-run").addEventListener("click", function () { restartKernel(); });
    $("#jp-save").addEventListener("click", function () { toast("Notebook saved"); });
    $("#jp-stop").addEventListener("click", function () { toast("Kernel is idle — nothing to interrupt"); });
    $("#jp-add").addEventListener("click", function () {
      var i = currentIndex();
      state.cells.splice(i < 0 ? state.cells.length : i, 0, { card: null, st: "decor", n: null });
      render();
    });
    $("#jp-cut").addEventListener("click", function () { toast("Cell cut (demo)"); });
    $("#jp-copy").addEventListener("click", function () { toast("Cell copied (demo)"); });
    $("#jp-paste").addEventListener("click", function () { toast("Cell pasted (demo)"); });
    $("#jp-celltype").addEventListener("change", function (e) { toast("Cell type: " + e.target.value); });

    document.addEventListener("keydown", function (e) {
      if (document.body.dataset.mode !== "flashcards") return;
      var tag = (e.target.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || e.target.isContentEditable) return;
      // 释义编辑器打开时，焦点可能因点击按钮/渲染而落在 body 上；
      // 此时数字键必须留给输入框，不能触发评分。
      var card = document.getElementById("hover-card");
      if (card && !card.hidden && card.querySelector("#hc-cn")) return;
      if (e.code === "Space") {
        // 焦点在按钮上时让浏览器自己触发点击，避免双重翻面
        if (tag === "button" || tag === "a") return;
        e.preventDefault();
        // 有未评分的翻面卡：Space 不再翻下一张（否则旧卡变僵尸、评分对象混乱）
        if (lastFlippedIndex() >= 0) {
          toast("先给当前卡片评分：1 记住 / 2 模糊 / 3 忘记");
          return;
        }
        runCurrent();
      } else if (e.key === "1") { e.preventDefault(); grade(3); } // 1 = 记住
      else if (e.key === "2") { e.preventDefault(); grade(2); } // 2 = 模糊
      else if (e.key === "3") { e.preventDefault(); grade(1); } // 3 = 忘记
    });
  }

  function init() { bindEvents(); }

  return {
    init: init,
    open: open,
    runCurrent: runCurrent,
    grade: grade,
    updateCard: updateCard,
    showStats: showStats,
  };
})();
