/* ============================================================
   main.js — 外壳控制器：启动、模式切换、资源管理器、命令面板、老板键
   ============================================================ */
(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var App = {
    settings: {},
    articles: [],
    prevMode: "reading",
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* ================= 启动 ================= */
  var APP_BUILD = "2026-10-19.2";

  function showAbout() {
    Api.call("get_stats", "en").then(function (st) {
      var en = st ? st.dict_words : "?";
      toast("vocab-vscode · build " + APP_BUILD + " · 词库 EN " + en +
        " · 桥接模式 " + Api.mode, 6000);
    });
  }

  function boot() {
    document.body.dataset.build = APP_BUILD;
    bindInputModal();
    bindImportFileInput();
    Reading.init();
    Flashcards.init();
    window.__closeGetStarted = closeGetStarted; // 供 reading.openArticle 离开引导页
    // webfont 加载完成会改变文章行高：批注框与划线重新对齐（A-P0-05 排查中发现的错位源）
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        if (window.Reading && Reading.relayoutNotes) Reading.relayoutNotes();
      });
    }
    // 闭环导航：三处可见控件
    document.getElementById("sb-due").addEventListener("click", function () {
      switchMode("flashcards");
    });
    document.getElementById("panel-go-review").addEventListener("click", function () {
      switchMode("flashcards");
    });
    document.getElementById("jp-back-article").addEventListener("click", function () {
      switchMode("reading");
    });
    bindShell();
    // 全局错误显形：任何未捕获异常/拒绝都弹出提示，不再静默失败
    window.addEventListener("error", function (e) {
      toast("运行时错误: " + (e.message || "unknown"), 6000);
    });
    window.addEventListener("unhandledrejection", function (e) {
      var msg = e.reason && e.reason.message ? e.reason.message : String(e.reason || "unknown");
      toast("请求失败: " + msg, 6000);
    });
    Api.ready()
      .then(function () {
        // 桥接探测：仅在异常时提示（成功零提示，诊断信息收进 Help: About）
        if (Api.mode === "pywebview") {
          Api.call("get_window_state")
            .catch(function (e) { toast("窗口桥接异常: " + ((e && e.message) || e), 5000); });
        }
        return Api.call("get_bootstrap");
      })
      .then(function (bs) {
        document.getElementById("prep-layer").hidden = true; // 数据就绪，撤掉"正在准备"层
        App.settings = bs.settings || {};
        App.articles = bs.articles || [];
        applySettings();
        renderExplorer(App.articles);
        // 演示模式（file:// 双击）：标注数据不持久到磁盘，提供一键重置
        if (Api.mode === "mock") {
          var demo = document.getElementById("sb-demo");
          if (demo) {
            demo.hidden = false;
            demo.addEventListener("click", function () {
              if (!window.confirm("重置演示数据？\n当前标注、笔记与复习记录将被清空，恢复为初始演示库。")) return;
              try { localStorage.removeItem("vocab-mock-v1"); } catch (e) {}
              location.reload();
            });
          }
        }
        var lang = App.settings.lang || "en";
        var arts = App.articles.filter(function (a) { return a.lang === lang; });
        var last = App.settings.last_article_id;
        var id = arts.some(function (a) { return a.id === last; }) ? last : (arts[0] ? arts[0].id : null);
        if (id) return Reading.openArticle(id);
      })
      .then(function () {
        // 首次启动：自动打开一次 GETTING-STARTED.md 引导（可跳过，Help 可再次打开）
        if (!App.settings.get_started_seen) {
          App.settings.get_started_seen = true;
          openGetStarted();
          return Api.call("set_setting", "get_started_seen", true).then(refreshDueChip);
        }
        refreshDueChip();
      })
      .then(function () {
        if (App.settings.last_mode === "flashcards") switchMode("flashcards");
      })
      .catch(function (e) {
        document.getElementById("prep-layer").hidden = true;
        console.error(e);
      });
  }

  function applySettings() {
    document.body.dataset.theme = App.settings.theme || "dark+";
    document.body.dataset.lang = "en"; // 仅英语阅读

    if (App.settings.reader_font_size) applyFontSize(App.settings.reader_font_size);
  }

  /* ---------- 阅读字号（Ctrl+滚轮 / Ctrl+=、Ctrl+- 缩放，记忆到设置） ---------- */
  var READER_FS_DEFAULT = 16;
  var readerFs = READER_FS_DEFAULT;
  function applyFontSize(n) {
    readerFs = Math.max(12, Math.min(24, Math.round(n)));
    document.documentElement.style.setProperty("--reader-fs", readerFs + "px");
    // 字号变了，右侧批注框位置需重排
    if (window.Reading && Reading.relayoutNotes) Reading.relayoutNotes();
    return readerFs;
  }
  function saveFontSize(n) {
    var v = applyFontSize(n);
    Api.call("set_setting", "reader_font_size", v);
    toast("字号 " + v + "px");
  }

  function currentLang() { return document.body.dataset.lang || "en"; }

  /* 状态栏「待复习 N」刷新（boot / 评分后 / 切文章后调用） */
  function refreshDueChip() {
    Api.call("get_stats", "en").then(function (st) {
      var el = document.getElementById("sb-due-count");
      if (el && st) el.textContent = st.due_today;
    }).catch(function () {});
  }

  /* ================= GETTING-STARTED.md 首启引导 ================= */
  var MD_ICON = '';

  function openGetStarted() {
    var gs = document.getElementById("get-started");
    if (!gs) return;
    Reading.hideOverlays();
    gs.hidden = false;
    document.getElementById("reader").hidden = true;
    document.getElementById("breadcrumbs").hidden = true;
    // 伪装成 VS Code 文件标签
    var tabs = document.getElementById("editor-tabs");
    tabs.classList.add("show");
    tabs.innerHTML = '<span class="gs-tab">' +
      '<svg class="ti-icon" width="13" height="13" viewBox="0 0 24 24"><path fill="#519aba" d="M4 3h11l5 5v13H4z M15 3v5h5"/></svg>' +
      "GETTING-STARTED.md" +
      '<button class="gs-tab-close" id="gs-close" title="关闭">&#10005;</button></span>';
    document.getElementById("tb-title").textContent = "GETTING-STARTED.md — stealth-prep";
    var btn = document.getElementById("gs-close");
    if (btn) btn.addEventListener("click", closeGetStarted);
    var start = document.getElementById("gs-start");
    if (start && !start.dataset.bound) {
      start.dataset.bound = "1";
      start.addEventListener("click", function () {
        Api.call("set_setting", "get_started_seen", true);
        closeGetStarted();
      });
    }
    var skip = document.getElementById("gs-skip");
    if (skip && !skip.dataset.bound) {
      skip.dataset.bound = "1";
      skip.addEventListener("click", function () {
        Api.call("set_setting", "get_started_seen", true);
        closeGetStarted();
      });
    }
  }

  function closeGetStarted() {
    var gs = document.getElementById("get-started");
    if (!gs || gs.hidden) return;
    gs.hidden = true;
    document.getElementById("reader").hidden = false;
    document.getElementById("breadcrumbs").hidden = false;
    var tabs = document.getElementById("editor-tabs");
    tabs.classList.remove("show");
    tabs.innerHTML = "";
    var a = Reading.currentArticle();
    if (a) {
      document.getElementById("tb-title").textContent = a.filename + " — stealth-prep";
      if (Reading.renderBreadcrumbs) Reading.renderBreadcrumbs();
    }
  }

  /* ================= 模式切换 ================= */
  function switchMode(mode) {
    // display:none 元素的 scrollTop 恒为 0 —— 必须在隐藏前读取、显示后恢复
    if (mode === "flashcards") App._readerScroll = $("#reader").scrollTop;
    document.body.dataset.mode = mode;
    $("#mode-reading").hidden = mode !== "reading";
    $("#mode-flashcards").hidden = mode !== "flashcards";
    if (window.Reading && Reading.hideOverlays) Reading.hideOverlays();
    Api.call("set_setting", "last_mode", mode);
    if (mode === "reading") {
      $("#reader").scrollTop = App._readerScroll || 0; // 回到文章：恢复滚动位置
    }
    if (mode === "flashcards") {
      var a = Reading.currentArticle();
      var tab = $("#jp-tab-article");
      tab.hidden = !a;
      if (a) tab.textContent = a.filename;
      return Flashcards.open(currentLang());
    }
  }

  /* ================= 资源管理器 ================= */
  var MD_ICON = '<svg class="ti-icon" width="13" height="13" viewBox="0 0 24 24"><path fill="#519aba" d="M4 3h11l5 5v13H4z M15 3v5h5"/><path fill="none" stroke="#519aba" stroke-width="1.2" d="M7.5 12h9M7.5 15h9M7.5 18h5"/></svg>';
  var NB_ICON = '<svg class="ti-icon" width="13" height="13" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="#f37726" stroke-width="2"/><circle cx="12" cy="7.5" r="2.4" fill="#f37726"/></svg>';

  function treeItem(a, active) {
    return '<div class="tree-item' + (active ? " active" : "") + '" data-art="' + a.id + '">' + MD_ICON +
      esc(a.filename) + (a.annotated ? '<span class="ti-badge">' + a.annotated + "</span>" : "") + "</div>";
  }

  function renderExplorer(articles) {
    App.articles = articles || [];
    var cur = Reading.currentArticle();
    var en = App.articles.filter(function (a) { return a.lang !== "ko"; }); // 仅英语阅读
    $("#tree-en").innerHTML = '<div class="tree-group-label">IELTS · English</div>' +
      en.map(function (a) { return treeItem(a, cur && cur.id === a.id); }).join("") +
      '<div class="tree-group-label" style="padding-left:26px">＋ 导入文章…</div>';
    $("#tree-tests").innerHTML = '<div class="tree-group-label">tests</div>' +
      '<div class="tree-item" id="tree-notebook">' + NB_ICON + "vocab.ipynb</div>";
  }

  function refreshExplorer() {
    return Api.call("list_articles").then(renderExplorer);
  }

  function bindShell() {
    // 资源管理器点击
    $(".sidebar").addEventListener("click", function (e) {
      var item = e.target.closest(".tree-item[data-art]");
      if (item) {
        switchMode("reading");
        Reading.openArticle(+item.dataset.art).then(refreshExplorer);
        return;
      }
      if (e.target.closest("#tree-notebook")) {
        switchMode("flashcards");
        return;
      }
      if (e.target.textContent.indexOf("导入文章") >= 0) importArticle();
    });

    // Jupyter 文章标签 → 返回阅读
    $("#jp-tab-article").addEventListener("click", function () { switchMode("reading"); });

    // 窗口按钮：真实 pywebview 窗口走后端；浏览器/file:// 模式就地模拟。
    // 双通道绑定（document 委托 + 按钮直绑），防止单一链路被上游拦截；handleWinBtn 内去重。
    document.addEventListener("click", function (e) {
      var b = e.target.closest(".win-btn[data-action]");
      if (!b) return;
      handleWinBtn(b.dataset.action);
    });
    $$(".win-btn[data-action]").forEach(function (b) {
      b.addEventListener("click", function () { handleWinBtn(b.dataset.action); });
    });

    // 浏览器全屏状态变化时同步图标（用户按 F11 / Esc 退出全屏等）
    document.addEventListener("fullscreenchange", function () {
      updateMaxIcon(!!document.fullscreenElement);
    });
    document.addEventListener("webkitfullscreenchange", function () {
      updateMaxIcon(!!document.webkitFullscreenElement);
    });

    // 面板 tab
    $$(".panel-tab").forEach(function (t) {
      t.addEventListener("click", function () {
        $$(".panel-tab").forEach(function (x) { x.classList.toggle("active", x === t); });
        $$(".pane").forEach(function (p) { p.hidden = p.id !== "pane-" + t.dataset.panel; });
        $("#panel").classList.remove("collapsed");
      });
    });

    // 顶部菜单
    $$(".menubar .menu").forEach(function (m) {
      m.addEventListener("click", function (e) {
        e.stopPropagation();
        openMenu(m);
      });
      m.addEventListener("mouseenter", function () {
        if (!$("#dropdown").hidden) openMenu(m);
      });
      // 阻止标题栏拖拽冒泡（pywebview 从 body 上监听）
      m.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    });
    document.addEventListener("click", function () { $("#dropdown").hidden = true; });

    // 窗口按钮同样阻止拖拽冒泡
    $$(".win-btn").forEach(function (b) {
      b.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    });

    // “已关闭”遮罩的重新打开
    var reopen = $("#ac-reopen");
    if (reopen) reopen.addEventListener("click", function () { location.reload(); });

    // 键盘快捷键
    document.addEventListener("keydown", function (e) {
      var mod = e.ctrlKey || e.metaKey;
      if (mod && e.shiftKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        openPalette("command");
      } else if (mod && e.key.toLowerCase() === "p") {
        e.preventDefault();
        openPalette("file");
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "h") {
        e.preventDefault();
        toggleBoss();
      } else if (mod && (e.key === "=" || e.key === "+")) {
        e.preventDefault(); saveFontSize(readerFs + 1);
      } else if (mod && e.key === "-") {
        e.preventDefault(); saveFontSize(readerFs - 1);
      } else if (mod && e.key === "0") {
        e.preventDefault(); saveFontSize(READER_FS_DEFAULT);
      } else if (e.key === "Escape") {
        if (!$("#boss-screen").hidden) toggleBoss();
        else if (!$("#palette").hidden) closePalette();
      }
    });

    // Ctrl+滚轮缩放阅读字号（拦掉 WebView2 的页面缩放）；停止 600ms 后才落库+提示
    var fsSaveTimer = null;
    document.addEventListener("wheel", function (e) {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      applyFontSize(readerFs + (e.deltaY < 0 ? 1 : -1));
      clearTimeout(fsSaveTimer);
      fsSaveTimer = setTimeout(function () {
        Api.call("set_setting", "reader_font_size", readerFs);
        toast("字号 " + readerFs + "px");
      }, 600);
    }, { passive: false });

    renderBossCode();
  }

  function updateMaxIcon(max) {
    $$('.win-btn[data-action="toggle-maximize"] span').forEach(function (s) {
      s.innerHTML = max ? "&#10064;" : "&#9633;";
    });
  }

  /* 是否运行在真实 pywebview 窗口里（可直接控制 OS 窗口） */
  function isNativeWindow() { return typeof window.pywebview !== "undefined"; }

  /* 窗口按钮统一入口：先给与桥接无关的即时反馈，再按模式分发（诊断用） */
  var _lastWinBtn = { action: "", t: 0 };
  function handleWinBtn(action) {
    var now = Date.now();
    if (action === _lastWinBtn.action && now - _lastWinBtn.t < 300) return; // 双通道去重
    _lastWinBtn = { action: action, t: now };
    toast("已收到按钮点击: " + action + " · 桥=" + (Api.mode || "?"));
    if (Api.mode === "pywebview" || Api.mode === "http") {
      Api.call("log_event", "win-btn " + action + " mode=" + Api.mode)
        .catch(function () { /* 日志失败不影响交互 */ });
    }
    if (isNativeWindow()) nativeWindowAction(action);
    else browserWindowAction(action);
  }

  /* 原生窗口按钮：后端执行；失败/超时必须可见并降级为页面内模拟，绝不静默 */
  function nativeWindowAction(action) {
    var settled = false;
    var timer = null;
    function finish(msg) {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (msg) toast(msg, 5000);
      // close 无页面内等价物（窗口已在销毁），其余动作给出可见响应
      if (action !== "close") browserWindowAction(action);
    }
    if (action !== "close") {
      // 后端 2s 无响应（桥接异常）→ 降级，保证按钮永远"有反应"
      timer = setTimeout(function () { finish("窗口指令超时，已用页面内方式模拟"); }, 2000);
    }
    Api.call("window_action", action).then(function (res) {
      if (settled) return;
      if (res && res.ok === false) { finish("窗口操作失败: " + (res.error || "未知错误")); return; }
      settled = true;
      if (timer) clearTimeout(timer);
      if (res && res.maximized !== undefined) updateMaxIcon(res.maximized);
    }).catch(function (e) {
      finish("窗口操作失败: " + ((e && e.message) || e || "未知错误"));
    });
  }

  /* 浏览器/file:// 模式：无法操作 OS 窗口，尽量给出真实可感的交互 */
  function browserWindowAction(action) {
    if (action === "toggle-maximize") {
      // 真正的浏览器全屏（file:// 也能用），覆盖整个屏幕
      var fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (!fsEl) {
        var el = document.documentElement;
        var req = el.requestFullscreen || el.webkitRequestFullscreen;
        if (req) {
          Promise.resolve(req.call(el)).then(function () { updateMaxIcon(true); })
            .catch(function () { toast("当前浏览器不支持全屏", 3000); updateMaxIcon(false); });
        } else {
          toast("当前环境不支持全屏", 3000);
        }
        return;
      }
      var exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) Promise.resolve(exit.call(document)).then(function () { updateMaxIcon(false); });
      return;
    }
    if (action === "minimize") {
      // 浏览器无法最小化标签页：伪装成老板屏（一段普通代码），按 Esc 还原
      if (window.Main && Main.toggleBoss) Main.toggleBoss();
      else toast("浏览器环境无法最小化窗口", 3000);
      return;
    }
    if (action === "close") {
      // 浏览器无法强制关闭标签页：展示“已关闭”遮罩，可一键重新打开
      showClosedScreen();
      return;
    }
  }

  function showClosedScreen() {
    var ov = $("#app-closed");
    if (ov) ov.hidden = false;
  }
  function hideClosedScreen() {
    var ov = $("#app-closed");
    if (ov) ov.hidden = true;
  }

  /* ================= 语言 / 主题 ================= */
  function setLang(lang) {
    if (lang === currentLang()) return;
    document.body.dataset.lang = lang;
    Api.call("set_setting", "lang", lang).then(function () {
      refreshExplorer().then(function () {
        var arts = App.articles.filter(function (a) { return a.lang === lang; });
        if (arts.length) return Reading.openArticle(arts[0].id).then(refreshExplorer);
        toast("No articles in English mode");
      });
      if (document.body.dataset.mode === "flashcards") Flashcards.open(lang);
    });
    toast("Language mode: English (IELTS)");
  }

  function setTheme(theme) {
    document.body.dataset.theme = theme;
    Api.call("set_setting", "theme", theme);
    toast("Color theme: " + theme);
  }

  /* ================= 导入文章 ================= */
  function openImported(article) {
    refreshExplorer().then(function () {
      switchMode("reading");
      return Reading.openArticle(article.id);
    }).then(refreshExplorer);
    toast("已导入 " + article.filename);
  }

  /** 浏览器/file:// 环境：用隐藏的 <input type=file> 选文件，读正文后走后端 import_text。 */
  function importViaFileInput() {
    var input = $("#import-file-input");
    if (!input) {
      toast("当前环境不支持文件选择，请用 python app.py 启动", 5000);
      return;
    }
    input.value = ""; // 允许重复选同一个文件
    input.click();
  }

  function bindImportFileInput() {
    var input = $("#import-file-input");
    if (!input) return;
    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        Api.call("import_text", file.name, String(reader.result || ""), currentLang())
          .then(function (res) {
            if (res && res.ok) openImported(res.article);
            else toast("导入失败: " + (res.error || "未知错误"), 5000);
          })
          .catch(function (e) { toast("导入失败: " + (e.message || e), 5000); });
      };
      reader.onerror = function () { toast("读取文件失败", 5000); };
      reader.readAsText(file, "utf-8");
      input.value = "";
    });
  }

  function importArticle() {
    Api.call("import_article", currentLang()).then(function (res) {
      if (res && res.ok) {
        openImported(res.article);
      } else if (res && res.cancelled) {
        toast("已取消导入");
      } else if (res && res.error === "no-native-dialog") {
        // 无原生对话框（浏览器/file:// 模式）：弹文件选择框
        importViaFileInput();
      } else {
        toast("文件对话框不可用（" + (res.error || "未知错误") + "），已切换为文件选择", 5000);
        importViaFileInput();
      }
    }).catch(function (e) {
      toast("导入出错: " + (e.message || e) + "，已切换为文件选择", 5000);
      importViaFileInput();
    });
  }

  function importByPath() {
    openInputModal("输入文章文件路径（.md / .txt）", "例如 D:\\docs\\reading.md", function (path) {
      if (!path) return;
      Api.call("import_path", path, currentLang()).then(function (res) {
        if (res && res.ok) openImported(res.article);
        else if (res && res.error === "no-native-dialog") importViaFileInput();
        else toast("导入失败: " + (res.error || "未知错误"), 5000);
      }).catch(function (e) {
        toast("导入失败: " + (e.message || e), 5000);
      });
    });
  }

  /* ---------- 通用输入弹窗 ---------- */
  var inputCb = null;
  function openInputModal(title, placeholder, cb, prefill) {
    inputCb = cb;
    $("#im-title").textContent = title;
    $("#im-hint").textContent = "";
    var input = $("#im-input");
    input.value = prefill || "";
    input.placeholder = placeholder || "";
    $("#input-modal").hidden = false;
    setTimeout(function () { input.focus(); }, 30);
  }
  function closeInputModal() {
    $("#input-modal").hidden = true;
    inputCb = null;
  }
  function bindInputModal() {
    $("#im-ok").addEventListener("click", function () {
      var v = $("#im-input").value;
      var cb = inputCb;
      closeInputModal();
      if (cb) cb(v);
    });
    $("#im-cancel").addEventListener("click", closeInputModal);
    $("#input-modal").addEventListener("click", function (e) {
      if (e.target.classList.contains("im-mask")) closeInputModal();
    });
    $("#im-input").addEventListener("keydown", function (e) {
      if (e.key === "Enter") $("#im-ok").click();
      else if (e.key === "Escape") closeInputModal();
      e.stopPropagation();
    });
  }

  /* ================= 下拉菜单 ================= */
  function openMenu(menuEl) {
    var dd = $("#dropdown");
    var key = menuEl.dataset.menu;
    var items = buildMenu(key);
    if (!items.length) { dd.hidden = true; return; }
    dd.innerHTML = items.map(function (it) {
      if (it.sep) return '<div class="dd-sep"></div>';
      return '<div class="dd-item" data-run="' + esc(it.id || "") + '"><span>' + esc(it.label) + "</span>" +
        (it.key ? '<span class="dd-key">' + esc(it.key) + "</span>" : "") + "</div>";
    }).join("");
    dd.hidden = false;
    var r = menuEl.getBoundingClientRect();
    dd.style.top = r.bottom + 3 + "px";
    dd.style.left = r.left + "px";
    dd.dataset.menu = key;
  }

  function buildMenu(key) {
    var arts = App.articles;
    switch (key) {
      case "file":
        var items = [
          { label: "New File…", key: "Ctrl+N" },
          { id: "import", label: "Open File…", key: "Ctrl+O" },
          { id: "import-path", label: "Import by Path…" },
        ];
        if (arts.length) {
          items.push({ sep: true });
          arts.forEach(function (a) {
            items.push({ id: "art-" + a.id, label: "Open Recent: " + a.filename });
          });
        }
        items.push({ sep: true }, { label: "Save", key: "Ctrl+S" }, { sep: true }, { id: "close", label: "Exit", key: "Alt+F4" });
        return items;
      case "edit":
        return [{ label: "Undo", key: "Ctrl+Z" }, { label: "Redo", key: "Ctrl+Shift+Z" }, { sep: true }, { label: "Find", key: "Ctrl+F" }];
      case "view":
        return [
          { id: "problems", label: "Problems", key: "Ctrl+Shift+M" },
          { id: "palette", label: "Command Palette…", key: "Ctrl+Shift+P" },
          { sep: true },
          { id: "theme-dark", label: "Appearance: Dark+" },
          { id: "theme-light", label: "Appearance: Light+" },
        ];
      case "go":
        return [{ label: "Go to File…", key: "Ctrl+P" }, { sep: true }, { label: "Go to Symbol…", key: "Ctrl+Shift+O" }];
      case "run":
        return [
          { id: "notebook", label: "Open Notebook: tests/vocab.ipynb" },
          { id: "stats", label: "Review Statistics" },
        ];
      case "help":
        return [{ id: "get-started", label: "Welcome" }, { label: "Show All Commands…", key: "Ctrl+Shift+P" }];
      case "jp-file":
        return [
          { id: "reading", label: "Open… (back to editor)" },
          { id: "save", label: "Save Notebook", key: "Ctrl+S" },
          { sep: true }, { label: "Close Tab" },
        ];
      case "jp-edit":
        return [{ label: "Cut Cell", key: "X" }, { label: "Copy Cell", key: "C" }, { label: "Paste Cell Below", key: "V" }];
      case "jp-view":
        return [{ id: "theme-dark", label: "Theme: Dark" }, { id: "theme-light", label: "Theme: Light" }];
      case "jp-run":
        return [
          { id: "run", label: "Run Selected Cell", key: "Space" },
          { id: "restart", label: "Restart Kernel" },
        ];
      case "jp-kernel":
        return [{ id: "restart", label: "Restart Kernel" }, { label: "Interrupt Kernel" }, { sep: true }, { label: "Reconnect to Kernel" }];
      case "jp-git":
        return [{ label: "Stage All Changes" }, { label: "Commit…" }];
      case "jp-help":
        return [{ label: "JupyterLab Reference" }, { label: "Keyboard Shortcuts" }];
      default:
        return [];
    }
  }

  $("#dropdown").addEventListener("click", function (e) {
    var item = e.target.closest(".dd-item");
    if (!item) return;
    $("#dropdown").hidden = true;
    runMenuAction(item.dataset.run);
  });

  function runMenuAction(id) {
    if (!id) return;
    if (id === "import") importArticle();
    else if (id === "import-path") importByPath();
    else if (id === "close") Api.call("window_action", "close");
    else if (id === "problems") togglePanel();
    else if (id === "palette") openPalette("command");
    else if (id === "get-started") openGetStarted();
    else if (id === "theme-dark") setTheme("dark+");
    else if (id === "theme-light") setTheme("light+");
    else if (id === "notebook") switchMode("flashcards");
    else if (id === "stats") Flashcards.showStats();
    else if (id === "reading") switchMode("reading");
    else if (id === "save") toast("Notebook saved");
    else if (id === "run") Flashcards.runCurrent();
    else if (id === "restart") Api.call("get_due_cards", currentLang(), 20).then(function () { toast("Kernel restarted"); });
    else if (id.indexOf("art-") === 0) {
      switchMode("reading");
      Reading.openArticle(+id.slice(4)).then(refreshExplorer);
    }
  }

  function togglePanel() {
    $("#panel").classList.toggle("collapsed");
  }

  /* ================= 命令面板 ================= */
  var COMMANDS = [
    { label: "Open Notebook: tests/vocab.ipynb", sub: "切换到闪卡复习（Jupyter 伪装）", run: function () { switchMode("flashcards"); } },
    { label: "Reading: Annotate Selected Word", sub: "标注当前选中的词并加入复习队列", run: function () {
        var sel = window.getSelection();
        var text = sel ? sel.toString().trim() : "";
        if (text) Reading.annotate(text); else toast("请先在文章中选中一个词");
      } },
    { label: "File: Import Article…", sub: "通过文件对话框导入 .md / .txt", run: importArticle },
    { label: "File: Import Article by Path…", sub: "对话框不可用时，直接输入文件路径导入", run: importByPath },
    { label: "Language Mode: English (IELTS)", sub: "切换到英语阅读", run: function () { setLang("en"); } },
    { label: "Preferences: Color Theme — Dark+", run: function () { setTheme("dark+"); } },
    { label: "Preferences: Color Theme — Light+", run: function () { setTheme("light+"); } },
    { label: "View: Toggle Problems Panel", run: togglePanel },
    { label: "Help: Get Started", sub: "重新打开首次引导（GETTING-STARTED.md）", run: function () { openGetStarted(); } },
    { label: "AI: Ollama Server URL…", sub: "本地模型服务地址（默认 http://127.0.0.1:11434）", run: function () {
        Api.call("get_settings").then(function (s) {
          window.Main.openInputModal("AI: Ollama Server URL", "http://127.0.0.1:11434", function (v) {
            if (v && v.trim()) Api.call("set_setting", "ollama_url", v.trim()).then(function () { toast("已保存"); });
          }, s.ollama_url || "");
        });
      } },
    { label: "AI: Ollama Model…", sub: "模型名（如 qwen2.5:7b，需已 ollama pull）", run: function () {
        Api.call("get_settings").then(function (s) {
          window.Main.openInputModal("AI: Ollama Model", "qwen2.5:7b", function (v) {
            if (v && v.trim()) Api.call("set_setting", "ollama_model", v.trim()).then(function () { toast("已保存"); });
          }, s.ollama_model || "");
        });
      } },
    { label: "AI: Check Ollama Status", sub: "探测本地 Ollama 服务与可用模型", run: function () {
        Api.call("ai_status").then(function (r) {
          toast(r.ok ? ("Ollama 正常 · 模型: " + (r.models.join(", ") || "（无，先 ollama pull）"))
                     : ("Ollama 不可用: " + r.error), 4200);
        });
      } },
    { label: "Notebook: Review Statistics", run: function () { Flashcards.showStats(); } },
    { label: "Stealth: Boss Key", sub: "伪装成普通代码文件（Esc 还原）", key: "Ctrl+Shift+H", run: toggleBoss },
    { label: "Help: About", sub: "查看版本与词库规模", run: showAbout },
  ];

  var palState = { kind: "command", items: [], sel: 0 };

  function paletteItems(kind, q) {
    q = (q || "").toLowerCase();
    var list;
    if (kind === "file") {
      list = App.articles.filter(function (a) { return a.lang !== "ko"; }).map(function (a) {
        return { label: a.filename, sub: "English", art: a.id };
      });
      list.push({ label: "tests/vocab.ipynb", sub: "Notebook", notebook: true });
    } else {
      list = COMMANDS.slice();
    }
    if (!q) return list;
    return list.filter(function (it) {
      return (it.label + " " + (it.sub || "")).toLowerCase().indexOf(q) >= 0;
    });
  }

  function openPalette(kind) {
    palState.kind = kind;
    palState.sel = 0;
    if (window.Reading && Reading.hideOverlays) Reading.hideOverlays();
    var input = $("#palette-input");
    input.value = "";
    renderPalette();
    $("#palette").hidden = false;
    setTimeout(function () { input.focus(); }, 30);
  }

  function closePalette() { $("#palette").hidden = true; }

  function renderPalette() {
    var q = $("#palette-input").value;
    palState.items = paletteItems(palState.kind, q);
    palState.sel = Math.min(palState.sel, Math.max(0, palState.items.length - 1));
    var ul = $("#palette-list");
    if (!palState.items.length) {
      ul.innerHTML = '<li class="pal-empty">No matching results</li>';
      return;
    }
    ul.innerHTML = palState.items.map(function (it, i) {
      return '<li class="pal-item' + (i === palState.sel ? " selected" : "") + '" data-i="' + i + '">' +
        "<span>" + esc(it.label) + (it.sub ? ' <span class="pal-sub">' + esc(it.sub) + "</span>" : "") + "</span>" +
        (it.key ? '<span class="pal-key">' + esc(it.key) + "</span>" : "") + "</li>";
    }).join("");
    var selEl = ul.querySelector(".pal-item.selected");
    if (selEl) selEl.scrollIntoView({ block: "nearest" });
  }

  function runPaletteItem(i) {
    var it = palState.items[i];
    if (!it) return;
    closePalette();
    if (it.notebook) { switchMode("flashcards"); return; }
    if (it.art != null) {
      switchMode("reading");
      Reading.openArticle(it.art).then(refreshExplorer);
      return;
    }
    if (it.run) it.run();
  }

  function bindPalette() {
    $("#palette-input").addEventListener("input", function () { palState.sel = 0; renderPalette(); });
    $("#palette-input").addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); palState.sel = Math.min(palState.sel + 1, palState.items.length - 1); renderPalette(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); palState.sel = Math.max(palState.sel - 1, 0); renderPalette(); }
      else if (e.key === "Enter") { e.preventDefault(); runPaletteItem(palState.sel); }
      else if (e.key === "Escape") { closePalette(); }
    });
    $("#palette-list").addEventListener("click", function (e) {
      var li = e.target.closest(".pal-item");
      if (li) runPaletteItem(+li.dataset.i);
    });
  }

  /* ================= 老板屏 ================= */
  var BOSS_CODE = [
    "import argparse",
    "import json",
    "import logging",
    "from pathlib import Path",
    "",
    "from .client import ApiClient, RetryPolicy",
    "",
    "logger = logging.getLogger(__name__)",
    "",
    "DEFAULT_TIMEOUT = 30",
    "RETRY_STATUS = {429, 500, 502, 503, 504}",
    "",
    "",
    "def load_config(path: Path) -> dict:",
    '    """Load a JSON config file, returning {} when missing."""',
    "    if not path.exists():",
    "        return {}",
    '    with path.open(encoding="utf-8") as fh:',
    "        return json.load(fh)",
    "",
    "",
    "class ServiceRunner:",
    '    """Thin wrapper around the sync API client."""',
    "",
    "    def __init__(self, base_url: str, token: str, timeout: int = DEFAULT_TIMEOUT):",
    '        self.client = ApiClient(base_url, token, RetryPolicy(RETRY_STATUS, retries=3))',
    "        self.timeout = timeout",
    "",
    "    def fetch_all(self, endpoint: str, params: dict | None = None) -> list[dict]:",
    "        results = []",
    "        cursor = None",
    "        while True:",
    "            query = dict(params or {})",
    "            if cursor:",
    '                query["cursor"] = cursor',
    '            payload = self.client.get(endpoint, params=query, timeout=self.timeout)',
    '            results.extend(payload.get("items", []))',
    '            cursor = payload.get("next_cursor")',
    "            if not cursor:",
    "                break",
    "        return results",
    "",
    "    def healthcheck(self) -> bool:",
    "        try:",
    '            return self.client.get("/healthz").get("status") == "ok"',
    "        except Exception:",
    '            logger.exception("healthcheck failed")',
    "            return False",
    "",
    "",
    "def main() -> None:",
    '    parser = argparse.ArgumentParser(description="Sync service runner")',
    '    parser.add_argument("--config", type=Path, default=Path("config.json"))',
    '    parser.add_argument("--verbose", action="store_true")',
    "    args = parser.parse_args()",
    "",
    '    logging.basicConfig(level=logging.DEBUG if args.verbose else logging.INFO)',
    '    config = load_config(args.config)',
    '    runner = ServiceRunner(config["base_url"], config["token"])',
    "",
    "    if not runner.healthcheck():",
    '        raise SystemExit("service unreachable")',
    "",
    '    print(f"fetched {len(runner.fetch_all(\'/items\'))} items")',
    "",
    "",
    'if __name__ == "__main__":',
    "    main()",
  ];

  var KW = /^(def|class|import|from|return|if|else|elif|for|while|try|except|finally|with|as|in|not|and|or|is|None|True|False|raise|break|continue|pass|lambda|yield|self)$/;

  function highlightLine(line) {
    if (/^\s*#/.test(line) || /^\s*"""/.test(line)) return '<span class="tok-cmt">' + esc(line) + "</span>";
    var re = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|\b(def|class|import|from|return|if|else|elif|for|while|try|except|finally|with|as|in|not|and|or|is|None|True|False|raise|break|continue|pass|lambda|yield)\b|\b(\d+(?:\.\d+)?)\b|([A-Za-z_]\w*)(?=\s*\()/g;
    var out = "", last = 0, m;
    while ((m = re.exec(line)) !== null) {
      out += esc(line.slice(last, m.index));
      if (m[1]) out += '<span class="tok-str">' + esc(m[1]) + "</span>";
      else if (m[2]) out += '<span class="tok-kw">' + esc(m[2]) + "</span>";
      else if (m[3]) out += '<span class="tok-num">' + esc(m[3]) + "</span>";
      else if (m[4]) out += '<span class="tok-fn">' + esc(m[4]) + "</span>";
      last = m.index + m[0].length;
    }
    out += esc(line.slice(last));
    return out;
  }

  function renderBossCode() {
    $("#boss-code").innerHTML = BOSS_CODE.map(function (line, i) {
      return '<div class="cl"><span class="ln">' + (i + 1) + "</span><span class=\"ct\">" +
        (line ? highlightLine(line) : "&nbsp;") + "</span></div>";
    }).join("");
  }

  function toggleBoss() {
    var boss = $("#boss-screen");
    var mode = document.body.dataset.mode;
    if (boss.hidden) {
      App.prevMode = mode;
      boss.hidden = false;
      $("#mode-reading").hidden = true;
      $("#mode-flashcards").hidden = true;
      document.body.dataset.mode = "boss";
      toast("老板键已激活 — Esc 还原", 2000);
    } else {
      boss.hidden = true;
      var back = App.prevMode || "reading";
      document.body.dataset.mode = back;
      $("#mode-reading").hidden = back !== "reading";
      $("#mode-flashcards").hidden = back !== "flashcards";
    }
  }

  /* ================= 导出 ================= */
  window.Main = {
    boot: boot,
    switchMode: switchMode,
    setLang: setLang,
    closeGetStarted: closeGetStarted,
    refreshDueChip: refreshDueChip,
    setTheme: setTheme,
    toggleBoss: toggleBoss,
    importArticle: importArticle,
    openInputModal: openInputModal,
  };

  bindPalette();
  document.addEventListener("DOMContentLoaded", boot);
})();
