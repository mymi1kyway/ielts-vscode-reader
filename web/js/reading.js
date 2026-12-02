/* ============================================================
   reading.js — 阅读模块（VS Code Markdown 预览伪装）
   选词/悬停 → 标注 → 红色波浪线；悬浮卡片查词；PROBLEMS 面板汇总
   ============================================================ */
window.Reading = (function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var state = {
    article: null,
    annotations: [],
    baseMap: {},      // surface/lemma -> word_id
    highlights: [],   // 划线 {id, para, start, len, color, note}
    comments: [],     // 段尾 // 注释 {id, para, note}
    blocksText: [],   // 渲染块纯文本（NOTES 面板反查划线原文用）
    pendingRanges: [],// 选区解析出的待划线区间
    lastHlColor: "yellow",
    undoStack: [],    // 添加类操作栈（Ctrl+Z 撤销划线/注释）
    hoverTimer: null,
    hoverSpan: null,
    suppressLeave: false, // 内容替换导致的"假 mouseleave"抑制标记
    placeholderBox: null, // 兼容保留（常显模式已无临时占位框）
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* ---------- 文章渲染 ---------- */
  var PUNCT = ".,?!…\"'‘’()[]{}<>:;~";
  var PUNCT_RE = new RegExp("^[" + PUNCT.replace(/[-\]\\]/g, "\\$&") + "]+");
  var PUNCT_TAIL_RE = new RegExp("[" + PUNCT.replace(/[-\]\\]/g, "\\$&") + "]+$");

  /* tokenize [from, to) 区间；越界词截断到边界（高亮边界在词中间时的降级） */
  function tokenize(text, lang, from, to) {
    var re = lang === "ko" ? /[^\s]+/g : /[A-Za-z][A-Za-z'’-]*/g;
    re.lastIndex = from;
    var out = "", last = from, m;
    while ((m = re.exec(text)) !== null) {
      if (m.index >= to) break;
      var tok = m[0], start = m.index, end = Math.min(start + tok.length, to);
      tok = text.slice(start, end);
      var pre = (PUNCT_RE.exec(tok) || [""])[0];
      var post = (PUNCT_TAIL_RE.exec(tok) || [""])[0];
      var word = tok.slice(pre.length, tok.length - post.length);
      out += esc(text.slice(last, start));
      if (word) {
        out += esc(pre) + '<span class="tk" data-w="' + esc(word) + '">' + esc(word) + "</span>" + esc(post);
      } else {
        out += esc(tok);
      }
      last = end;
      if (end >= to) break;
    }
    out += esc(text.slice(last, to));
    return out; // 段内换行交由 CSS pre-wrap 呈现，保证 textContent 与源文本偏移一致（划线锚定依赖）
  }

  /* inline：先按划线区间切分，区间外套 .hl 荧光 span，内部照常 tokenize */
  function inline(text, lang, hls) {
    var out = "", last = 0;
    (hls || []).slice().sort(function (x, y) { return x.start - y.start; }).forEach(function (h) {
      var s = Math.max(h.start, 0), e = Math.min(h.start + h.len, text.length);
      if (s >= e || s < last) return;
      out += tokenize(text, lang, last, s);
      out += '<span class="hl hl-' + h.color + '"' + (h.id ? ' data-hid="' + h.id + '"' : "") + ">" +
        tokenize(text, lang, s, e) + "</span>";
      last = e;
    });
    out += tokenize(text, lang, last, text.length);
    return out;
  }

  function renderArticle(a) {
    state.curPara = null; // 旧段落节点已被替换
    state.blocksText = [];
    var hls = state.highlights || [];
    var cmts = state.comments || [];
    var blocks = a.text.split(/\n{2,}/), html = "", bi = -1;
    blocks.forEach(function (b) {
      b = b.trim();
      if (!b) return;
      bi += 1;
      var blockText = b;
      var mine = hls.filter(function (h) { return h.para === bi; });
      var hasNote = mine.some(function (h) { return h.note; });
      var noteColor = (mine.filter(function (h) { return h.note; })[0] || {}).color;
      var m = /^(#{1,4})\s+(.*)$/.exec(b);
      // 段尾 // 注释（VS Code 行注释式）：紧跟块输出为兄弟行，不进块文本，
      // 保证划线锚定偏移不受注释影响
      var cmtHtml = (cmts.filter(function (c) { return c.para === bi; })).map(function (c) {
        return '<span class="inline-comment" data-cid="' + c.id + '"><span class="ic-slash">//</span> ' +
          esc(c.note) + '<button class="ic-del" title="删除注释">&#10005;</button></span>';
      }).join("");
      if (m) {
        blockText = m[2];
        var lvl = m[1].length;
        html += '<h' + lvl + ' data-bi="' + bi + '">' + inline(m[2], a.lang, mine) + "</h" + lvl + ">" + cmtHtml;
      } else {
        html += '<p data-bi="' + bi + '"' +
          (hasNote ? ' class="has-note" data-note-color="' + noteColor + '"' : "") +
          ">" + inline(b, a.lang, mine) + "</p>" + cmtHtml;
      }
      // 标题与段落都必须入缓存：blocksText 的索引 = data-bi，
      // 漏 push 会使后续所有块的选区/笔记反查错位一段（曾致 AI 解释错段）
      state.blocksText.push(blockText);
    });
    $("#reader").innerHTML = '<div class="reader-doc">' + html + "</div>";
    renderDiscoverTip(); // A-P0-05 就地发现提示（首次标注后自动移除）
  }

  function renderTabs() {
    var a = state.article;
    var html = '<div class="editor-tab active"><svg class="ti-icon" width="13" height="13" viewBox="0 0 24 24"><path fill="#519aba" d="M3 3h18v18H3z M6 8h12M6 12h12M6 16h8"/></svg>' +
      esc(a ? a.filename : "untitled") + '<span class="tab-close">&#10005;</span></div>' +
      '<div class="editor-tab"><svg class="ti-icon" width="13" height="13" viewBox="0 0 24 24"><path fill="#519aba" d="M3 3h18v18H3z M6 8h12M6 12h12M6 16h8"/></svg>README.md</div>' +
      '<div class="editor-tab"><svg class="ti-icon" width="13" height="13" viewBox="0 0 24 24"><path fill="#cbcb41" d="M3 3h18v18H3z M6 8h12M6 12h12M6 16h8"/></svg>package.json</div>';
    $("#editor-tabs").innerHTML = html;
  }

  function renderBreadcrumbs() {
    var a = state.article;
    if (!a) return;
    var dir = a.lang === "ko" ? "korean" : "ielts";
    $("#breadcrumbs").innerHTML =
      '<span>stealth-prep</span><span class="bc-sep">›</span><span>' + dir + '</span><span class="bc-sep">›</span><span class="bc-cur">' + esc(a.filename) + "</span>";
    $("#tb-title").textContent = a.filename + " — stealth-prep";
  }

  /* ---------- 打开文章 ---------- */
  function openArticle(id) {
    // 用户点开文章 = 离开引导页
    if (window.__closeGetStarted) window.__closeGetStarted();
    hideHover();
    hideAnnotatePop();
    removePlaceholder();
    hideAiCard(); // 切文章：旧文章的 AI 解释随之关闭，防止结果错位
    state.aiReqSeq = (state.aiReqSeq || 0) + 1; // 作废进行中的 AI 请求
    return Api.call("get_article", id).then(function (a) {
      if (!a) return;
      state.article = a;
      state.highlights = [];
      state.comments = [];
      state.awlMap = {};
      state.undoStack = []; // 切文章清空撤销栈
      renderTabs();
      renderBreadcrumbs();
      // 划线/注释/学术词三类数据全部就绪后一次性渲染正文：
      // 避免各异步分支分别重建 DOM，与用户交互产生 "not attached" 竞态
      return Promise.all([
        Api.call("get_highlights", a.id),
        Api.call("get_comments", a.id),
        Api.call("get_awl_surfaces", a.id),
      ]).then(function (res) {
        state.highlights = res[0] || [];
        state.comments = res[1] || [];
        state.awlMap = {};
        ((res[2] && res[2].surfaces) || []).forEach(function (s) {
          state.awlMap[s.toLowerCase()] = 1;
        });
        renderArticle(a);
        layoutMarginNotes(); // 批注框挂固定层，切文章必须显式重建（清旧文章框、画新划线框）
        renderNotes();
        updateNotesCount();
        return refreshAnnotations().then(function () {
          Api.call("set_setting", "last_article_id", a.id);
        });
      });
    });
  }

  function refreshAnnotations() {
    if (!state.article) return Promise.resolve();
    return Api.call("get_annotations", state.article.id).then(function (list) {
      state.annotations = list || [];
      applyAnnotations();
      renderProblems();
      updateCounts();
    });
  }

  /* ---------- 标注下划线与着色 ----------
     ann:      已标注且已有释义、未掌握 → 红波浪线 + 橙色文字（VS Code error 级）
     pending:  已标注但还没有释义 → 黄波浪线（warning 级）
     mastered: SM-2 已进入 review 状态 → 淡化灰（视觉减负）
     awl:      学术词 → 淡蓝点下划线（提示重点词） */
  function applyAnnotations() {
    var reader = $("#reader");
    $$(".tk.ann, .tk.awl", reader).forEach(function (s) {
      s.classList.remove("ann", "pending", "mastered", "awl");
      delete s.dataset.wid;
    });
    state.baseMap = {};
    state.metaMap = {};
    state.annotations.forEach(function (a) {
      state.baseMap[a.word] = a.word_id;
      state.metaMap[a.word_id] = a;
      (a.surfaces || []).forEach(function (s) { state.baseMap[s] = a.word_id; });
    });
    $$(".tk", reader).forEach(function (sp) {
      var wid = state.baseMap[sp.dataset.w];
      if (wid != null) {
        sp.classList.add("ann");
        sp.dataset.wid = wid;
        var meta = state.metaMap[wid];
        if (meta) {
          if (meta.state === "review") sp.classList.add("mastered");
          else if (!meta.known) sp.classList.add("pending");
        }
      } else if (state.awlMap && state.awlMap[String(sp.dataset.w).toLowerCase()]) {
        sp.classList.add("awl");
      }
    });
  }

  function annotate(surface, count) {
    surface = (surface || "").trim();
    if (!surface || !state.article) return Promise.resolve();
    var n = count || $$('.tk[data-w="' + surface.replace(/"/g, '\\"') + '"]', $("#reader")).length || 1;
    return Api.call("annotate", state.article.id, surface, state.article.lang, n).then(function (res) {
      if (res && res.ok) {
        return refreshAnnotations().then(function () {
          toast('已标注 “' + surface + '”，已加入闪卡复习队列');
        });
      }
    });
  }

  function unannotate(wordId) {
    return Api.call("unannotate", state.article.id, wordId).then(refreshAnnotations);
  }

  /* ---------- 划线标注（荧光高亮 + 笔记） ----------
     锚定：段落序号(data-bi) + 块内纯文本偏移。文章只读，不会漂移。
     选区跨块时自动按块拆分，每块一条记录。 */
  function selectionToRanges() {
    var sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return [];
    var range = sel.getRangeAt(0);
    var reader = $("#reader");
    if (!reader.contains(range.startContainer) && !reader.contains(range.endContainer)) return [];
    var out = [];
    $$(".reader-doc > p, .reader-doc > h1, .reader-doc > h2, .reader-doc > h3, .reader-doc > h4", reader)
      .forEach(function (el) {
        if (!range.intersectsNode(el)) return;
        var r = blockRangeToOffset(range, el);
        if (r && r.len > 0) out.push({ bi: +el.dataset.bi, start: r.start, len: r.len });
      });
    return out;
  }

  function blockRangeToOffset(range, el) {
    /* 物理测量法：从块头到选区起/终点的文本长度 = 块内偏移。
       不做任何节点比较——comparePoint/compareBoundaryPoints 的"前/后"语义
       在不同实现里方向不一致（实测 Edge/Chromium 与规范描述相反），
       曾导致跨词划线全部错位、从块边界开始的选区完全无反应。 */
    function probe(endContainer, endOffset) {
      var r = document.createRange();
      r.selectNodeContents(el);
      try {
        r.setEnd(endContainer, endOffset);
      } catch (e) {
        return null;
      }
      return r.toString().length;
    }
    var full = el.textContent.length;
    var start = probe(range.startContainer, range.startOffset);
    var end = probe(range.endContainer, range.endOffset);
    if (start === null || end === null) return null;
    if (start > full) start = full; // 选区起点在块之前：从块头起划
    if (end > full) end = full;     // 选区终点在块之后：划到块尾（跨块拆分）
    if (end <= start) return null;
    return { start: start, len: end - start };
  }

  /* 色条点击 = toggle：当前选区已有同色同位置划线（跨块拆成的多条算一组，
     带笔记的不参与以免误删）→ 一次全部移除；否则添加。气泡保持打开，
     连续点击在同一选区上反复切换。 */
  function applyPendingHighlight(color, note, cb) {
    var rs = state.pendingRanges, art = state.article;
    if (!rs || !rs.length || !art) { hideAnnotatePop(); return; }
    removeDiscoverTip(); // 用户完成首次标注：就地提示退场

    var matches = [];
    rs.forEach(function (r) {
      (state.highlights || []).forEach(function (h) {
        if (h.color === color && !h.note && h.para === r.bi &&
            h.start === r.start && h.len === r.len) {
          matches.push(h);
        }
      });
    });
    if (matches.length && cb === undefined) {
      state.undoStack.push({
        type: "hl_del", articleId: art.id,
        items: matches.map(function (h) {
          return { para: h.para, start: h.start, len: h.len, color: h.color, note: h.note };
        }),
      });
      if (state.undoStack.length > 50) state.undoStack.shift();
      Promise.all(matches.map(function (h) { return Api.call("delete_highlight", h.id); }))
        .then(function () {
          toast("已移除划线");
          refreshHighlights().then(showPopAtCachedRect);
        });
      return;
    }

    window.getSelection().removeAllRanges();
    if (cb !== undefined) hideAnnotatePop(); // 划线+笔记流程：关闭气泡改走批注框输入
    Promise.all(rs.map(function (r) {
      return Api.call("add_highlight", art.id, r.bi, r.start, r.len, color, note)
        .catch(function () { return { ok: false }; });
    })).then(function (results) {
      if (results.some(function (r) { return r && r.error === "overlap"; })) {
        toast("部分选区与已有划线重叠，已跳过");
      }
      state.lastHlColor = color;
      var newIds = results.filter(function (r) { return r && r.ok && r.id; }).map(function (r) { return r.id; });
      if (newIds.length) {
        state.undoStack.push({ type: "hl", ids: newIds }); // 可 Ctrl+Z 撤销
        if (state.undoStack.length > 50) state.undoStack.shift();
      }
      refreshHighlights().then(function () {
        if (cb) { cb(newIds); return; }
        showPopAtCachedRect(); // 气泡保持打开：再点同色即移除（toggle）
      });
    });
  }

  /* 划线后 DOM 重建，用缓存的选区位置重显气泡（toggle 依赖气泡保持打开） */
  function showPopAtCachedRect() {
    if (!state.popRect || !(state.pendingRanges || []).length) return;
    var text = state.popText || "";
    var isPhrase = (state.pendingRanges || []).length > 1 ||
      text.split(/\s+/).length > 1 || text.length > 40;
    showAnnotatePop(text, state.popRect, isPhrase);
  }

  /* Ctrl+Z 撤销最近一次添加（划线 / 段尾注释）/ 恢复被 toggle 移除的划线 */
  function undoLast() {
    var op = state.undoStack.pop();
    if (!op) { toast("没有可撤销的操作"); return; }
    if (op.type === "hl") {
      Promise.all(op.ids.map(function (id) { return Api.call("delete_highlight", id); }))
        .then(function () { toast("已撤销划线"); refreshHighlights(); });
    } else if (op.type === "comment") {
      Api.call("delete_comment", op.id).then(function () {
        toast("已撤销注释"); refreshComments();
      });
    } else if (op.type === "hl_del") {
      Promise.all(op.items.map(function (it) {
        return Api.call("add_highlight", op.articleId, it.para, it.start, it.len, it.color, it.note);
      })).then(function () { toast("已恢复划线"); refreshHighlights(); });
    }
  }

  /* 常显模式：所有划线的批注框由 layoutMarginNotes 常驻渲染，
     无需"划线后临时弹出占位框"逻辑（showPlaceholderFor 已移除）。 */

  function refreshHighlights() {
    if (!state.article) return Promise.resolve();
    return Api.call("get_highlights", state.article.id).then(function (list) {
      state.highlights = list || [];
      rerenderPreservingScroll();
      renderNotes();
      updateNotesCount();
    });
  }

  function rerenderPreservingScroll() {
    var top = $("#reader").scrollTop;
    renderArticle(state.article);
    $("#reader").scrollTop = top;
    applyAnnotations(); // 重建 DOM 会抹掉波浪线/awl class，必须重刷
    layoutMarginNotes(); // 右侧批注框同样需要重建
  }

  /* ---------- 右侧批注栏（Word 页边批注式，替代弹窗） ----------
     有笔记的划线：常驻批注框，跟随对应段落垂直对齐（renderArticle 后 layoutMarginNotes 定位）；
     无笔记的划线：hover 时显示虚线占位框，可就地添加笔记。 */
  function buildNoteBox(h, placeholder) {
    var box = document.createElement("div");
    box.className = "margin-note mn-" + h.color + (placeholder ? " placeholder" : "");
    box.dataset.hid = h.id;
    box.innerHTML = '<span class="mn-bar"></span>' +
      (placeholder ? '<div class="mn-empty">＋ 添加笔记</div>'
                   : '<div class="mn-text">' + esc(h.note) + "</div>") +
      '<div class="mn-actions">' +
        '<button class="mn-btn" data-act="edit-note" title="编辑笔记">&#9998; 编辑</button>' +
        '<button class="mn-btn" data-act="del-hl" title="删除划线">&#10005; 删除</button>' +
      "</div>";
    return box;
  }

  /* ---------- 右侧批注栏（视口固定层） ----------
     框挂 #margin-layer（position:fixed），滚动文章时框通过纯算术同步位置：
     top = clamp(划线文档坐标 − 滚动量, 栏边界)，划线滚出视口时框吸附栏边仍可见。
     布局坐标只在 rerender/resize/字号变化时重算，滚动零 DOM 读取。 */
  function ensureMarginLayer() {
    var layer = document.getElementById("margin-layer");
    if (!layer) {
      layer = document.createElement("div");
      layer.id = "margin-layer";
      document.body.appendChild(layer);
    }
    return layer;
  }

  function marginBarLeft() {
    var doc = $(".reader-doc");
    if (!doc) return window.innerWidth - 260;
    var p = doc.querySelector(".reader-doc > p");
    var dRect = doc.getBoundingClientRect();
    var pRect = (p || doc).getBoundingClientRect();
    return Math.round(pRect.right + 26);
  }

  function layoutMarginNotes() {
    var doc = $(".reader-doc");
    var reader = $("#reader");
    if (!doc || !state.article || !reader) return;
    var layer = ensureMarginLayer();
    $$(".margin-note", layer).forEach(function (n) { n.remove(); });
    var list = (state.highlights || []).filter(function (h) { return h.note; });
    doc.classList.toggle("has-margin", list.length > 0);
    // 几何基准取 reader 实际边界（底部面板开合会压缩阅读区，window.innerHeight 不准确）
    var rRect = reader.getBoundingClientRect();
    state.marginGeo = {
      top: rRect.top + 8,
      bottom: rRect.bottom - 12,
      left: marginBarLeft(),
    };
    var st = reader.scrollTop;
    var items = [];
    list.forEach(function (h) {
      var hl = doc.querySelector('.hl[data-hid="' + h.id + '"]');
      if (!hl) return;
      var hRect = hl.getBoundingClientRect();
      items.push({ h: h, hl: hl, docTop: (hRect.top - rRect.top) + st });
    });
    items.sort(function (a, b) { return a.docTop - b.docTop; }); // 按文档位置排序
    var lastBottom = -1e9;
    state.marginBoxes = [];
    items.forEach(function (it) {
      var box = buildNoteBox(it.h, false); // 只有写了笔记的划线出常驻框
      layer.appendChild(box);
      box.style.left = state.marginGeo.left + "px";
      var topDoc = Math.max(it.docTop, lastBottom + 6); // 文档系防叠顺延
      lastBottom = topDoc + box.offsetHeight + 8;
      state.marginBoxes.push({ el: box, docTop: topDoc, hgt: box.offsetHeight });
    });
    updateMarginPositions();
  }

  /* 滚动同步（rAF 节流）：批量读实时高度后再写位置（读写分离防布局抖动）。
     实时高度很关键：字体加载后框会变高，缓存高度会导致顺延不足而交叠。
     边界用 marginGeo（reader 实际视口边界），面板开合由 ResizeObserver 触发重排。 */
  function updateMarginPositions() {
    var reader = $("#reader");
    if (!reader || !state.marginBoxes || !state.marginGeo) return;
    var st = reader.scrollTop;
    var geo = state.marginGeo;
    var boxes = state.marginBoxes;
    boxes.forEach(function (b) { b.hgt = b.el.offsetHeight; }); // 实时高度
    var prevBottom = geo.top - 6;
    boxes.forEach(function (b) {
      var vp = geo.top + (b.docTop - st); // reader 视口偏移 + 文档内偏移
      vp = Math.max(vp, geo.top);
      vp = Math.min(vp, geo.bottom - b.hgt); // 划线滚出视口 → 框吸附栏边保持可见
      if (vp < prevBottom + 6) vp = prevBottom + 6; // 保持上下顺序不叠
      prevBottom = vp + b.hgt;
      b.el.style.top = Math.round(vp) + "px";
    });
  }

  function removePlaceholder() {
    if (state.placeholderBox) {
      state.placeholderBox.remove();
      state.placeholderBox = null;
    }
  }

  /* hover 无笔记划线：临时占位框（3s 自动收起，指针在框上则保留）。
     注意：划线后气泡保持打开（toggle 交互），占位框在右侧栏与气泡并存，不加互斥。 */
  function showHlPlaceholder(hl) {
    var hid = +hl.dataset.hid;
    var h = (state.highlights || []).filter(function (x) { return x.id === hid; })[0];
    if (!h || h.note) return; // 有笔记的已有常驻框
    removePlaceholder();
    var layer = ensureMarginLayer();
    var box = buildNoteBox(h, true);
    layer.appendChild(box);
    box.style.left = marginBarLeft() + "px";
    var hRect = hl.getBoundingClientRect();
    var top = Math.max(70, Math.min(hRect.top, window.innerHeight - box.offsetHeight - 12));
    box.style.top = Math.round(top) + "px";
    state.placeholderBox = box;
    clearTimeout(state.hlTimer);
    state.hlTimer = setTimeout(function () {
      var ph = state.placeholderBox;
      if (!ph || ph.matches(":hover")) return;
      removePlaceholder();
    }, 3000);
  }

  /* hover 划线：右侧对应批注框高亮（常显模式的定位提示） */
  function highlightNoteBox(hl, on) {
    var box = document.querySelector('.margin-note[data-hid="' + hl.dataset.hid + '"]');
    if (box) box.classList.toggle("mn-hover", !!on);
  }

  function openNoteEditor(hid) {
    startNoteInputInBox(hid); // 直接在批注框内写入（无弹窗）
  }

  /* 在右侧批注框内就地编辑笔记：无框则造框（placeholder 形态） */
  function startNoteInputInBox(hid) {
    var hl = document.querySelector('.hl[data-hid="' + hid + '"]');
    if (!hl) return;
    var box = document.querySelector('.margin-note[data-hid="' + hid + '"]');
    if (!box) return; // 常显模式：所有划线的框由 layoutMarginNotes 常驻渲染
    var h = (state.highlights || []).filter(function (x) { return x.id === hid; })[0];
    var body = box.querySelector(".mn-text") || box.querySelector(".mn-empty");
    if (!body) return;
    var input = document.createElement("input");
    input.className = "mn-input";
    input.value = h ? (h.note || "") : "";
    input.placeholder = "笔记，Enter 保存";
    body.replaceWith(input);
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    var saved = false;
    function commit() {
      if (saved) return;
      saved = true;
      var v = input.value.trim();
      Api.call("update_highlight", hid, null, v).then(refreshHighlights);
    }
    input.addEventListener("keydown", function (e) {
      e.stopPropagation();
      if (e.key === "Enter") { e.preventDefault(); commit(); }
      else if (e.key === "Escape") { saved = true; refreshHighlights(); }
    });
    input.addEventListener("blur", function () {
      setTimeout(function () { if (!saved && input.isConnected) commit(); }, 60);
    });
  }

  /* ---------- 段尾 // 注释（VS Code 行注释式，inline 直接写入，无弹窗） ---------- */
  function cancelInlineComment() {
    var ed = $(".inline-comment.editing");
    if (ed) ed.remove();
  }

  /* 在块 blockEl 末尾打开注释编辑：comment 为 null 时新建 */
  function startInlineComment(blockEl, cmt) {
    if (!blockEl || !state.article) return;
    cancelInlineComment();
    hideParaAddBtn();
    var span = document.createElement("span");
    span.className = "inline-comment editing";
    span.innerHTML = '<span class="ic-slash">//</span> <input class="ic-input" spellcheck="false" placeholder="注释，Enter 保存 / Esc 取消">';
    var input = span.querySelector(".ic-input");
    if (cmt) {
      span.dataset.cid = cmt.id;
      input.value = cmt.note;
    }
    blockEl.after(span);
    input.focus();
    var saved = false;
    function commit() {
      if (saved) return;
      saved = true;
      var v = input.value.trim();
      var cid = span.dataset.cid ? +span.dataset.cid : null;
      if (!v && !cid) { span.remove(); return; }        // 新建空值 = 取消
      if (!v && cid) {                                   // 编辑清空 = 删除注释
        span.remove();
        Api.call("delete_comment", cid).then(refreshComments);
        return;
      }
      var req = cid ? Api.call("update_comment", cid, v)
                    : Api.call("add_comment", state.article.id, +blockEl.dataset.bi, v);
      if (!cid) {
        req = req.then(function (res) {
          if (res && res.ok && res.id) {
            state.undoStack.push({ type: "comment", id: res.id }); // 可 Ctrl+Z 撤销
          }
          return res;
        });
      }
      req.then(refreshComments);
    }
    input.addEventListener("keydown", function (e) {
      e.stopPropagation(); // 输入时不触发全局快捷键
      if (e.key === "Enter") { e.preventDefault(); commit(); }
      else if (e.key === "Escape") { saved = true; span.remove(); }
    });
    input.addEventListener("blur", function () {
      setTimeout(function () { if (!saved && span.isConnected) commit(); }, 60);
    });
  }

  function refreshComments() {
    if (!state.article) return Promise.resolve();
    return Api.call("get_comments", state.article.id).then(function (list) {
      state.comments = list || [];
      rerenderPreservingScroll();
      renderNotes();
      updateNotesCount();
    });
  }

  function updateNotesCount() {
    var em = $("#notes-count");
    if (em) em.textContent = String((state.comments || []).length +
      (state.highlights || []).filter(function (h) { return h.note; }).length);
  }

  /* 段尾浮动 ＋ 号（hover 段落时出现，点击追加注释） */
  function hideParaAddBtn() {
    if (state.curAddBtn) { state.curAddBtn.remove(); state.curAddBtn = null; }
  }

  function showParaAddBtn(p) {
    if (state.curAddBtn && state.curAddBtn._p === p) return;
    hideParaAddBtn();
    var doc = $(".reader-doc");
    if (!doc) return;
    var btn = document.createElement("button");
    btn.className = "ic-add";
    btn.title = "添加 // 注释 (Ctrl+/)";
    btn.textContent = "＋";
    var r = document.createRange();
    r.selectNodeContents(p);
    var rect = r.getBoundingClientRect();
    var dRect = doc.getBoundingClientRect();
    btn.style.left = (rect.right - dRect.left + 8) + "px";
    btn.style.top = (rect.bottom - dRect.top - 22) + "px";
    btn._p = p;
    doc.appendChild(btn);
    state.curAddBtn = btn;
  }

  /* ---------- AI 解释卡片（Ollama 本地模型） ---------- */
  function hideAiCard() {
    clearInterval(state.aiPoll);
    state.aiPoll = null;
    $("#ai-card").hidden = true;
  }

  function positionAiCard(anchorRect) {
    var card = $("#ai-card");
    card.hidden = false;
    var cw = card.offsetWidth, ch = card.offsetHeight;
    var left = Math.max(8, Math.min(window.innerWidth - cw - 8, anchorRect.left));
    var top = anchorRect.bottom + 8;
    if (top + ch > window.innerHeight - 8) top = Math.max(8, anchorRect.top - ch - 8);
    card.style.left = left + "px";
    card.style.top = top + "px";
  }

  function askAi(text, bi) {
    // 新请求作废旧请求：token 递增，旧 poll/完成回调发现 token 过期即丢弃
    // （否则 AI 生成期间改选文字，旧结果弹出后与当前划线"不匹配"）
    state.aiReqSeq = (state.aiReqSeq || 0) + 1;
    var token = state.aiReqSeq;
    state.aiText = text;
    state.aiBi = bi;
    hideAiCard();
    var card = $("#ai-card");
    var rect = state.popRect || { left: 100, right: 400, top: 200, bottom: 260 };
    card.innerHTML =
      '<div class="ai-head"><span class="ai-badge">AI</span>' +
        '<span class="ai-title">' + esc(text.slice(0, 60)) + "</span>" +
        '<button class="ai-close" title="关闭">&#10005;</button></div>' +
      '<div class="ai-body ai-loading"><span class="ai-live"></span><span class="ai-cursor">▊</span></div>' +
      '<div class="ai-foot" hidden></div>';
    positionAiCard(rect);
    clearInterval(state.aiPoll);
    Api.call("ai_explain_start", text, bi, state.article.id).then(function (r) {
      if (token !== state.aiReqSeq) return; // 已有更新请求，丢弃
      if (r.done) { // 缓存命中 / 参数错误：一次性完成
        renderAiCard(text, rect, r.error
          ? { ok: false, error: r.error }
          : { ok: true, text: r.text, cached: !!r.cached });
        return;
      }
      state.aiJob = r.job_id;
      state.aiPoll = setInterval(function () {
        if (token !== state.aiReqSeq) { clearInterval(state.aiPoll); return; }
        Api.call("ai_explain_poll", state.aiJob).then(function (p) {
          if (token !== state.aiReqSeq) { clearInterval(state.aiPoll); return; }
          var live = card.querySelector(".ai-live");
          if (p.text && live) live.textContent = p.text; // 打字机实时追加
          if (p.done) {
            clearInterval(state.aiPoll);
            state.aiPoll = null;
            renderAiCard(text, rect, p.error
              ? { ok: false, error: p.error }
              : { ok: true, text: p.text, cached: false });
          }
        });
      }, 250);
    });
  }

  function renderAiCard(text, rect, res) {
    var card = $("#ai-card");
    if (!res || !res.ok) {
      card.innerHTML =
        '<div class="ai-head"><span class="ai-badge">AI</span>' +
          '<span class="ai-title">' + esc(text.slice(0, 60)) + "</span>" +
          '<button class="ai-close" title="关闭">&#10005;</button></div>' +
        '<div class="ai-body ai-err">' + esc((res && res.error) || "AI 请求失败") + "</div>";
      positionAiCard(rect);
      return;
    }
    state.aiText = res.text; // 「存为段尾注释」保存的是 AI 解释文本，不是选区原句
    var body = res.text.split(/\n+/).map(function (line) {
      return line.trim() ? '<div class="ai-line">' + esc(line) + "</div>" : "";
    }).join("");
    card.innerHTML =
      '<div class="ai-head"><span class="ai-badge">AI</span>' +
        '<span class="ai-title">' + esc(text.slice(0, 60)) + "</span>" +
        '<button class="ai-close" title="关闭">&#10005;</button></div>' +
      '<div class="ai-body">' + body + "</div>" +
      '<div class="ai-foot">' +
        (res.cached ? '<span class="ai-cached">cached</span>' : "") +
        '<button class="hc-btn" data-act="save-comment">存为段尾注释</button>' +
      "</div>";
    positionAiCard(rect);
  }

  /* ---------- NOTES 面板（段尾注释 + 划线笔记统一管理） ---------- */
  function renderNotes() {
    var box = $("#notes-list");
    if (!box) return;
    var rows = [];
    (state.comments || []).forEach(function (c) {
      rows.push({
        kind: "comment", id: c.id, para: c.para, note: c.note,
        text: ((state.blocksText || [])[c.para] || ""), color: null,
      });
    });
    (state.highlights || []).forEach(function (h) {
      if (!h.note) return; // 无笔记的纯划线不进面板
      rows.push({
        kind: "hl", id: h.id, para: h.para, note: h.note, color: h.color,
        text: ((state.blocksText || [])[h.para] || "").substr(h.start, h.len),
      });
    });
    if (!rows.length) {
      box.innerHTML = '<div class="pane-empty">No notes yet. Select text to highlight, or press Ctrl+/ to comment on a paragraph.</div>';
      return;
    }
    rows.sort(function (a, b) { return a.para - b.para || (a.kind > b.kind ? 1 : -1); });
    box.innerHTML = rows.map(function (r) {
      var icon = r.kind === "comment"
        ? '<span class="note-slash">//</span>'
        : '<span class="note-dot dot-' + r.color + '"></span>';
      return '<div class="note-row" data-kind="' + r.kind + '" data-id="' + r.id + '">' +
        icon +
        '<span class="note-body"><span class="note-text">' + esc(r.text) + "</span>" +
        (r.note ? '<span class="note-cmt">// ' + esc(r.note) + "</span>" : "") +
        "</span>" +
        '<button class="note-del" data-del="' + r.id + '" data-kind="' + r.kind + '" title="删除">&#10005;</button>' +
        "</div>";
    }).join("");
  }

  function jumpToNote(kind, id) {
    var sel = kind === "comment" ? '.inline-comment[data-cid="' + id + '"]' : '.hl[data-hid="' + id + '"]';
    var el = document.querySelector(sel);
    if (!el) return;
    el.scrollIntoView({ block: "center" });
    el.classList.add("flash");
    setTimeout(function () { el.classList.remove("flash"); }, 1200);
    var box = document.querySelector('.margin-note[data-hid="' + id + '"]');
    if (box) {
      box.classList.add("flash");
      setTimeout(function () { box.classList.remove("flash"); }, 1200);
    }
  }

  /* ---------- PROBLEMS 面板 ---------- */
  /* A-P0-05 核心操作就地可发现：示范高亮词 + 一行提示（首次标注后移除，不落库） */
  function renderDiscoverTip() {
    var doc = $(".reader-doc");
    if (!doc || !state.article) return;
    // 已有标注/划线 → 用户已上手，不再提示
    if ((state.highlights || []).length || (state.annotations || []).length) return;
    if ($(".discover-tip")) return;
    // 示范词：第一段第一个 ≥4 字母的词元（避开 The 等短词）
    var demo = null;
    for (var i = 0; i < doc.children.length && !demo; i++) {
      var el = doc.children[i];
      if (el.tagName !== "P" && el.tagName !== "H1" && el.tagName !== "H2") continue;
      var tks = el.querySelectorAll(".tk");
      for (var j = 0; j < tks.length; j++) {
        if ((tks[j].dataset.w || "").replace(/[^A-Za-z]/g, "").length >= 4) { demo = tks[j]; break; }
      }
    }
    if (!demo) return;
    demo.classList.add("hl-demo");
    var tip = document.createElement("div");
    tip.className = "discover-tip";
    tip.innerHTML = "&#128073; 选中任意单词试试 — 弹出气泡即可标注加入生词本" +
      '<button class="tip-close" title="知道了">&#10005;</button>';
    doc.insertBefore(tip, doc.firstChild);
  }

  function removeDiscoverTip() {
    $$(".discover-tip").forEach(function (t) { t.remove(); });
    $$(".hl-demo").forEach(function (t) { t.classList.remove("hl-demo"); });
  }

  function renderProblems() {
    var box = $("#problems-list");
    var q = ($("#problems-filter").value || "").trim().toLowerCase();
    var list = state.annotations.filter(function (a) {
      if (!q) return true;
      return a.word.toLowerCase().indexOf(q) >= 0 ||
        (a.def_cn || "").toLowerCase().indexOf(q) >= 0 ||
        (a.def_en || "").toLowerCase().indexOf(q) >= 0;
    });
    if (!list.length) {
      box.innerHTML = '<div class="pr-empty"><b>还没有生词。</b>' +
        "在文章中标注的生词会出现在这里，并可一键进入复习。" +
        '随时点击右下角状态栏的「📚 待复习」开始复习。</div>';
      return;
    }
    box.innerHTML = list.map(function (a) {
      var icon = a.known
        ? '<span class="pr-icon warn" title="warning">&#9888;</span>'
        : '<span class="pr-icon err" title="error">&#10005;</span>';
      var msg = a.known ? (a.def_cn || a.def_en) : "未收录的词汇，点击补充释义";
      msg = msg.length > 56 ? msg.slice(0, 56) + "…" : msg;
      return '<div class="pr-row" data-wid="' + a.word_id + '">' + icon +
        '<span class="pr-word">' + esc(a.word) + "</span>" +
        '<span class="pr-msg">' + esc(msg) + "</span>" +
        '<span class="pr-file">' + esc(state.article.filename) + " [" + a.count + "]</span>" +
        '<button class="pr-edit" data-wid="' + a.word_id + '" title="补充 / 编辑释义">&#9998;</button>' +
        "</div>";
    }).join("");
  }

  function findAnnotation(wordId) {
    for (var i = 0; i < state.annotations.length; i++) {
      if (state.annotations[i].word_id === wordId) return state.annotations[i];
    }
    return null;
  }

  function updateCounts() {
    var unknown = state.annotations.filter(function (a) { return !a.known; }).length;
    var known = state.annotations.length - unknown;
    $("#sb-err-count").textContent = unknown;
    $("#sb-warn-count").textContent = known;
    $("#problems-count").textContent = state.annotations.length;
  }

  function jumpToWord(wordId) {
    var sp = $('#reader .tk[data-wid="' + wordId + '"]');
    if (!sp) return;
    sp.scrollIntoView({ block: "center", behavior: "smooth" });
    sp.classList.remove("flash");
    void sp.offsetWidth;
    sp.classList.add("flash");
  }

  /* ---------- 悬浮释义卡片 ---------- */
  // 离开判定宽容度：词→卡片 600ms、卡片自身 450ms、阅读区 350ms；
  // 卡片四周再留 32px 缓冲区，避免鼠标在词与卡片之间稍作停留就收起。
  var HOVER_LEAVE_MS = 600;
  var CARD_LEAVE_MS = 450;
  var READER_LEAVE_MS = 350;
  var CARD_PAD = 32;

  function pointerNearCard(x, y) {
    var card = $("#hover-card");
    if (card.hidden || x == null || y == null) return false;
    var r = card.getBoundingClientRect();
    return x >= r.left - CARD_PAD && x <= r.right + CARD_PAD &&
           y >= r.top - CARD_PAD && y <= r.bottom + CARD_PAD;
  }

  function scheduleHoverHide(delay) {
    clearTimeout(state.hoverTimer);
    state.hoverTimer = setTimeout(function () {
      var card = $("#hover-card");
      if (card.matches(":hover")) return;
      if (pointerNearCard(state.pointerX, state.pointerY)) return;
      hideHover();
    }, delay);
  }

  function hideHover() {
    state.hoverTimer && clearTimeout(state.hoverTimer);
    state.hoverTimer = null;
    $("#hover-card").hidden = true;
    state.hoverSpan = null;
  }

  /**
   * 整体替换卡片内容前调用。替换后浏览器会对"被移除的旧子元素"派发一次假 mouseleave
   * （指针其实还在卡片上/或卡片刚缩小），不抑制的话卡片会被误关。
   */
  function beginCardUpdate() {
    state.suppressLeave = true;
    // 内容替换后浏览器会派发一次假的 mouseenter（relatedTarget 为被移除的子节点），
    // 短时间内不做"卡片压住别的词"的让位判断，避免刚显示的卡片被误切走。
    state.ignoreCardEnterUntil = Date.now() + 250;
    setTimeout(function () { state.suppressLeave = false; }, 400);
  }

  function showHoverCard(span) {
    var surface = span.dataset.w;
    state.hoverSpan = span;
    var card = $("#hover-card");
    beginCardUpdate();
    card.innerHTML = '<div class="pr-empty">Loading…</div>';
    card.hidden = false;
    positionCard(card, span);
    Api.call("lookup", surface, state.article.lang).then(function (res) {
      if (state.hoverSpan !== span) return; // 已移开
      if (!span.isConnected) { hideHover(); return; } // 文章已切换，锚点被移除
      var word = res && res.found ? res.word : null;
      var annotated = res && res.found ? res.word.annotated > 0 : false;
      beginCardUpdate();
      card.innerHTML = hoverHtml(surface, word, annotated);
      positionCard(card, span);
    });
  }

  function hoverHtml(surface, word, annotated) {
    var h = '<div class="hc-word">' + esc(surface);
    if (word && word.phonetic) h += '<span class="hc-phon">' + esc(word.phonetic) + "</span>";
    if (word && word.source === "manual") h += '<span class="hc-tag">手动</span>';
    h += "</div>";
    if (word && word.known) {
      if (word.def_cn) h += '<div class="hc-def">' + esc(word.def_cn) + "</div>";
      if (word.def_en) h += '<div class="hc-def-en">' + esc(word.def_en) + "</div>";
      if (word.examples && word.examples.length) {
        h += '<ul class="hc-ex">' + word.examples.slice(0, 2).map(function (e) { return "<li>" + esc(e) + "</li>"; }).join("") + "</ul>";
      }
    } else if (word) {
      h += '<div class="hc-unknown">⚠ 词典未收录，可补充释义</div>';
    } else {
      h += '<div class="hc-unknown">⚠ 未收录，标注时可补充释义</div>';
    }
    h += '<div class="hc-actions">' +
      (annotated
        ? '<button class="hc-btn ghost" data-act="unannotate">取消标注</button>'
        : '<button class="hc-btn" data-act="annotate">标注</button>') +
      '<button class="hc-btn ghost" data-act="edit">' + (word && word.known ? "编辑释义" : "补充释义") + "</button>" +
      "</div>";
    return h;
  }

  function positionCard(card, span, placeAbove) {
    // 锚点已被移除（文章切换/重渲染）时不要重定位——否则卡片会跳到 (8,7) 挡住侧边栏
    if (!span || !span.isConnected) return;
    var r = span.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return;
    var cw = card.offsetWidth, ch = card.offsetHeight;
    var top = r.bottom + 7;
    if (placeAbove) top = r.top - ch - 7;              // 闪卡入口：优先向上，避免盖住下面的评分按钮
    if (top + ch > window.innerHeight - 8) top = Math.max(8, r.top - ch - 7);
    if (top < 8) top = r.bottom + 7;
    var left = Math.min(Math.max(8, r.left), window.innerWidth - cw - 8);
    card.style.top = top + "px";
    card.style.left = left + "px";
  }

  function cardAction(act) {
    var card = $("#hover-card");
    var span = state.hoverSpan;
    if (!span) return;
    var surface = span.dataset.w;
    if (act === "annotate") {
      hideHover();
      annotate(surface);
    } else if (act === "unannotate") {
      var wid = +span.dataset.wid;
      hideHover();
      unannotate(wid);
    } else if (act === "edit") {
      Api.call("lookup", surface, state.article.lang).then(function (res) {
        var word = res && res.found ? res.word : null;
        if (word) {
          openDefinitionEditor(word, span, { reshow: true });
        } else {
          // 词典未收录：先标注创建词条，再打开编辑表单
          Api.call("annotate", state.article.id, surface, state.article.lang, 1).then(function (res2) {
            if (res2 && res2.ok) openDefinitionEditor(res2.word, span, { reshow: true });
          });
        }
      });
    }
  }

  /* ---------- 释义编辑器（悬浮卡片形态，可从阅读区/PROBLEMS 面板/闪卡输出打开） ---------- */
  function openDefinitionEditor(word, anchorEl, opts) {
    opts = opts || {};
    var card = $("#hover-card");
    beginCardUpdate();
    card.innerHTML = editFormHtml(word, word.word);
    card.hidden = false;
    positionCard(card, anchorEl, opts.placeAbove);
    // 打开即聚焦主输入：否则焦点留在 body，用户直接键入没有任何反应；
    // 闪卡模式下数字键还会被评分快捷键吞掉。
    var primary = card.querySelector("#hc-cn");
    if (primary) primary.focus();
    card.querySelector('[data-act="save"]').addEventListener("click", function () {
      var phonetic = card.querySelector("#hc-phon").value.trim();
      var cn = card.querySelector("#hc-cn").value.trim();
      var en = card.querySelector("#hc-en").value.trim();
      var ex = card.querySelector("#hc-ex").value.split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
      Api.call("save_definition", word.word_id, phonetic, cn, en, ex).then(function (saved) {
        refreshAnnotations().then(function () {
          // 反馈①：从阅读区悬停卡打开的，保存后重新查词并刷新卡片内容（让用户看到结果）
          if (opts.reshow && state.hoverSpan && state.hoverSpan.isConnected) {
            showHoverCard(state.hoverSpan);
          } else {
            hideHover();
          }
          // 反馈②：闪卡里正在复习的卡同步更新释义
          if (window.Flashcards && Flashcards.updateCard && saved && saved.word) {
            Flashcards.updateCard(saved.word);
          }
          toast("释义已保存");
        });
      });
    });
    card.querySelector('[data-act="cancel"]').addEventListener("click", hideHover);
  }

  function editFormHtml(word, surface) {
    var v = function (x) { return esc(x || ""); };
    return '<div class="hc-word">' + esc(surface) + ' <span class="hc-tag">补充释义</span></div>' +
      '<div class="hc-label">音标</div><input class="hc-input code" id="hc-phon" value="' + v(word && word.phonetic) + '" spellcheck="false">' +
      '<div class="hc-label">中文释义</div><input class="hc-input" id="hc-cn" value="' + v(word && word.def_cn) + '">' +
      '<div class="hc-label">英文释义</div><input class="hc-input" id="hc-en" value="' + v(word && word.def_en) + '">' +
      '<div class="hc-label">例句（每行一条）</div><textarea class="hc-input" id="hc-ex" rows="2">' + v((word && word.examples || []).join("\n")) + "</textarea>" +
      '<div class="hc-actions"><button class="hc-btn" data-act="save">保存</button>' +
      '<button class="hc-btn ghost" data-act="cancel">取消</button></div>';
  }

  /* ---------- 选词气泡 ---------- */
  function showAnnotatePop(text, rect, isPhrase) {
    var pop = $("#annotate-pop");
    $("#annotate-word").textContent = "“" + text + "”";
    $("#annotate-btn").hidden = !!isPhrase; // 短语/跨块选区只提供划线
    $$("#annotate-pop .ap-color").forEach(function (b) {
      b.classList.toggle("active", b.dataset.color === state.lastHlColor);
    });
    pop.hidden = false;
    var pw = pop.offsetWidth, ph = pop.offsetHeight;
    var top = Math.min(rect.bottom + 6, window.innerHeight - ph - 8);
    top = Math.max(top, 8); // 选区在视口上方（上翻选文字）时，气泡贴视口顶部而非跑到屏幕外
    var left = Math.min(Math.max(8, rect.left), window.innerWidth - pw - 8);
    pop.style.top = top + "px";
    pop.style.left = left + "px";
    pop.dataset.text = text;
    // 缓存选区信息：划线后 DOM 重建、选区丢失，toggle 靠它重显气泡
    state.popRect = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
                      width: rect.width, height: rect.height };
    state.popText = text;
  }

  function hideAnnotatePop() { $("#annotate-pop").hidden = true; }

  /* ---------- 事件 ---------- */
  function bindEvents() {
    var reader = $("#reader");

    // 记录指针位置，供"卡片周边缓冲区"判定使用。捕获阶段先于卡片/阅读区监听执行。
    document.addEventListener("mousemove", function (e) {
      state.pointerX = e.clientX;
      state.pointerY = e.clientY;
      // 指针进入卡片缓冲区：取消待执行的收起计时（保留当前卡片）
      if (!$("#hover-card").hidden && pointerNearCard(e.clientX, e.clientY)) {
        clearTimeout(state.hoverTimer);
        state.hoverTimer = null;
      }
    }, true);

    // 用户按下鼠标 = 开始选择意图：查词卡片立即让位（否则卡片会遮挡目标词，
    // 导致拖拽选词的 mousedown 落在卡片上，选区无法建立）
    reader.addEventListener("mousedown", function () {
      clearTimeout(state.hoverTimer);
      hideHover();
    });
    reader.addEventListener("mouseover", function (e) {
      var span = e.target.closest ? e.target.closest(".tk") : null;
      if (!span) return;
      if (span === state.hoverSpan) return; // 同一个词：不重置计时器
      // 卡片刚整体替换内容时，被移除的旧子元素会派发一次假 mouseover。
      // 那种事件的 target 是卡片内部节点，不会命中 .tk，因此这里无需用
      // 500ms 时间窗压制——时间窗会把用户紧接着悬停的下一个合法生词吞掉。
      // 指针正在卡片上（正移向卡片按钮）时不要切词，否则卡片内容被中间经过的词替换
      var card = $("#hover-card");
      if (!card.hidden && card.matches(":hover")) return;
      // 旧卡片先退场，避免新词查询未返回时短暂显示上一个词的释义。
      // 注意不能直接 hideHover()：它会清掉刚排队的计时器。
      if (!card.hidden) card.hidden = true;
      state.hoverTimer && clearTimeout(state.hoverTimer);
      state.hoverTimer = setTimeout(function () { showHoverCard(span); }, 320);
    });
    reader.addEventListener("mouseout", function (e) {
      var span = e.target.closest ? e.target.closest(".tk") : null;
      if (!span) return;
      scheduleHoverHide(HOVER_LEAVE_MS);
    });

    // 当前段落高亮（像编辑器的 line highlight）：mouseover 委托，段变了才更新
    state.curPara = null;
    reader.addEventListener("mouseover", function (e) {
      var para = e.target.closest ? e.target.closest(".reader-doc > p") : null;
      if (para === state.curPara) return;
      if (state.curPara && state.curPara.isConnected) state.curPara.classList.remove("cur");
      state.curPara = para;
      if (para) para.classList.add("cur");
    });
    reader.addEventListener("mouseleave", function () {
      if (state.curPara) { state.curPara.classList.remove("cur"); state.curPara = null; }
    });

    // 鼠标整体离开阅读区也收起卡片（避免挡住侧边栏/面板的点击）
    reader.addEventListener("mouseleave", function () {
      scheduleHoverHide(READER_LEAVE_MS);
    });

    reader.addEventListener("mouseup", function (e) {
      updateCursor(e);
      var sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.rangeCount && reader.contains(sel.anchorNode)) {
        var ranges = selectionToRanges();
        if (ranges.length) {
          hideAiCard();
          // 改选文字即作废进行中的 AI 请求：否则旧结果完成后卡片重弹，
          // 内容对应上一段，造成"划线和回答不匹配"
          state.aiReqSeq = (state.aiReqSeq || 0) + 1;
          state.pendingRanges = ranges;
          var text = sel.toString().trim().replace(/\s+/g, " ");
          var isPhrase = ranges.length > 1 || text.split(/\s+/).length > 1 || text.length > 40;
          showAnnotatePop(text.slice(0, 40), sel.getRangeAt(0).getBoundingClientRect(), isPhrase);
          return;
        }
      }
      hideAnnotatePop();
    });

    // 卡片可以悬停（用户要能移上去点「标注 / 编辑释义」），但卡片若盖住
    // 别的生词，那个词就永远悬停不到。仅在"从外部进入卡片"时判断一次：
    // 从锚点词本身移进卡片属于正常操作，保持当前卡片不动。
    $("#hover-card").addEventListener("mouseenter", function (e) {
      if (Date.now() < (state.ignoreCardEnterUntil || 0)) return;
      var anchor = state.hoverSpan;
      if (!anchor || !anchor.isConnected) return;
      var from = e.relatedTarget;
      // 从锚点词、或其他阅读区元素移进卡片，都属于正常操作，保持当前卡片；
      // 只有从阅读区外部进入（如侧边栏/引导页方向）才做让位判断。
      if (from && (from === anchor || (anchor.contains && anchor.contains(from)) ||
                   (from.closest && from.closest("#reader")))) return;
      var card = $("#hover-card");
      var oldPE = card.style.pointerEvents;
      card.style.pointerEvents = "none";
      var under = document.elementFromPoint(e.clientX, e.clientY);
      card.style.pointerEvents = oldPE;
      var underSpan = under && under.closest ? under.closest(".tk") : null;
      if (underSpan && underSpan !== anchor) {
        // 直接切换，不要"先隐藏等下一次 mouseover"——指针可能不会再移动，
        // 那个词就永远没有 hover 事件了。
        clearTimeout(state.hoverTimer);
        showHoverCard(underSpan);
      }
    });

    // 注意：卡片内容整体替换时（如表单→释义），浏览器会对"被移除的旧子元素"派发一次
    // mouseleave，但指针其实还在卡片上（或卡片刚缩小）。suppressLeave 抑制这次假离开，
    // 其余情况延迟一会再判断 :hover，避免误关。
    $("#hover-card").addEventListener("mouseleave", function () {
      if (state.suppressLeave) { state.suppressLeave = false; return; }
      scheduleHoverHide(CARD_LEAVE_MS);
    });
    $("#hover-card").addEventListener("click", function (e) {
      // 阻止冒泡到 document 级"点外部关闭":内部按钮（标注/编辑/保存/取消）点击后，
      // openDefinitionEditor 会整体替换 card.innerHTML，使原按钮脱离 DOM；若该 click 已
      // 冒泡到 document，e.target.closest("#hover-card") 将为 null，导致卡片被误关。
      // 编辑/保存按钮自身的逻辑在各自 listener 里处理，这里只需拦截冒泡。
      e.stopPropagation();
      var btn = e.target.closest("button[data-act]");
      if (btn) cardAction(btn.dataset.act);
    });

    $("#annotate-btn").addEventListener("click", function () {
      var text = $("#annotate-pop").dataset.text;
      hideAnnotatePop();
      window.getSelection().removeAllRanges();
      annotate(text);
    });

    // 荧光笔色条 / 笔记按钮
    $$("#annotate-pop .ap-color").forEach(function (b) {
      b.addEventListener("click", function () {
        applyPendingHighlight(b.dataset.color, "");
      });
    });
    $("#hl-note-btn").addEventListener("click", function () {
      var n = (state.pendingRanges || []).length;
      if (!n) return;
      // 划线落库后在右侧批注框内直接写笔记（无弹窗）
      var color = state.lastHlColor;
      applyPendingHighlight(color, "", function (newIds) {
        if (newIds.length) startNoteInputInBox(newIds[0]);
      });
      hideAnnotatePop();
    });

    // 气泡「// 注释」按钮：在选区所在段落尾追加注释（inline 写入）
    $("#comment-btn").addEventListener("click", function () {
      var rs = state.pendingRanges || [];
      hideAnnotatePop();
      window.getSelection().removeAllRanges();
      if (!rs.length || !state.article) return;
      var el = document.querySelector('.reader-doc [data-bi="' + rs[0].bi + '"]');
      startInlineComment(el, null);
    });

    // 气泡「AI」按钮：Ollama 解释选中文本
    $("#ai-btn").addEventListener("click", function () {
      var rs = state.pendingRanges || [];
      var art = state.article;
      if (!rs.length || !art) return;
      var text = rs.map(function (r) {
        return ((state.blocksText || [])[r.bi] || "").substr(r.start, r.len);
      }).join(" ").replace(/\s+/g, " ").trim();
      var bi = rs[0].bi;
      hideAnnotatePop();
      askAi(text, bi);
    });

    // 右侧批注栏：批注框按钮 / 占位框（框挂 #margin-layer 固定层，委托挂层上）
    ensureMarginLayer().addEventListener("click", function (e) {
      var btn = e.target.closest(".mn-btn");
      if (btn) {
        e.stopPropagation();
        var box = btn.closest(".margin-note");
        if (!box) return;
        var hid = +box.dataset.hid;
        if (btn.dataset.act === "del-hl") {
          Api.call("delete_highlight", hid).then(refreshHighlights);
        } else if (btn.dataset.act === "edit-note") {
          startNoteInputInBox(hid);
        }
        return;
      }
      var t = e.target.closest(".mn-text, .mn-empty");
      if (t) {
        e.stopPropagation();
        var b2 = t.closest(".margin-note");
        if (b2) startNoteInputInBox(+b2.dataset.hid);
      }
    });

    // AI 卡片：关闭 / 存为段尾注释（卡片在 reader 外，document 级委托）
    $("#ai-card").addEventListener("click", function (e) {
      e.stopPropagation();
      if (e.target.closest(".ai-close")) { hideAiCard(); return; }
      var btn = e.target.closest('[data-act="save-comment"]');
      if (!btn) return;
      var text = state.aiText || "";
      var bi = state.aiBi;
      if (!text || bi == null) { hideAiCard(); return; }
      // 保存为段尾 // 注释（复用注释体系）
      Api.call("add_comment", state.article.id, bi, text).then(function () {
        hideAiCard();
        toast("AI 解释已存为段尾注释");
        return refreshComments();
      });
    });

    // 段尾 // 注释：点击静态注释编辑 / ✕ 删除 / ＋ 追加（委托）
    reader.addEventListener("click", function (e) {
      var del = e.target.closest(".ic-del");
      if (del) {
        e.stopPropagation();
        Api.call("delete_comment", +del.closest(".inline-comment").dataset.cid).then(refreshComments);
        return;
      }
      var add = e.target.closest(".ic-add");
      if (add) {
        e.stopPropagation();
        var p = add._p;
        hideParaAddBtn();
        if (p) startInlineComment(p, null);
        return;
      }
      var cmt = e.target.closest(".inline-comment:not(.editing)");
      if (cmt) {
        var block = cmt.previousElementSibling; // 注释紧跟其所属块
        if (block && block.dataset && block.dataset.bi != null) {
          startInlineComment(block, (state.comments || []).filter(function (x) {
            return x.id === +cmt.dataset.cid;
          })[0] || null);
        }
      }
    });

    // Ctrl+/：对当前段落（鼠标最近悬停）追加 // 注释（VS Code 注释快捷键）
    document.addEventListener("keydown", function (e) {
      if (document.body.dataset.mode !== "reading") return;
      var tag = (e.target.tagName || "").toLowerCase();
      var inEditor = tag === "input" || tag === "textarea" || e.target.isContentEditable;
      if (e.ctrlKey && e.key === "/") {
        if (inEditor) return;
        e.preventDefault();
        if (state.curPara && state.curPara.isConnected) startInlineComment(state.curPara, null);
        else toast("先把鼠标移到要注释的段落上");
        return;
      }
      // Ctrl+Z：撤销最近一次划线/注释（输入框内交给文本编辑自身的撤销）
      if (e.ctrlKey && !e.shiftKey && (e.key === "z" || e.key === "Z")) {
        if (inEditor) return;
        e.preventDefault();
        undoLast();
        return;
      }
      // Esc：关闭划线气泡 / 占位框 / AI 卡片
      if (e.key === "Escape") {
        hideAnnotatePop();
        removePlaceholder();
        hideAiCard();
      }
    });

    // 段尾浮动 ＋ 号：hover 段落显示
    reader.addEventListener("mouseover", function (e) {
      var p = e.target.closest ? e.target.closest(".reader-doc > p") : null;
      if (p && !e.target.closest(".margin-note") && !e.target.closest(".inline-comment")) {
        showParaAddBtn(p);
      }
    });
    reader.addEventListener("mouseout", function (e) {
      if (!(e.target.closest && e.target.closest(".reader-doc > p"))) return;
      clearTimeout(state.addBtnTimer);
      state.addBtnTimer = setTimeout(function () {
        var b = state.curAddBtn;
        if (!b || b.matches(":hover")) return;
        hideParaAddBtn();
      }, 350);
    });
    reader.addEventListener("mouseover", function (e) {
      var hl = e.target.closest ? e.target.closest(".hl") : null;
      if (!hl) return;
      highlightNoteBox(hl, true);          // 有笔记框：高亮定位
      clearTimeout(state.hlTimer);
      state.hlTimer = setTimeout(function () { showHlPlaceholder(hl); }, 150); // 无笔记框：临时占位
    });
    reader.addEventListener("mouseout", function (e) {
      if (!(e.target.closest && e.target.closest(".hl"))) return;
      highlightNoteBox(e.target.closest(".hl"), false);
      clearTimeout(state.hlTimer);
      state.hlTimer = setTimeout(function () {
        var ph = state.placeholderBox;
        if (!ph || ph.matches(":hover")) return; // 指针已在占位框上：保留
        removePlaceholder();
      }, 400);
    });
    // 窗口尺寸变化 / 底部面板开合（改变 reader 高度）：批注框重排
    var rlTimer = null;
    window.addEventListener("resize", function () {
      clearTimeout(rlTimer);
      rlTimer = setTimeout(layoutMarginNotes, 200);
    });
    if (window.ResizeObserver) {
      var roTimer = null;
      new ResizeObserver(function () {
        clearTimeout(roTimer);
        roTimer = setTimeout(layoutMarginNotes, 150);
      }).observe(reader);
    }
    // 滚动同步批注栏（rAF 节流，纯算术更新不读 DOM）
    var mRaf = null;
    reader.addEventListener("scroll", function () {
      if (mRaf) return;
      mRaf = requestAnimationFrame(function () {
        mRaf = null;
        updateMarginPositions();
      });
      // 固定定位的卡片在滚动时会与锚点脱节：跟随锚点重定位即可。
      // 不要在这里 hideHover()——hideHover 会清掉刚排队的悬停计时器，
      // 导致用户滚动后悬停新词永远不弹卡片（A-P0-05 回归根因）。
      // 拖选前卡片让位由 reader 的 mousedown 负责。
      var card = $("#hover-card"), span = state.hoverSpan;
      if (!card.hidden && span && span.isConnected) positionCard(card, span);
    });

    // NOTES 面板：点击跳转 / 删除（注释与划线两类）
    $("#notes-list").addEventListener("click", function (e) {
      var del = e.target.closest(".note-del");
      if (del) {
        var req = del.dataset.kind === "comment"
          ? Api.call("delete_comment", +del.dataset.del)
          : Api.call("delete_highlight", +del.dataset.del);
        req.then(function () {
          refreshHighlights();
          refreshComments();
        });
        return;
      }
      var row = e.target.closest(".note-row");
      if (row) jumpToNote(row.dataset.kind, +row.dataset.id);
    });

    $("#problems-filter").addEventListener("input", renderProblems);
    $("#problems-list").addEventListener("click", function (e) {
      var editBtn = e.target.closest(".pr-edit");
      if (editBtn) {
        e.stopPropagation(); // 阻止 document 级“点外部关闭”把刚打开的编辑器关掉
        var a = findAnnotation(+editBtn.dataset.wid);
        if (a) openDefinitionEditor(a, editBtn);
        return;
      }
      var row = e.target.closest(".pr-row");
      if (row) jumpToWord(+row.dataset.wid);
    });
    $("#problems-list").addEventListener("dblclick", function (e) {
      var row = e.target.closest(".pr-row");
      if (!row) return;
      var a = findAnnotation(+row.dataset.wid);
      if (a) openDefinitionEditor(a, row);
    });
    $("#sb-problems").addEventListener("click", function () {
      $("#panel").classList.remove("collapsed");
      $$(".panel-tab").forEach(function (t) { t.classList.toggle("active", t.dataset.panel === "problems"); });
      $$(".pane").forEach(function (p) { p.hidden = p.id !== "pane-problems"; });
    });
    document.addEventListener("click", function (e) {
      // 点卡片外部即收起编辑器（打开时的点击已在各自 handler 里 stopPropagation）
      if (!e.target.closest("#hover-card") && !e.target.closest(".tk")) hideHover();
      // 注意：reader 内鼠标抬起会先触发 mouseup（显示气泡）再触发 click，不能在这一轮把气泡关掉
      if (!e.target.closest("#annotate-pop") && !e.target.closest("#reader")) hideAnnotatePop();
      if (!e.target.closest(".margin-note")) removePlaceholder();
      if (!e.target.closest("#ai-card") && !e.target.closest("#annotate-pop")) hideAiCard();
    });
  }

  function updateCursor(e) {
    var span = e.target.closest ? e.target.closest(".tk") : null;
    var block = e.target.closest ? e.target.closest("p,h1,h2,h3,h4") : null;
    if (!block) return;
    var blocks = $$(".reader-doc > *");
    var line = blocks.indexOf(block) + 1;
    var col = 1;
    if (span) {
      var spans = $$(".tk", block);
      col = spans.indexOf(span) + 1;
    }
    $("#sb-cursor").textContent = "Ln " + line + ", Col " + col;
  }

  /* ---------- 启动 ---------- */
  function init() { bindEvents(); }

  return {
    init: init,
    openArticle: openArticle,
    refresh: refreshAnnotations,
    annotate: annotate,
    openDefinitionEditor: openDefinitionEditor,
    hideOverlays: function () { hideHover(); hideAnnotatePop(); removePlaceholder(); hideAiCard(); },
    relayoutNotes: layoutMarginNotes,
    renderBreadcrumbs: renderBreadcrumbs,
    currentArticle: function () { return state.article; },
  };
})();

/* 全局 toast（与 main.js 共用；注意此处是全局作用域，不能用 IIFE 内的 $） */
function toast(msg, ms) {
  var t = document.querySelector("#toast");
  if (!t) return;
  t.textContent = msg;
  t.hidden = false;
  requestAnimationFrame(function () { t.classList.add("show"); });
  clearTimeout(t._timer);
  t._timer = setTimeout(function () {
    t.classList.remove("show");
    setTimeout(function () { t.hidden = true; }, 250);
  }, ms || 2600);
}
