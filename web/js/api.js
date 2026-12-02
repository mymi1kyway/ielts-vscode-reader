/* ============================================================
   api.js — 前端 API 桥
   模式1 pywebview: window.pywebview.api.<方法>()
   模式2 http:      dev_server.py 提供的 POST /api/<方法>
   模式3 mock:      普通浏览器双击打开时用内置演示数据（localStorage）

   模式检测（见 ready()）——实测结论（pywebview 6.2.1）：
   · is_local_url() 明确排除 file://，本地页面**不经内置 http server**，
     真实窗口的页面 origin 就是 file:///；
   · window.pywebview 壳在页面加载后才注入，DOMContentLoaded 时还不存在；
   · WebView2 宿主环境必有 window.chrome.webview（pywebview 的 customize.js
     自己也在用），普通浏览器标签页没有——这是不依赖时序的宿主特征。
   曾因「DOMContentLoaded 时壳未注入 + 协议判定」把真窗口锁进 mock。
   ============================================================ */
window.Api = (function () {
  var PY = "pywebview", HTTP = "http", MOCK = "mock";
  var mode = null;

  /* pywebview 分两步注入：先注入 window.pywebview 壳，枚举完 API 后再灌入
     window.pywebview.api 并派发 pywebviewready。壳存在但 api 还没灌入时
     直接调用会 TypeError——必须等到 api 真正有方法。 */
  function apiPopulated() {
    try {
      var api = window.pywebview && window.pywebview.api;
      if (!api) return false;
      for (var k in api) {
        if (Object.prototype.hasOwnProperty.call(api, k)) return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  /* 等待 window.pywebview 壳出现（pywebview 在页面加载后才注入，毫秒级） */
  function waitForShell(ms) {
    return new Promise(function (res) {
      if (window.pywebview) return res(true);
      var t0 = Date.now();
      var poll = setInterval(function () {
        if (window.pywebview) { clearInterval(poll); res(true); }
        else if (Date.now() - t0 > ms) { clearInterval(poll); res(false); }
      }, 50);
    });
  }

  /* PY 模式：等 api 真正有方法（pywebviewready 事件 + 轮询兜底） */
  function waitApi() {
    if (apiPopulated()) return Promise.resolve(mode);
    return new Promise(function (res) {
      var done = false;
      function finish() {
        if (done) return;
        done = true;
        clearInterval(poll);
        res(mode);
      }
      window.addEventListener("pywebviewready", finish, { once: true });
      var tries = 0;
      var poll = setInterval(function () {
        tries += 1;
        if (apiPopulated() || tries > 50) finish(); // 最多 5s，超时放行由调用方报错
      }, 100);
    });
  }

  function ready() {
    if (mode) return Promise.resolve(mode);
    if (window.pywebview) {              // 壳已就位 → pywebview
      mode = PY;
      return waitApi();
    }
    // WebView2 宿主（pywebview EdgeChromium 渲染器必有 chrome.webview；
    // 普通浏览器标签页没有）→ 等壳注入后进 PY
    if (window.chrome && window.chrome.webview && window.chrome.webview.postMessage) {
      return waitForShell(2000).then(function (found) {
        if (found) { mode = PY; return waitApi(); }
        mode = MOCK;
        return mode;
      });
    }
    if (location.protocol === "file:") { // 无 WebView2 宿主的普通浏览器双击打开 → mock（秒开）
      mode = MOCK;
      return Promise.resolve(mode);
    }
    // http(s): 先探测 dev_server 的私有路由；非 2xx 则可能是 pywebview 内置 server → 等壳
    return fetch("/api/get_settings", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
    })
      .then(function (r) { if (!r.ok) throw new Error("bad"); mode = HTTP; return mode; })
      .catch(function () {
        return waitForShell(2000).then(function (found) {
          if (found) { mode = PY; return waitApi(); }
          mode = MOCK;
          return mode;
        });
      });
  }

  function call(name) {
    var args = Array.prototype.slice.call(arguments, 1);
    return ready().then(function (m) {
      if (m === PY) {
        return window.pywebview.api[name].apply(window.pywebview.api, args);
      }
      if (m === HTTP) {
        return fetch("/api/" + name, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ args: args }),
        }).then(function (r) { return r.json(); })
          .then(function (j) {
            if (j && j.error) throw new Error(j.error);
            return j.result;
          });
      }
      return Promise.resolve(MockApi[name].apply(MockApi, args));
    });
  }

  return {
    ready: ready,
    call: call,
    get mode() { return mode; },
  };
})();
