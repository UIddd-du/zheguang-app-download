/* ============================================================
   折光 App · 运行层
   1) 375×812 设计像素等比缩放铺满真机
   2) hash 路由 #/p08 + 200ms 转场 + 返回键可用
   3) 所有交互状态落 localStorage，刷新不丢
   ============================================================ */
(function () {
  'use strict';

  var SCREENS = window.SCREENS || {};
  var stage = document.getElementById('stage');
  var wrap = document.getElementById('stageWrap');
  var app = document.getElementById('app');

  /* ---------------- 真机能力 ----------------
     只认 Capacitor 注入的桥接对象，不做 UA 字符串匹配，浏览器原型不受影响。 */
  var cap = window.Capacitor || null;
  var isNative = false;
  try {
    isNative = !!(cap && (
      (typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) ||
      (typeof cap.getPlatform === 'function' && cap.getPlatform() !== 'web')
    )) || !!window.androidBridge || !!window.ZGAndroid;
  } catch (e) {
    isNative = !!window.androidBridge || !!window.ZGAndroid;
  }
  if (isNative) {
    document.documentElement.classList.add('zg-native');
    document.body.classList.add('zg-native');
  }

  /* 键盘高度：Android 侧 adjustNothing 不让 WebView 重排。
     只平移 #stageWrap（缩放保持不变，绝不回归「画板缩小 + 黑边」），
     平移量按「聚焦输入框实际底部 - 键盘顶部」精确计算，
     不设 480px 死上限；旋转屏 / 收键盘 / 返回时复位。 */
  var keyboardDp = 0;
  var keyboardShift = 0;
  var fitK = 1;                       /* 当前画板缩放，用于把屏幕 px 换成设计 px */
  /* 当前页是不是对话页：对话页键盘态走「缩短列表」而不是「整板上移」 */
  function isChatScreen() {
    var cur = stage && stage.querySelector('.app-screen');
    return !!(cur && cur.getAttribute('data-pid') === 'p10');
  }
  function applyKeyboardShift() {
    if (keyboardShift <= 0) clearChatPad();   // 收键盘后把临时撑高的聊天区还原
    var chat = keyboardShift > 0 && isChatScreen();
    document.documentElement.style.setProperty('--zg-keyboard-shift', chat ? '0px' : (-keyboardShift) + 'px');
    /* --zg-kb 只在设计稿坐标系里用（列表高度 / 输入栏底距），要按缩放折算 */
    document.documentElement.style.setProperty('--zg-kb', (chat ? Math.round(keyboardShift / (fitK || 1)) : 0) + 'px');
    document.documentElement.classList.toggle('zg-keyboard', keyboardShift > 0);
  }
  function isTextField(el) {
    return !!(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable));
  }
  /* 第二路信号：键盘若真的压缩了可视视口，visualViewport 会变矮。
     和原生 IME inset 互为备份，谁报得大用谁（取不到就是 0）。 */
  function viewportKeyboard() {
    var vv = window.visualViewport;
    if (!vv) return 0;
    var cover = Math.round(window.innerHeight - vv.height - (vv.offsetTop || 0));
    return cover > 120 ? cover : 0;
  }
  /* p10 输入框在 position:absolute 的底栏里，不在 overflow-y:auto 滚动容器中，
     所以不能靠滚动容器处理；直接测它的屏幕坐标，把它顶到键盘正上方。 */
  var kbPadded = null;
  function clearChatPad() {
    if (kbPadded) {
      try { kbPadded.style.paddingTop = ''; } catch (e) {}
      kbPadded = null;
    }
  }
  function revealFocused(el) {
    if (!isNative || !keyboardDp || !isTextField(el)) return;
    /* 对话页按微信的排法：不动整块画板，改成「输入栏贴键盘 + 列表变短」。
       整板上移会把标题栏和返回键顶出屏幕，用键盘时等于把人关在页面里。 */
    var host = el.closest ? el.closest('.app-screen') : null;
    if (host && host.getAttribute('data-pid') === 'p10') {
      clearChatPad();
      var chat = host.querySelector('.zg-chat-scroll');
      if (keyboardShift !== keyboardDp) {
        keyboardShift = keyboardDp;
        applyKeyboardShift();
      }
      /* 列表是高度过渡（.08s）缩下去的，等它真的矮了再贴底，
         否则算出来的 scrollTop 还是旧高度的底 */
      if (chat) {
        chat.scrollTop = chat.scrollHeight;
        setTimeout(function () { chat.scrollTop = chat.scrollHeight; }, 90);
      }
      return;
    }
    var rect = el.getBoundingClientRect();
    var unshiftedBottom = rect.bottom + keyboardShift;   // rect 已含当前平移，先还原
    var keyboardTop = window.innerHeight - keyboardDp;
    var need = Math.ceil(unshiftedBottom - keyboardTop + 12);
    if (need < 0) need = 0;
    var maxShift = Math.round(window.innerHeight * 0.75);  // 极端情况下别把顶部内容推太多
    if (need > maxShift) need = maxShift;
    /* 本来就在键盘上面：不动，也别去动聊天区 */
    if (need === 0) {
      clearChatPad();
      if (keyboardShift !== 0) { keyboardShift = 0; applyKeyboardShift(); }
      return;
    }
    /* 画板整体上移后，屏幕上方那一截看不见了；聊天内容如果本来就短，
       会全部留在这截里，用户就只剩一张空纸。先把它顶到聊天区底部，
       再用 scrollTop 保证长对话停在最新一条。 */
    var root = el.closest ? el.closest('.app-screen') : null;
    if (root) {
      var sc = root.querySelector('.zg-chat-scroll');
      if (sc) {
        clearChatPad();
        /* 聊天区是「从顶上往下排」的，内容短的时候空白全在下面，
           画板一上移，那句唯一的话就跟着跑到屏幕外了。量最后一句到容器
           底部的距离，用临时 padding-top 把它顶到贴底。 */
        var deep = sc.lastElementChild;
        while (deep && deep.lastElementChild && deep.lastElementChild.getBoundingClientRect().height > 0) {
          deep = deep.lastElementChild;
        }
        if (deep) {
          var scR = sc.getBoundingClientRect(), dR = deep.getBoundingClientRect();
          var pad = Math.round(scR.bottom - dR.bottom - 16);
          /* 最后一个是隐藏的「正在输入」占位时，量出来会离谱，宁可不顶 */
          if (pad > 8 && pad < sc.clientHeight - 60 && dR.height > 0) {
            sc.style.paddingTop = (16 + pad) + 'px';
            kbPadded = sc;
          }
        }
        sc.scrollTop = sc.scrollHeight;
      }
    }
    if (need === keyboardShift) return;
    keyboardShift = need;
    applyKeyboardShift();
  }
  function refreshKeyboardShift() {
    var active = document.activeElement;
    if (!isNative || !keyboardDp || !isTextField(active)) {
      if (keyboardShift !== 0) { keyboardShift = 0; applyKeyboardShift(); }
      return;
    }
    revealFocused(active);
  }
  function setKeyboardHeight(dp) {
    var h = Math.max(0, Number(dp) || 0);
    var vv = viewportKeyboard();
    if (vv > h) h = vv;                       // 两个信号取大，宁可多顶一点
    keyboardDp = h;
    if (h > 0) {
      clearTimeout(keyboardFallbackTimer);
    }
    refreshKeyboardShift();
  }
  /* 最后一道保险：个别 ROM 既不给 IME inset，也不压缩 visualViewport。
     聚焦 0.7 秒后仍然一厘米都没测到，就先按常见键盘高度顶上去，
     等真高度到了再校准——绝不让输入框留在键盘底下。 */
  var keyboardFallbackTimer = 0;
  function scheduleKeyboardFallback() {
    clearTimeout(keyboardFallbackTimer);
    keyboardFallbackTimer = setTimeout(function () {
      if (!isNative || keyboardDp > 0 || !isTextField(document.activeElement)) return;
      keyboardDp = Math.round(window.innerHeight * 0.42);
      revealFocused(document.activeElement);
    }, 700);
  }
  /* 键盘回调与输入框聚焦的先后顺序因机型而异，两个时机都算一次。 */
  document.addEventListener('focusin', function (e) {
    if (!isNative || !isTextField(e.target)) return;
    if (keyboardDp) setTimeout(function () { revealFocused(e.target); }, 60);
    else scheduleKeyboardFallback();
  });
  document.addEventListener('focusout', function () {
    if (!isNative) return;
    clearTimeout(keyboardFallbackTimer);
    setTimeout(function () {
      if (!isTextField(document.activeElement) && keyboardShift !== 0) {
        keyboardShift = 0;
        applyKeyboardShift();
      }
    }, 120);
  });

  /* 麦克风权限：原生桥把请求结果回传到这里，Web 侧仍走浏览器自身权限 */
  var micWaiters = [];
  var micState = 'unknown';
  var voiceCb = null;
  var locationWaiter = null;
  var locationSeq = 0;
  function nativeApi() { return window.ZGAndroid || null; }
  window.ZG_NATIVE = {
    isNative: isNative,
    onKeyboard: setKeyboardHeight,
    onMicrophone: function (state) {
      micState = state || 'unknown';
      var waiters = micWaiters.slice(0);
      micWaiters = [];
      waiters.forEach(function (fn) { try { fn(micState); } catch (e) {} });
    },
    requestMicrophone: function (cb) {
      var api = nativeApi();
      if (!api || typeof api.requestMicrophone !== 'function') {
        cb(micState === 'granted' ? 'granted' : 'unavailable');
        return;
      }
      micWaiters.push(cb || function () {});
      try { api.requestMicrophone(); }
      catch (e) { window.ZG_NATIVE.onMicrophone('denied'); }
    },
    openMicrophoneSettings: function () {
      var api = nativeApi();
      if (api && typeof api.openMicrophoneSettings === 'function') api.openMicrophoneSettings();
    },

    /* ---- 原生系统语音识别（RecognizerIntent，国内安卓无需 GMS） ----
       Java 侧全屏调起系统听写，结果 / 取消 / 错误一次性回传下面的 onVoice*。 */
    isNativeVoiceAvailable: function () {
      var api = nativeApi();
      return !!(api && typeof api.startVoiceRecognition === 'function');
    },
    startVoiceRecognition: function (cb) {
      var api = nativeApi();
      if (!api || typeof api.startVoiceRecognition !== 'function') {
        if (cb && cb.onError) cb.onError('unsupported');
        return false;
      }
      voiceCb = cb || {};
      try { api.startVoiceRecognition(); return true; }
      catch (e) { window.ZG_NATIVE.onVoiceError('error'); return false; }
    },
    onVoiceResult: function (text) {
      var cb = voiceCb; voiceCb = null;
      if (cb && cb.onResult) cb.onResult(String(text || '').trim());
    },
    onVoiceError: function (reason) {
      var cb = voiceCb; voiceCb = null;
      if (cb && cb.onError) cb.onError(String(reason || 'error'));
    },
    onVoiceCancel: function () {
      var cb = voiceCb; voiceCb = null;
      if (cb && cb.onCancel) cb.onCancel();
    },
    clearVoiceCallbacks: function () { voiceCb = null; },

    /* 根页双击返回时的原生退出桥 */
    exitApp: function () {
      var api = nativeApi();
      if (api && typeof api.exitApp === 'function') {
        try { api.exitApp(); } catch (e) {}
      }
    },

    /* 唤起外部 App（地图 / 拨号 / 浏览器）。
       返回 'ok' 表示本机确实有能接的 App，'no' 表示没装，'unavailable' 表示在网页里。
       网页里只能改 location，自定义 scheme 大概会没反应，调用方自己兜底。 */
    openApp: function (uri, pkg) {
      var api = nativeApi();
      if (!api || typeof api.openUri !== 'function') return 'unavailable';
      try { return String(api.openUri(String(uri), pkg ? String(pkg) : '') || ''); }
      catch (e) { return 'no'; }
    },

    /* 这台手机上有没有装某个 App。
       'yes' 装了 / 'no' 没装 / 'unavailable' 在网页里（无从得知）。 */
    hasApp: function (pkg) {
      var api = nativeApi();
      if (!api || typeof api.hasApp !== 'function') return 'unavailable';
      if (!pkg) return 'no';
      try { return String(api.hasApp(String(pkg)) || '') === 'yes' ? 'yes' : 'no'; }
      catch (e) { return 'unavailable'; }
    },

    /* ---- 一次性定位（就近门诊）----
       只在用户点「查询」并同意时取一次，不监听、不上传、不写进记录。 */
    hasLocationPermission: function () {
      var api = nativeApi();
      if (!api || typeof api.requestLocation !== 'function') return 'unavailable';
      try {
        return typeof api.hasLocationPermission === 'function'
          ? String(api.hasLocationPermission() || 'no') : 'no';
      } catch (e) { return 'no'; }
    },
    requestLocation: function (cb) {
      var api = nativeApi();
      if (!api || typeof api.requestLocation !== 'function') { if (cb) cb(null, 'unavailable'); return; }
      var seq = ++locationSeq;
      /* 原生取定位本身有 8 秒超时，但那是在拿到权限之后；权限框不回调的 ROM
         会一直挂着，所以再套 25 秒兜底，保证调用方一定能继续走下去。 */
      var timer = setTimeout(function () {
        if (seq !== locationSeq || locationWaiter !== wrapped) return;
        locationWaiter = null;
        wrapped(null, 'timeout');
      }, 25000);
      function wrapped(coord, state) {
        clearTimeout(timer);
        if (cb) cb(coord, state);
      }
      locationWaiter = wrapped;
      try { api.requestLocation(); }
      catch (e) { clearTimeout(timer); locationWaiter = null; if (cb) cb(null, 'error'); }
    },
    /* 打开系统设置：'app' 应用详情（改权限）/ 'location' 定位服务开关 */
    openSettings: function (kind) {
      var api = nativeApi();
      if (!api || typeof api.openSettings !== 'function') return false;
      try { api.openSettings(String(kind || 'app')); return true; } catch (e) { return false; }
    },
    /* 原生回调：state = gps / cache 才有坐标，其余都是没取到 */
    onLocation: function (lat, lng, state) {
      var cb = locationWaiter; locationWaiter = null;
      if (!cb) return;
      var ok = (state === 'gps' || state === 'cache') && isFinite(lat) && isFinite(lng) && (+lat !== 0);
      cb(ok ? { lat: +lat, lng: +lng } : null, String(state || ''));
    }
  };

  /* ---------------- 缩放 ---------------- */
  function fit() {
    if (keyboardShift > 0) return;   // 键盘期间冻结缩放，避免画板缩小露黑边
    var pad = 0;
    var rect = app.getBoundingClientRect();
    var w = rect.width - pad, h = rect.height - pad;
    var k = Math.min(w / 375, h / 812);
    if (!isFinite(k) || k <= 0) k = 1;
    fitK = k;
    stage.style.transform = 'scale(' + k + ')';
    wrap.style.width = (375 * k) + 'px';
    wrap.style.height = (812 * k) + 'px';
  }
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', function () {
    keyboardShift = 0;
    applyKeyboardShift();
    setTimeout(fit, 160);
  });

  /* ---------------- 状态栏 ---------------- */
  var ICONS = '<span class="sicons">'
    + '<svg width="17" height="11" viewBox="0 0 17 11"><rect x="0" y="7" width="3" height="4" rx="1" fill="currentColor"/><rect x="4.5" y="5" width="3" height="6" rx="1" fill="currentColor"/><rect x="9" y="2.5" width="3" height="8.5" rx="1" fill="currentColor"/><rect x="13.5" y="0" width="3" height="11" rx="1" fill="currentColor" opacity=".4"/></svg>'
    + '<svg width="16" height="11" viewBox="0 0 16 12"><path d="M8 9.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3zM8 5.5c-2 0-3.7.7-5 2l1.6 1.8A4.9 4.9 0 018 7.7c1.3 0 2.5.6 3.4 1.6L13 7.5c-1.3-1.3-3-2-5-2zM8 1C4.7 1 1.8 2.2 0 4.3l1.6 1.8A8.9 8.9 0 018 3.2c2.4 0 4.6 1 6.4 2.9L16 4.3C14.2 2.2 11.3 1 8 1z" fill="currentColor"/></svg>'
    + '<svg width="25" height="12" viewBox="0 0 25 12"><rect x="0.5" y="0.5" width="21" height="11" rx="3.5" fill="none" stroke="currentColor" opacity=".5"/><rect x="2" y="2" width="15" height="8" rx="2" fill="currentColor"/><path d="M23 4v4c1-.3 1.6-1 1.6-2S24 4.3 23 4z" fill="currentColor" opacity=".5"/></svg>'
    + '</span>';

  function clock() {
    var d = new Date();
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  function sbHTML() { return '<span>' + clock() + '</span>' + ICONS; }

  /* 判断一段背景是否深色 → 状态栏/正文用白字 */
  function isDarkBg(src) {
    var parts = src.match(/rgba?\([\d.,\s]+\)/g);
    if (!parts) return false;
    var sum = 0, cnt = 0;
    parts.forEach(function (p) {
      var v = p.match(/[\d.]+/g).map(Number);
      if (v.length > 3 && v[3] === 0) return;
      sum += v[0] * 0.299 + v[1] * 0.587 + v[2] * 0.114;
      cnt++;
    });
    return cnt > 0 && sum / cnt < 118;
  }

  function topDark(el) {
    var sb = el.querySelector('.statusbar');
    if (!sb) return false;
    var n = sb.parentElement;
    while (n) {
      var cs = getComputedStyle(n);
      var src = (cs.backgroundImage && cs.backgroundImage !== 'none')
        ? cs.backgroundImage
        : (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' ? cs.backgroundColor : '');
      if (src) return isDarkBg(src);
      n = n.parentElement;
    }
    return false;
  }

  /* ---------------- 表情 ---------------- */
  /* 按效价分三组：12 张脸差别很细微，分组比换脸更能降低选择成本。
     每组顺序即展示顺序，少/中/多三档都从组头顺次截取，不会漏掉冷门情绪。 */
  var EMO_GROUPS = [
    { k: 'up', t: '亮一点', items: [['😊', '愉悦'], ['🥰', '温暖'], ['💪', '充实'], ['🤗', '被抱住']] },
    { k: 'mid', t: '平常', items: [['😌', '平静'], ['😐', '普通'], ['🌤', '还好'], ['😮‍💨', '松口气']] },
    { k: 'down', t: '沉一点', items: [['😔', '低落'], ['😤', '烦躁'], ['😰', '焦虑'], ['😩', '疲惫'], ['😢', '难过'], ['🥺', '委屈'], ['😶', '麻木'], ['🥹', '想哭'], ['🫠', '快融化'], ['😑', '无语']] }
  ];
  var EMOS = EMO_GROUPS[0].items.slice(0, 4)
    .concat(EMO_GROUPS[1].items.slice(0, 4))
    .concat(EMO_GROUPS[2].items.slice(0, 4));

  /* 6 / 12 / 18 三档 → 每组取前 N 个，保证每档都有正/中/负三类 */
  function emoGroups(n) {
    var per = n === 6 ? 2 : (n === 18 ? 99 : 4);
    var out = [];
    EMO_GROUPS.forEach(function (g) {
      var items = g.items.slice(0, per);
      if (items.length) out.push({ k: g.k, t: g.t, items: items });
    });
    return out;
  }

  /* ---------------- 底栏 ---------------- */
  var TABS = [
    ['home', '首页', 'p08', 'M3 10.5L12 3l9 7.5M5 9.5V21h14V9.5', null],
    ['record', '记录', 'p09', null, 'i-record'],
    ['ai', '棱', 'p10', null, 'i-spark'],
    ['growth', '成长', 'p11', null, 'i-grow'],
    ['mine', '我的', 'p12', null, 'i-mine']
  ];
  function tabSvg(t) {
    return t[4]
      ? '<svg class="ico ico-22"><use href="#' + t[4] + '"/></svg>'
      : '<svg class="ic" width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="' + t[3] +
        '" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  function navHTML(act) {
    var h = '';
    TABS.forEach(function (t) {
      h += '<div class="ti' + (act === t[0] ? ' on' : '') + (t[0] === 'ai' ? ' ai' : '') +
        '" data-go="' + t[2] + '"' + (t[0] === 'ai' ? ' aria-label="和棱对话"' : '') + '>' +
        (t[0] === 'record' ? '<span class="rec">' + tabSvg(t) + '</span>' : tabSvg(t)) +
        '<span class="lb">' + t[1] + '</span></div>';
    });
    return h;
  }

  /* ---------------- 28 屏功能总览 ---------------- */
  var DIRECTORY_GROUPS = [
    ['初次见面', ['p01', 'p02', 'p03', 'p04', 'p05', 'p06', 'p07']],
    ['主要功能', ['p08', 'p09', 'p10', 'p11', 'p12', 'p13', 'p14']],
    ['记录与成长', ['p15', 'p16', 'p17', 'p18', 'p19', 'p20', 'p21']],
    ['照顾与设置', ['p22', 'p23', 'p24', 'p25', 'p26', 'p27', 'p28']]
  ];

  function closeDirectory(root) {
    if (!root) return;
    [].forEach.call(root.querySelectorAll('.directory-mask,.directory-panel'), function (el) { el.remove(); });
  }

  function openDirectory(root) {
    if (!root || root.querySelector('.directory-panel')) return;
    var mask = document.createElement('div');
    mask.className = 'directory-mask';
    mask.dataset.directoryClose = '';
    var panel = document.createElement('section');
    panel.className = 'directory-panel';
    panel.setAttribute('aria-label', '全部功能');
    var html = '<div class="directory-head"><div><h2>全部功能</h2><p>原型中的 28 个界面，都可以从这里打开</p></div>' +
      '<button type="button" class="directory-close" data-directory-close aria-label="关闭">×</button></div>' +
      '<div class="directory-scroll">';
    DIRECTORY_GROUPS.forEach(function (group) {
      html += '<h3>' + group[0] + '</h3><div class="directory-grid">';
      group[1].forEach(function (id) {
        if (!SCREENS[id]) return;
        var title = id === 'p10' ? '棱 · AI 对话' : SCREENS[id].title;
        html += '<button type="button" class="directory-item' + (id === 'p10' ? ' featured' : '') + '" data-go="' + id + '">' +
          '<span>' + id.toUpperCase() + '</span><strong>' + title + '</strong></button>';
      });
      html += '</div>';
    });
    panel.innerHTML = html + '</div>';
    root.appendChild(mask);
    root.appendChild(panel);
  }

  /* ---------------- 持久化 ---------------- */
  var BOOL_GROUPS = [
    ['emo', '.emo', 'sel'],
    ['sw', '.sw', 'on'],
    ['chk', '[data-chk]', 'done'],
    ['seg', '.seg span', 'on'],
    ['chip', '.cs-chip', 'sel'],
    ['opt', '.cs-opt', 'sel']
  ];
  var KEY = function (id) { return 'zg.ui.' + id; };

  /* 稳定 key：优先用 id / name / placeholder / data-chk / 文案，最后才退化到序号。
     这样以后插删元素不会让整屏状态错位（v1 之前存的是纯数组，保留兼容）。 */
  function baseKey(el, i) {
    if (el.id) return el.id;
    var a = el.getAttribute('name') || el.getAttribute('placeholder')
      || el.getAttribute('data-chk') || el.dataset.fold;
    if (a && a.length < 80) return a;
    var t = (el.textContent || '').trim();
    if (t && t.length <= 12) return t;
    return 'i' + i;
  }
  function tagKeys(root, selector) {
    var used = {};
    [].forEach.call(root.querySelectorAll(selector), function (el, i) {
      var k = baseKey(el, i);
      while (used[k]) k = k + '@' + i;
      used[k] = 1;
      el.dataset.zk = k;
    });
  }
  function tagAll(root) {
    BOOL_GROUPS.forEach(function (g) { tagKeys(root, g[1]); });
    tagKeys(root, 'input.inp,textarea');
    tagKeys(root, 'input.rng');
    tagKeys(root, '[data-fold]');
  }
  function readVal(saved, el, i) {
    return Array.isArray(saved) ? saved[i] : (saved && saved[el.dataset.zk]);
  }

  function collect(root) {
    var st = { v: 2 };
    BOOL_GROUPS.forEach(function (g) {
      st[g[0]] = {};
      [].forEach.call(root.querySelectorAll(g[1]), function (el) {
        /* 行动勾选的真相在 records 里，不往界面快照里存一份会过期的副本 */
        if (g[0] === 'chk' && String(el.dataset.zk || '').indexOf('act:') === 0) return;
        st[g[0]][el.dataset.zk] = el.classList.contains(g[2]) ? 1 : 0;
      });
    });
    st.inp = {};
    [].forEach.call(root.querySelectorAll('input.inp,textarea'), function (el) {
      st.inp[el.dataset.zk] = el.value;
    });
    st.rng = {};
    [].forEach.call(root.querySelectorAll('input.rng'), function (el) {
      st.rng[el.dataset.zk] = { v: el.value, bg: el.style.background };
    });
    st.fold = {};
    [].forEach.call(root.querySelectorAll('[data-fold]'), function (el) {
      var t = document.getElementById(el.dataset.fold);
      st.fold[el.dataset.zk] = t && t.style.display === 'block' ? 1 : 0;
    });
    return st;
  }

  function save(root) {
    try { localStorage.setItem(KEY(root.dataset.pid), JSON.stringify(collect(root))); } catch (e) {}
  }

  function restore(root) {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(KEY(root.dataset.pid)) || 'null'); } catch (e) { raw = null; }
    if (!raw) return;

    BOOL_GROUPS.forEach(function (g) {
      var list = root.querySelectorAll(g[1]);
      [].forEach.call(list, function (el, i) {
        /* 行动行不认旧界面快照，只认 store 重绘出来的结果 */
        if (g[0] === 'chk' && String(el.dataset.zk || '').indexOf('act:') === 0) return;
        /* 必须按保存值「有则亮、无则灭」。原来只 add 不 remove：模板里写死 on 的
           元素（如成长页「周报」）即使用户点了别的、存成 0，恢复时仍留着 on，
           结果「周报」「月报」两个一起亮。这里改成显式 toggle，互斥控件就对了。 */
        var v = readVal(raw[g[0]], el, i);
        if (v === undefined) return;   // 旧数据没有该 key，保持模板默认
        el.classList.toggle(g[2], !!v);
        if (g[0] === 'chk') {
          var b = el.querySelector('.box');
          if (b) b.classList.toggle('done', !!v);
        }
      });
    });

    [].forEach.call(root.querySelectorAll('input.inp,textarea'), function (el, i) {
      var v = readVal(raw.inp, el, i);
      if (typeof v === 'string') el.value = v;
    });

    [].forEach.call(root.querySelectorAll('input.rng'), function (el, i) {
      var r = readVal(raw.rng, el, i);
      if (!r) return;
      el.value = r.v;
      if (r.bg) el.style.background = r.bg;
      var wrapEl = el.closest('.rng-wrap');
      var lb = wrapEl && wrapEl.querySelector('.rv');
      if (lb) lb.textContent = el.value;
    });

    [].forEach.call(root.querySelectorAll('[data-fold]'), function (el, i) {
      if (!readVal(raw.fold, el, i)) return;
      var t = document.getElementById(el.dataset.fold);
      if (t) {
        t.style.display = 'block';
        el.textContent = '－ 收起';
      }
    });
  }

  /* ---------------- 手账主题：浅色屏换肤 + 光棱崽点缀 ---------------- */
  /* 深色沉浸屏保留原意境，不铺手账纸 */
  var DARK_PAGES = { p01:1, p02:1, p03:1, p04:1, p05:1, p06:1, p07:1, p22:1, p27:1, p28:1 };
  /* 光棱崽形象资源 */
  var GLZ = {
    happy: 'assets/design/glz-happy-lively.png',
    calm:  'assets/design/glz-calm-lively.png',
    low:   'assets/design/glz-low-lively.png',
    sleep: 'assets/design/glz-sleep-lively.png'
  };
  /* 对话头像专用：从四态原图裁出角色主体，缩到小尺寸仍能看清脸 */
  var GLZ_AVATAR = {
    happy: 'assets/design/avatar/glz-happy.png',
    calm:  'assets/design/avatar/glz-calm.png',
    low:   'assets/design/avatar/glz-low.png',
    sleep: 'assets/design/avatar/glz-sleep.png'
  };
  function glzSticker(mood, extraCls) {
    return '<div class="glz-sticker' + (extraCls ? ' ' + extraCls : '') + '">' +
      '<img src="' + GLZ[mood] + '" alt=""></div>';
  }
  /* 棱的对话头像：默认平静，随语气切换四态 */
  function avatarMood(text) {
    var t = String(text || '');
    if (/睡不着|睡吧|晚安|好梦|梦里|困得|想睡|去睡/.test(t)) return 'sleep';
    if (/难过|低落|委屈|孤独|心疼|很抱歉|难受|伤心/.test(t)) return 'low';
    if (/太好了|恭喜|真棒|开心|高兴|惊喜|闪闪|了不起/.test(t)) return 'happy';
    return 'calm';
  }
  function glzAvatar(mood) {
    var src = GLZ_AVATAR[mood] || GLZ_AVATAR.calm;
    return '<span class="ai-dot glz-ava"><img src="' + src + '" alt="棱"></span>';
  }
  window.ZG_AVATAR = {
    html: glzAvatar,
    mood: avatarMood,
    src: function (mood) { return GLZ_AVATAR[mood] || GLZ_AVATAR.calm; }
  };

  /* 把原型里"横平竖直"的卡片拆成手账拼贴：错落、胶带、手写批注 */
  function findBlock(root, text) {
    var nodes = root.querySelectorAll('div,span');
    for (var i = 0; i < nodes.length; i++) {
      var t = (nodes[i].textContent || '').trim();
      if (t && t.length < 90 && t.indexOf(text) > -1) return nodes[i];
    }
    return null;
  }
  function climbToScroll(node, sc) {
    while (node && node.parentElement && node.parentElement !== sc) node = node.parentElement;
    return node && node.parentElement === sc ? node : null;
  }
  function scribbleAfter(sc, anchor, text, right) {
    var block = climbToScroll(anchor, sc);
    if (!block) return;
    var s = document.createElement('div');
    s.className = 'pz-scribble' + (right ? ' right' : '');
    s.textContent = text;
    sc.insertBefore(s, block.nextSibling);
  }
  var SCRIBBLES = {
    p08: [['今天感觉怎么样', '不用数连续多少天 ✿', false]],
    p09: [['现在，你是什么天气', '选一个最接近的就好。', false]],
    p11: [
      ['这周的你', '下雨的日子，也算数 ✿', false],
      ['你发现过的韧性', '你看，你一直在往前走。', false],
      ['你的光', '空着的日子，不用补。', true]
    ],
    p12: [['成长中的自己', '慢慢长成自己喜欢的样子。', false]],
    p17: [['这一周的你', '这一周，辛苦了。', true]],
    p19: [['12月9日', '起伏也是活着的样子。', false]],
    p20: [['你的第一条记录', '每一步都算数。', false]],
    p21: [['此刻只需要照顾好自己', '先把自己照顾好。', false]]
  };
  function decoratePaper(el, id) {
    var sc = el.querySelector('div[style*="overflow-y:auto"]');
    if (!sc) return;

    /* 直接子元素交错倾斜；有底色的才贴成卡片，纯文字保留"写在纸上" */
    [].slice.call(sc.children).forEach(function (b, i) {
      if (b.classList.contains('dock') || getComputedStyle(b).position === 'absolute') return;
      b.classList.add('pz-block', i % 2 ? 'pz-r' : 'pz-l');
      var st = b.getAttribute('style') || '';
      var isCard = /(background|border|box-shadow|card)/i.test(st) ||
        /(^|\s)(card|ai-card|res-card|quote-card|soft-entry)(\s|$)/.test(b.className);
      var keepDark = b.getAttribute('data-go') === 'p27' || /gmap|263B4E|radial-gradient\(ellipse/i.test(st);
      if (isCard && !keepDark && !b.classList.contains('glz-hero')) {
        b.classList.add('pz-card');
        var tape = document.createElement('i');
        tape.className = 'pz-tape' + (i % 4 === 2 ? ' pz-tape-blue' : '');
        b.insertBefore(tape, b.firstChild);
      }
    });

    /* 手写批注独立成行，绝不压在内容上 */
    (SCRIBBLES[id] || []).forEach(function (row) {
      var anchor = findBlock(sc, row[0]);
      if (anchor) scribbleAfter(sc, anchor, row[1], row[2]);
    });

    /* 成长页：光棱崽从纸页上探出来 */
    if (id === 'p11') {
      var first = sc.firstElementChild;
      var hero = document.createElement('div');
      hero.className = 'glz-hero';
      hero.innerHTML = glzSticker('calm') +
        '<div class="glz-note">慢慢来，<br>光会跟上。</div>';
      if (first) sc.insertBefore(hero, first);
    }

    /* 我的页：头像旁贴一只开心的光棱崽 */
    if (id === 'p12') {
      var head = el.querySelector('div[style*="height:190px"]');
      if (head) {
        var holder = document.createElement('div');
        holder.style.cssText = 'position:absolute;right:14px;top:62px;width:92px;height:92px;pointer-events:none;z-index:3';
        holder.innerHTML = glzSticker('happy');
        head.appendChild(holder);
      }
    }
  }

  function applyTheme(el, id) {
    /* 浅色屏铺手账纸 */
    if (!DARK_PAGES[id]) {
      el.classList.add('paper-screen');
      decoratePaper(el, id);
    }

    /* 对话页：左上补真实返回口；标题棱镜换成光棱崽头像 */
    if (id === 'p10') {
      var nav = el.querySelector('.navbar');
      if (nav && !nav.querySelector('[data-back]')) {
        var back = document.createElement('span');
        back.className = 'nback chat-back';
        back.dataset.back = '';
        back.setAttribute('aria-label', '返回');
        back.innerHTML = '<svg class="ico"><use href="#i-back"/></svg>';
        nav.insertBefore(back, nav.firstChild);
        var menu = nav.querySelector('svg[data-go="p16"]');
        if (menu) {
          menu.style.position = 'absolute';
          menu.style.right = '48px';
          menu.style.top = '50%';
          menu.style.transform = 'translateY(-50%)';
        }
      }
      var lens = el.querySelector('.navbar .lens');
      if (lens) {
        lens.innerHTML = '<img src="' + GLZ_AVATAR.calm + '" alt="棱" style="width:100%;height:100%;object-fit:contain;display:block">';
        lens.style.cssText += ';width:40px;height:40px;background:#FDF3E3;border:1px solid #EADCC8;border-radius:12px;overflow:visible';
      }
      /* 原型里写死的橙色三角头像（引用消息 + 示例气泡）统一换成光棱崽
         静态示例一律用平静态：欢迎语配睡觉/低落表情会很怪；动态消息才按语气切换 */
      [].forEach.call(el.querySelectorAll('svg polygon[points="26,6 46,42 6,42"]'), function (poly) {
        var svg = poly.parentNode;
        var holder = svg && svg.parentNode;
        if (!holder || !holder.parentNode) return;
        var wrap = document.createElement('span');
        wrap.className = 'ai-dot glz-ava';
        wrap.innerHTML = '<img src="' + GLZ_AVATAR.calm + '" alt="棱">';
        holder.parentNode.replaceChild(wrap, holder);
      });
    }

    /* 轻记弹窗：右上角关闭，回到真正打开它的页面 */
    if (id === 'p13') {
      var sheet = el.querySelector('.sheet');
      if (sheet && !sheet.querySelector('[data-back]')) {
        var x = document.createElement('span');
        x.className = 'sheet-back';
        x.dataset.back = '';
        x.setAttribute('aria-label', '关闭');
        x.textContent = '×';
        sheet.appendChild(x);
      }
    }

    /* 致谢页 / 呼吸页 / 倾诉页：把写死的出口改成真实返回 */
    if (id === 'p15') {
      var sb = el.querySelector('.statusbar');
      if (sb && !el.querySelector('[data-back]')) {
        var simpleBack = document.createElement('div');
        simpleBack.className = 'simple-back';
        simpleBack.dataset.back = '';
        simpleBack.innerHTML = '<svg class="ico"><use href="#i-back"/></svg><span>返回</span>';
        el.insertBefore(simpleBack, sb.nextSibling);
      }
    }
    if (id === 'p22') {
      var endBreath = el.querySelector('.navbar [data-go="p21"]');
      if (endBreath) {
        endBreath.dataset.back = '';
        endBreath.removeAttribute('data-go');
      }
    }
    if (id === 'p28') {
      var endVent = el.querySelector('.speak-screen [data-go="p10"]');
      if (endVent) {
        endVent.dataset.back = '';
        endVent.removeAttribute('data-go');
      }
    }

    /* 首页：在洞察卡前插一段光棱崽 hero + 手写批注 */
    if (id === 'p08') {
      var ai = el.querySelector('.ai-card');
      if (ai) {
        var hero = document.createElement('div');
        hero.className = 'glz-hero';
        hero.innerHTML = glzSticker('happy') +
          '<div class="glz-note">今天不用<br>做得更好。</div>';
        ai.parentElement.insertBefore(hero, ai);
      }
    }

    /* 地图页：光棱崽只在真有记录时出现，表情跟随最近一条记录的天气 */
    if (id === 'p27') {
      var gmap = el.querySelector('.gmap');
      var store = window.ZG_STORE;
      var rec = store && store.list()[0];
      if (gmap && rec) {
        var w = store.weatherOf(rec.label || '', rec.text || '');
        var mood = w && w.kind === 'rain' ? 'low' : (w && w.kind === 'sun' ? 'happy' : 'calm');
        var holder = document.createElement('div');
        holder.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:6';
        holder.innerHTML = glzSticker(mood);
        gmap.appendChild(holder);
      }
    }
  }

  /* ---------------- 路由 ---------------- */
  var currentEl = null;
  var currentId = null;
  var cleanups = [];

  var TAB_IDS = {};
  TABS.forEach(function (t) { TAB_IDS[t[2]] = 1; });

  /* 深链直达、没有上一步时的兜底：回到这个页面逻辑上的来源 */
  var BACK_FALLBACK = {
    p02: 'p01', p03: 'p02', p04: 'p03', p05: 'p04', p06: 'p05',
    p09: 'p08', p13: 'p08', p14: 'p08', p15: 'p09',
    p16: 'p10', p17: 'p11', p18: 'p11', p19: 'p11', p20: 'p11',
    p21: 'p08', p22: 'p21', p23: 'p21', p24: 'p12', p25: 'p12',
    p26: 'p12', p27: 'p11', p28: 'p10'
  };
  var navStack = [];
  var currentDepth = 0;
  /* 每屏的滚动位置：进子页前记下，返回重建后还原，避免回到最上方。
     按屏 id 存，进同一屏的多个子页来回都记住各自那一次的位置。 */
  var scrollMemo = {};
  function scrollerOf(el) {
    if (!el) return null;
    var list = el.querySelectorAll('div[style*="overflow-y:auto"]');
    for (var i = 0; i < list.length; i++) {
      if (list[i].scrollHeight > list[i].clientHeight + 4) return list[i];
    }
    return null;
  }
  function saveScroll() {
    if (!currentEl || !currentId) return;
    var sc = scrollerOf(currentEl);
    if (sc) scrollMemo[currentId] = sc.scrollTop;
  }
  function restoreScroll(el, id) {
    var top = scrollMemo[id];
    if (!top) return;
    var sc = scrollerOf(el);
    if (sc) sc.scrollTop = top;
  }

  function parseHash() {
    var id = (location.hash || '').replace(/^#\/?/, '');
    return SCREENS[id] ? id : null;
  }

  function readState() {
    var s = history.state;
    return s && typeof s.zgDepth === 'number' ? s : null;
  }

  /* 每次跳转都带上深度，浏览器前进/后退和 App 内返回就能对齐 */
  function commit(id, mode) {
    lastBackAt = 0;   // 换页后根页的「再按一次退出」计时作废
    if (mode === 'push') {
      currentDepth += 1;
      navStack = navStack.slice(0, currentDepth);
      navStack[currentDepth] = id;
      history.pushState({ zgDepth: currentDepth, zgId: id }, '', '#/' + id);
    } else {
      navStack[currentDepth] = id;
      navStack = navStack.slice(0, currentDepth + 1);
      history.replaceState({ zgDepth: currentDepth, zgId: id }, '', '#/' + id);
    }
    render();
  }

  /* 底栏 tab 是平级入口，互相切换不堆历史；从列表/目录进同一页面仍可返回 */
  function go(id, opts) {
    if (!SCREENS[id] || id === currentId) return;
    opts = opts || {};
    var replace = opts.replace || (opts.tab && !!TAB_IDS[id]);
    commit(id, replace ? 'replace' : 'push');
  }

  /* 手动改地址栏：当作新的一跳 */
  function syncStack(id) {
    if (readState() && history.state.zgId === id) return;
    currentDepth += 1;
    navStack = navStack.slice(0, currentDepth);
    navStack[currentDepth] = id;
    history.replaceState({ zgDepth: currentDepth, zgId: id }, '', '#/' + id);
  }

  /* 真实返回：优先回到上一屏；没有上一步时才用页面默认来源 */
  function back() {
    if (currentDepth > 0 && readState()) { history.go(-1); return; }
    var fallback = BACK_FALLBACK[currentId] || 'p08';
    if (fallback === currentId) return;
    go(fallback, { replace: true });
  }

  /* 系统返回键 / 侧滑手势：统一走 App 自己的导航栈，
     不再让 BridgeActivity 默认 finish() 直接退桌面。 */
  var ROOT_IDS = { p01: 1, p08: 1 };
  var lastBackAt = 0;
  function handleSystemBack() {
    /* 从带键盘的输入态返回：先复位位移，画板回到原位 */
    if (keyboardShift !== 0) { keyboardShift = 0; applyKeyboardShift(); }
    keyboardDp = 0;

    if (!ROOT_IDS[currentId]) {
      /* 离开根页/子页后不残留上次的双击计时 */
      lastBackAt = 0;
      /* 子页：back() 内部会自动区分 history.go(-1) 与 BACK_FALLBACK 深链兜底 */
      back();
      return;
    }
    /* 根页：单击只提示，双击才退出，避免误触 */
    var now = Date.now();
    if (now - lastBackAt < 2500) {
      lastBackAt = 0;
      window.ZG_NATIVE.exitApp();
      return;
    }
    lastBackAt = now;
    toastMessage('再按一次退出');
  }

  function later(fn, ms) {
    var t = setTimeout(fn, ms);
    cleanups.push(function () { clearTimeout(t); });
    return t;
  }

  function mount(id) {
    var s = SCREENS[id];
    if (window.ZG_AI) window.ZG_AI.stopSpeak();
    var el = document.createElement('div');
    el.className = 'phone app-screen in ' + (s.cls || '');
    el.dataset.pid = id;
    if (s.style) el.setAttribute('style', s.style);
    el.innerHTML = s.html;

    /* 手账主题换肤 + 光棱崽点缀 */
    applyTheme(el, id);

    /* 状态栏 */
    [].forEach.call(el.querySelectorAll('.statusbar'), function (sb) { sb.innerHTML = sbHTML(); });

    /* 返回箭头图标 */
    [].forEach.call(el.querySelectorAll('.nback'), function (b) {
      b.innerHTML = '<svg class="ico"><use href="#i-back"/></svg>';
    });

    /* 表情网格：数量由「我的 → 情绪标签数量」设置决定（少6/中12/多18） */
    [].forEach.call(el.querySelectorAll('[data-emo]'), function (g) {
      var n = 12;
      try {
        var s = JSON.parse(localStorage.getItem('zg.settings.v1') || '{}');
        if (s.emojiCount === 6) n = 6; else if (s.emojiCount === 18) n = 18;
      } catch (e) {}
      var pool = emoGroups(n);
      g.innerHTML = pool.map(function (grp) {
        var cells = grp.items.map(function (e) {
          var tint = ZG_EMO.tint(e[1] || e[0]);
          return '<div class="emo" data-emoji="' + e[0] + '" data-label="' + e[1] + '"' +
            (tint ? ' style="--emo-tint:' + tint + '"' : '') + '>' +
            '<span class="e-ic">' + ZG_EMO.html(e[1] || e[0], 52) + '</span>' +
            '<span class="e-lb">' + e[1] + '</span></div>';
        }).join('');
        return '<div class="emo-grp g-' + grp.k + '">' +
          '<span class="emo-grp-t">' + grp.t + '</span>' +
          '<div class="emo-grp-cells" style="--cols:' + Math.min(4, grp.items.length) + '">' + cells + '</div>' +
          '</div>';
      }).join('');
      /* 18 档一格放不下：网格内部滚动，浓度滑块和按钮仍然留在原位 */
      var total = 0;
      pool.forEach(function (grp) { total += grp.items.length; });
      if (total > 12) {
        g.classList.add('emo-many');
        var sheet = g.closest('.sheet');
        if (sheet) sheet.style.height = '90%';
      }
    });

    /* 底栏 */
    var navName = id === 'p10' ? 'ai' : s.nav;
    if (navName) {
      var nav = document.createElement('nav');
      nav.className = 'bnav';
      nav.dataset.nav = navName;
      nav.innerHTML = navHTML(navName);
      el.appendChild(nav);
    }

    /* 滑动条初始态 */
    [].forEach.call(el.querySelectorAll('.rng'), function (r) {
      var upd = function () {
        var p = ((r.value - r.min) / (r.max - r.min)) * 100;
        r.style.background = 'linear-gradient(to right,var(--primary) ' + p + '%,var(--border) ' + p + '%)';
        var wrapEl = r.closest('.rng-wrap');
        var lb = wrapEl && wrapEl.querySelector('.rv');
        if (lb) lb.textContent = r.value;
      };
      r.addEventListener('input', function () { upd(); save(el); });
      upd();
    });

    tagAll(el);
    restore(el);

    /* 挂载：先记下当前屏的滚动位置，再换页 */
    if (currentEl) {
      saveScroll();
      var old = currentEl;
      old.classList.remove('in');
      old.classList.add('out');
      setTimeout(function () { old.remove(); }, 210);
    }
    stage.appendChild(el);
    var ownCs = getComputedStyle(el);
    if (isDarkBg(ownCs.backgroundImage !== 'none' ? ownCs.backgroundImage : ownCs.backgroundColor)) {
      el.classList.add('dark-page');
    }
    if (topDark(el)) el.classList.add('dark-top');

    /* 滚动区内的底部悬浮按钮 → 吸底，避免遮挡最后一行 */
    [].forEach.call(el.querySelectorAll('div[style*="overflow-y:auto"]'), function (sc) {
      [].forEach.call(sc.children, function (f) {
        var cs = getComputedStyle(f);
        if (cs.position === 'absolute' && cs.bottom === '0px') f.classList.add('dock');
      });
    });

    /* 上一屏清场 */
    cleanups.forEach(function (f) { try { f(); } catch (e) {} });
    cleanups = [];

    currentEl = el;
    currentId = id;

    initScreen(el, id);
    /* 内容渲染完（含真数据回灌、flex 撑高）后再还原滚动位置 */
    restoreScroll(el, id);
  }

  /* ---------------- 各屏专属行为 ---------------- */
  function initScreen(el, id) {
    /* 功能层：真记录回灌 + 记录采集 + 交互收口 */
    if (window.ZG_FEATURES) window.ZG_FEATURES.apply(el, id);
    /* 陪伴层：极速记录 / 情绪颗粒度 / 棱的回应 / 可关闭建议 / 年度格子 / 场景入口 */
    if (window.ZG_COMPANION) window.ZG_COMPANION.apply(el, id);
    /* 桌面层：首页第二页「这周」与左右翻页手势（必须在陪伴层注入之后） */
    if (window.ZG_DESK) window.ZG_DESK.apply(el, id);
    /* 本地真实音频：柔软空间与呼吸页共用一套播放器 */
    if (window.ZG_AUDIO) {
      window.ZG_AUDIO.apply(el, id);
      cleanups.push(function () { window.ZG_AUDIO.leave(); });
    }

    /* 语义补齐：必须放在各层注入之后，否则补的是还没生成的节点 */
    syncA11y(el);

    /* 完成页：让「第一次记录」发生在进首页之前。
       原来这里只有一个「进入折光」，用户走完七屏手里还是空的，
       首页几张卡全是空态——第一印象就是「这东西还没东西可看」。 */
    if (id === 'p07') {
      var pick = el.querySelector('[data-quick-pick]');
      if (pick) {
        pick.addEventListener('click', function (e) {
          var c = e.target && e.target.closest ? e.target.closest('[data-mood]') : null;
          if (!c) return;
          var label = c.dataset.mood || '';
          if (window.ZG_STORE && label && !pick.dataset.done) {
            pick.dataset.done = '1';
            window.ZG_STORE.add({
              type: 'mood', label: label, emoji: c.dataset.emoji || '',
              chips: [], text: '', quick: true, source: 'onboard'
            });
            toastMessage('记下了 · ' + label + '，这是你的第一条');
            setTimeout(function () { go('p08'); }, 480);
          } else {
            go('p08');
          }
        });
      }
    }

    /* 「我的」置顶全部功能入口，避免二级页面只能靠隐蔽链接发现 */
    if (id === 'p12') {
      var recordBox = el.querySelector('.gtitle + div');
      if (recordBox) {
        var entry = document.createElement('div');
        entry.className = 'row';
        entry.dataset.directory = '';
        entry.innerHTML = '<span class="ric" style="background:var(--orange-bg);color:var(--primary-deep)">' +
          '<svg class="ico"><use href="#i-grid"/></svg></span><span class="rt">全部功能</span>' +
          '<span class="rv">28 个原型界面</span><span class="ra">›</span>';
        recordBox.insertBefore(entry, recordBox.firstChild);
      }
    }

    if (window.ZG_AI) {
      if (id === 'p10') {
        window.ZG_AI.mountChat(el);
        if (window.ZG_FEATURES) window.ZG_FEATURES.favorites(el, 'p10');
        /* 「记录时语音输入」关闭时隐藏长按说入口 */
        try {
          var vs = JSON.parse(localStorage.getItem('zg.settings.v1') || '{}');
          if (vs.voiceInput === 0) {
            var vbtn = el.querySelector('[data-go="p28"]');
            if (vbtn) vbtn.style.display = 'none';
          }
        } catch (e) {}
      }
      if (id === 'p24') window.ZG_AI.mountSettings(el);
    }
    /* P28 倾诉：先申请麦克风权限，再开始听；离开时用真实返回栈，不往栈里塞 p10 */
    if (id === 'p28' && window.ZG_VOICE) {
      cleanups.push(window.ZG_VOICE.mountVent(el, back));
      return;
    }

    /* P01 开场视频：只在第一次进入时播放，之后直达首页 */
    if (id === 'p01') {
      var leave = function () {
        try { localStorage.setItem('zg.splash.seen', '1'); } catch (e) {}
        if (currentId === 'p01') go('p08');
      };
      var seen = false;
      try { seen = localStorage.getItem('zg.splash.seen') === '1'; } catch (e) {}
      if (seen) { leave(); return; }
      var v = document.createElement('video');
      v.className = 'splash-video';
      v.src = 'assets/open.mp4';
      v.muted = true;
      v.playsInline = true;
      v.setAttribute('playsinline', '');
      v.setAttribute('webkit-playsinline', '');
      v.autoplay = true;
      el.insertBefore(v, el.firstChild);
      v.addEventListener('loadeddata', function () {
        v.classList.add('ready');
        v.play().catch(function () {});
      }, { once: true });
      v.addEventListener('ended', function () { later(leave, 620); }, { once: true });
      v.addEventListener('error', function () { later(leave, 1800); }, { once: true });
      later(leave, 7000);
      return;
    }

    /* P02 引导轮播 */
    var track = el.querySelector('#p02track');
    if (track) {
      var dots = el.querySelectorAll('#p02dots i');
      var btn = el.querySelector('#p02btn');
      var idx = 0;
      var render = function () {
        track.style.transform = 'translateX(-' + (idx * 375) + 'px)';
        [].forEach.call(dots, function (d, i) { d.classList.toggle('on', i === idx); });
        if (btn) btn.textContent = idx === 2 ? '开始使用' : '下一步';
      };
      if (btn) {
        btn.addEventListener('click', function () {
          if (idx < 2) { idx++; render(); } else { go('p03'); }
        });
      }
      [].forEach.call(dots, function (d, i) {
        d.addEventListener('click', function () { idx = i; render(); });
      });
      render();
    }

    /* P03 注册/登录 */
    var tabs = el.querySelectorAll('#p03tab span');
    [].forEach.call(tabs, function (s) {
      s.addEventListener('click', function () {
        [].forEach.call(tabs, function (x) { x.classList.remove('on'); });
        s.classList.add('on');
        [].forEach.call(el.querySelectorAll('.p03-pane'), function (p) { p.classList.remove('on'); });
        var pane = el.querySelector('#pane-' + s.dataset.pane);
        if (pane) pane.classList.add('on');
      });
    });

    /* P22 4-7-8 呼吸 */
    var phaseEl = el.querySelector('#p18phase');
    if (phaseEl) {
      var num = el.querySelector('#p18num');
      var round = el.querySelector('#p18round');
      var bar = el.querySelector('#p18bar');
      var SEQ = [['吸气', 4], ['屏住', 7], ['呼气', 8]];
      var si = 0, cnt = SEQ[0][1], rd = 1, tick = 0;
      var timer = setInterval(function () {
        cnt--;
        if (cnt <= 0) {
          si = (si + 1) % 3;
          if (si === 0) { rd = rd % 4 + 1; if (round) round.textContent = rd; }
          phaseEl.textContent = SEQ[si][0];
          cnt = SEQ[si][1];
        }
        if (num) num.textContent = cnt;
        tick++;
        if (bar) bar.style.width = Math.min(100, ((rd - 1) * 19 + (tick % 19) / 19 * 19 + 5)) + '%';
      }, 1000);
      cleanups.push(function () { clearInterval(timer); });

      /* 暂停 / 继续：真实控制计时器，不再只弹演示 toast */
      var pauseBtn = el.querySelector('[data-toast="已暂停（演示）"]');
      if (pauseBtn) {
        pauseBtn.removeAttribute('data-toast');
        var paused = false;
        pauseBtn.addEventListener('click', function () {
          paused = !paused;
          if (paused) clearInterval(timer);
          else timer = setInterval(function () {
            cnt--;
            if (cnt <= 0) {
              si = (si + 1) % 3;
              if (si === 0) { rd = rd % 4 + 1; if (round) round.textContent = rd; }
              phaseEl.textContent = SEQ[si][0];
              cnt = SEQ[si][1];
            }
            if (num) num.textContent = cnt;
            tick++;
            if (bar) bar.style.width = Math.min(100, ((rd - 1) * 19 + (tick % 19) / 19 * 19 + 5)) + '%';
          }, 1000);
          pauseBtn.innerHTML = paused
            ? '<svg width="18" height="18" viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg>'
            : '<svg width="18" height="18" viewBox="0 0 24 24"><rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor"/></svg>';
          pauseBtn.setAttribute('aria-label', paused ? '继续' : '暂停');
        });
      }
    }
  }

  /* ---------------- Toast ---------------- */
  function toastMessage(msg, ms) {
    var root = document.querySelector('.app-screen.in') || document.querySelector('.app-screen');
    if (!root) return;
    var t = root.querySelector('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; root.appendChild(t); }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._tm);
    t._tm = setTimeout(function () { t.classList.remove('show'); }, ms || 1600);
  }

  /* 存储层报错：写不进去、或者快写满了。这两件事必须让用户看见——
     「界面说记下了、其实没落盘」是本机优先的产品最不能有的错。
     延迟 240ms 再提示：写入失败往往紧跟在一次「记下了」之后，晚一步说
     才不会反过来被那句成功提示盖掉。 */
  window.addEventListener('zg:storage-full', function () {
    setTimeout(function () {
      toastMessage('这次没记下：本机存储满了。先到「我的 → 数据导出」备份，再清除旧记录。', 5000);
    }, 240);
  });
  window.addEventListener('zg:storage-near', function (e) {
    var d = (e && e.detail) || {};
    if (d.stage >= 2) toastMessage('存储快满了，尽快导出一份备份。', 3200);
    else toastMessage('记录已用到本机存储的 ' + Math.round((d.used || 0) * 100) + '%，建议导出一份备份。', 2800);
  });
  function showToast(el) { toastMessage(el.dataset.toast || ''); }

  /* ---------------- 全局事件委托 ---------------- */
  document.addEventListener('click', function (e) {
    var t = e.target;

    /* 返回：回到真正的上一屏，而不是原型里写死的来源 */
    var backEl = t.closest('[data-back],.nback');
    if (backEl) { back(); return; }

    /* 折叠 */
    var fold = t.closest('[data-fold]');
    if (fold) {
      var target = document.getElementById(fold.dataset.fold);
      if (target) {
        var open = target.style.display !== 'none';
        target.style.display = open ? 'none' : 'block';
        var lab = fold.querySelector('.zg-more-label');
        if (lab) {
          lab.textContent = open ? '想多说点吗？' : '收起补充';
          fold.classList.toggle('open', !open);
        } else {
          fold.textContent = open ? '＋ 想多说点吗？' : '－ 收起';
        }
        save(fold.closest('.app-screen'));
        /* 补充内容在滚动区下方，展开后带过去，避免点了却像没反应 */
        if (fold.dataset.fold === 'p05more' && !open) {
          setTimeout(function () { target.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 60);
        }
      }
      return;
    }

    /* 全部功能目录 */
    var closeDir = t.closest('[data-directory-close]');
    if (closeDir) { closeDirectory(closeDir.closest('.app-screen')); return; }
    var openDir = t.closest('[data-directory]');
    if (openDir) { openDirectory(openDir.closest('.app-screen')); return; }

    /* 路由跳转 */
    var goEl = t.closest('[data-go]');
    if (goEl) {
      closeDirectory(goEl.closest('.app-screen'));
      go(goEl.dataset.go, goEl.closest('.bnav') ? { tab: true } : null);
      return;
    }

    /* 轻提示 */
    var toastEl = t.closest('[data-toast]');
    if (toastEl) { showToast(toastEl); return; }

    var root = t.closest('.app-screen');
    if (!root) return;

    /* 单选：冷启动标签 / 选项 */
    var chip = t.closest('.cs-chip');
    if (chip) { chip.classList.toggle('sel'); save(root); return; }

    var opt = t.closest('.cs-opt');
    if (opt) {
      [].forEach.call(opt.parentElement.querySelectorAll('.cs-opt'), function (o) { o.classList.remove('sel'); });
      opt.classList.add('sel');
      save(root);
      return;
    }

    /* 行动勾选：首页那张卡片直接落一条真实记录，取消就撤回，
       重绘 / 换页回来都还在，「还没记过」也会当场变成「今天做过」 */
    var chk = t.closest('[data-chk]');
    if (chk) {
      var chkKey = chk.getAttribute('data-chk') || '';
      var willDone = !chk.classList.contains('done');
      chk.classList.toggle('done', willDone);
      var b = chk.querySelector('.box');
      if (b) b.classList.toggle('done', willDone);
      if (chkKey.indexOf('act:') === 0 && (root.dataset.pid === 'p08' || root.dataset.pid === 'p14') &&
        window.ZG_FEATURES && window.ZG_FEATURES.setActionDone) {
        window.ZG_FEATURES.setActionDone(chkKey.slice(4), willDone, root);
        return;
      }
      save(root);
      return;
    }

    /* 分段切换 */
    var seg = t.closest('.seg span');
    if (seg) {
      [].forEach.call(seg.parentElement.querySelectorAll('span'), function (s) { s.classList.remove('on'); });
      seg.classList.add('on');
      save(root);
      return;
    }

    /* 开关 */
    var sw = t.closest('.sw');
    if (sw) { sw.classList.toggle('on'); save(root); return; }

    /* 情绪选择 */
    var emo = t.closest('.emo');
    if (emo) {
      [].forEach.call(emo.parentElement.querySelectorAll('.emo'), function (c) { c.classList.remove('sel'); });
      emo.classList.add('sel');
      save(root);
      return;
    }
  });

  /* 输入类：注意不要拦截 tab 切换 */
  document.addEventListener('change', function (e) {
    var root = e.target.closest && e.target.closest('.app-screen');
    if (root) save(root);
  });
  document.addEventListener('input', function (e) {
    if (e.target.matches && e.target.matches('input.rng')) {
      var root = e.target.closest('.app-screen');
      if (root) save(root);
    }
  });

  /* ---------------- 启动 ---------------- */
  function render() {
    var id = parseHash();
    if (!id) {
      id = 'p01';
      history.replaceState({ zgDepth: 0, zgId: id }, '', '#/' + id);
    }
    if (!navStack.length) {
      currentDepth = 0;
      navStack = [id];
      history.replaceState({ zgDepth: 0, zgId: id }, '', '#/' + id);
    }
    if (id === currentId) return;
    mount(id);
    /* 每次进入回到顶部 */
    window.scrollTo(0, 0);
  }

  /* 手动改地址栏才走这里；pushState / 前进后退由 popstate 处理 */
  window.addEventListener('hashchange', function () {
    var id = parseHash();
    if (!id) return;
    var s = readState();
    if (s && s.zgId === id) return;
    syncStack(id);
    render();
  });
  /* 浏览器/安卓硬件返回键 */
  window.addEventListener('popstate', function (e) {
    var s = e.state && typeof e.state.zgDepth === 'number' ? e.state : readState();
    if (s && SCREENS[s.zgId]) {
      currentDepth = s.zgDepth;
      navStack = navStack.slice(0, currentDepth + 1);
      navStack[currentDepth] = s.zgId;
    } else {
      var id = parseHash();
      if (id) {
        currentDepth = 0;
        navStack = [id];
        history.replaceState({ zgDepth: 0, zgId: id }, '', '#/' + id);
      }
    }
    render();
  });
  window.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;
    if (e.key === 'Escape' || e.key === 'Backspace') { e.preventDefault(); back(); }
  });

  fit();
  render();
  if (window.ZG_FEATURES) window.ZG_FEATURES.gate();
  window.addEventListener('load', fit);
  setTimeout(fit, 60);

  /* ---------------- 无障碍：把视觉上已经成立的，补成读屏能理解的 ----------------
     原型里的情绪格、快捷表情、场景卡都是 div + 点击：读屏读不出「这是什么」，
     键盘也聚焦不到。这里只补语义（role / aria / tabindex）与键盘激活，
     不改任何视觉与交互逻辑。重复调用安全，处理过的节点打 data-a11y 跳过。 */
  function syncA11y(root) {
    root = root || document;
    var done = 0;

    /* 情绪格 = 一组单选：容器 radiogroup，格子 radio */
    [].forEach.call(root.querySelectorAll('[data-emo]'), function (g) {
      if (!g.hasAttribute('role')) {
        g.setAttribute('role', 'radiogroup');
        g.setAttribute('aria-label', '此刻的感受');
      }
      [].forEach.call(g.querySelectorAll('.emo'), function (c) {
        if (c.dataset.a11y === '1') return;
        c.dataset.a11y = '1';
        c.setAttribute('role', 'radio');
        c.setAttribute('aria-checked', c.classList.contains('sel') ? 'true' : 'false');
        c.setAttribute('aria-label', c.dataset.label || '感受');
        c.setAttribute('tabindex', '0');
        done++;
      });
    });

    /* 只有图标没有文字的按钮，读屏会念成「按钮」，必须给名字 */
    [].forEach.call(root.querySelectorAll('.cp-qemo'), function (b) {
      if (b.dataset.a11y === '1') return;
      b.dataset.a11y = '1';
      b.setAttribute('role', 'button');
      b.setAttribute('aria-label', (b.dataset.qemo || b.textContent.trim() || '表情') + '，记下此刻');
      b.setAttribute('tabindex', '0');
      done++;
    });
    [].forEach.call(root.querySelectorAll('.cp-scene'), function (b) {
      if (b.dataset.a11y === '1') return;
      b.dataset.a11y = '1';
      b.setAttribute('role', 'button');
      var t = (b.textContent || '').replace(/\s+/g, ' ').trim();
      b.setAttribute('aria-label', t.slice(0, 40) || '选一个场景');
      b.setAttribute('tabindex', '0');
      done++;
    });
    [].forEach.call(root.querySelectorAll('.nback'), function (b) {
      if (b.dataset.a11y === '1') return;
      b.dataset.a11y = '1';
      b.setAttribute('aria-label', '返回');
      done++;
    });

    /* 可滚动区域要能聚焦才滚得动（键盘用户） */
    [].forEach.call(root.querySelectorAll('.zg-act-list, .emo-many'), function (b) {
      if (b.dataset.a11y === '1') return;
      b.dataset.a11y = '1';
      b.setAttribute('tabindex', '0');
      b.setAttribute('role', 'group');
      done++;
    });
    return done;
  }

  /* Enter / 空格激活我们标了语义的那些格子与卡片 */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var t = e.target && e.target.closest ? e.target.closest('.emo,.cp-qemo,.cp-scene') : null;
    if (!t) return;
    e.preventDefault();
    t.click();
  });

  /* 选中态变化后同步 aria-checked，让读屏能念出「已选中」 */
  document.addEventListener('click', function (e) {
    var c = e.target && e.target.closest ? e.target.closest('.emo') : null;
    if (!c) return;
    var g = c.closest('[data-emo]');
    if (!g) return;
    setTimeout(function () {
      [].forEach.call(g.querySelectorAll('.emo'), function (x) {
        x.setAttribute('aria-checked', x.classList.contains('sel') ? 'true' : 'false');
      });
    }, 0);
  }, true);

  /* 页面里很多内容是先渲染字符串、再异步装饰的，统一用观察者兜住 */
  var a11yTimer = 0;
  if (window.MutationObserver) {
    new MutationObserver(function () {
      clearTimeout(a11yTimer);
      a11yTimer = setTimeout(function () {
        var cur = document.querySelector('.app-screen.in');
        if (cur) syncA11y(cur);
      }, 60);
    }).observe(document.body, { childList: true, subtree: true });
  }

  /* 暴露给调试 */
  window.zg = {
    go: go, back: back, fit: fit, screens: SCREENS,
    handleSystemBack: handleSystemBack,
    a11y: syncA11y,
    stack: function () { return navStack.slice(0, currentDepth + 1); }
  };

  /* PWA 离线缓存 */
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }
})();
