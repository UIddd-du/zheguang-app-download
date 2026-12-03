/* ============================================================
   折光 App · 语音层
   1) P10「长按说」：按住说话 → 松手把文字发给棱
   2) P28「倾诉」：进来就听，说完不落记录
   3) 朗读：交给 ai.js 的 speak()
   真机优先用 Android 系统听写（RecognizerIntent，国内安卓无需 GMS）；
   浏览器原型沿用 Web Speech API，行为保持不变。
   ============================================================ */
(function () {
  'use strict';

  var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  var cur = null;

  /* 真机优先：系统听写由手机自带讯飞/百度/输入法提供，不依赖 Google 语音服务。 */
  function nativeVoice() {
    return !!(window.ZG_NATIVE && window.ZG_NATIVE.isNative &&
      typeof window.ZG_NATIVE.isNativeVoiceAvailable === 'function' &&
      window.ZG_NATIVE.isNativeVoiceAvailable());
  }
  function ok() { return nativeVoice() || !!SR; }

  function stop() {
    if (!cur) return;
    try { cur.stop(); } catch (e) {}
  }
  function abort() {
    if (!cur) return;
    var c = cur;
    cur = null;
    try { c.abort(); } catch (e) {}
  }

  /* 原生系统听写：全屏界面由系统接管，结果一次性回传。
     不再把 service-not-allowed 之类的识别服务错误误报成「需要麦克风权限」。 */
  function listenNative(o) {
    var token = { done: false };
    var started = window.ZG_NATIVE.startVoiceRecognition({
      onResult: function (t) {
        if (token.done) return;
        token.done = true;
        var text = String(t || '').trim();
        if (!text) { if (o.onError) o.onError('no-speech'); return; }
        if (o.onPartial) o.onPartial(text);
        if (o.onFinal) o.onFinal(text);
        if (o.onEnd) o.onEnd(text);
      },
      onError: function (reason) {
        if (token.done) return;
        token.done = true;
        if (o.onError) o.onError(reason || 'service');
      },
      onCancel: function () {
        if (token.done) return;
        token.done = true;
        if (o.onError) o.onError('aborted');
      }
    });
    if (!started) return null;
    return {
      /* 系统听写界面不由 JS 关闭，等结果回来即可 */
      stop: function () {},
      abort: function () {
        token.done = true;
        if (window.ZG_NATIVE.clearVoiceCallbacks) window.ZG_NATIVE.clearVoiceCallbacks();
      }
    };
  }

  /* o: { onPartial, onFinal, onEnd, onError }
     onError 只报错误，onFinal/onEnd 只在成功时各回调一次（两者互不冲突）。 */
  function listen(o) {
    abort();
    if (nativeVoice()) return listenNative(o);
    if (!SR) { if (o.onError) o.onError('unsupported'); return null; }

    var r = new SR();
    r.lang = 'zh-CN';
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;

    var finalText = '';
    var done = false;

    r.onresult = function (ev) {
      var interim = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var t = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) finalText += t;
        else interim += t;
      }
      if (o.onPartial) o.onPartial((finalText + interim).trim());
    };
    r.onerror = function (ev) {
      if (done) return;
      done = true;
      cur = null;
      if (o.onError) o.onError(ev.error || 'error');
    };
    r.onend = function () {
      if (done) return;
      done = true;
      cur = null;
      var text = finalText.trim();
      if (o.onFinal) o.onFinal(text);
      if (o.onEnd) o.onEnd(text);
    };

    try { r.start(); } catch (e) { if (o.onError) o.onError('start'); return null; }
    cur = { stop: function () { try { r.stop(); } catch (e) {} }, abort: function () { try { r.abort(); } catch (e) {} } };
    return cur;
  }

  function setLabel(btn, text) {
    [].forEach.call(btn.childNodes, function (n) {
      if (n.nodeType === 3 && n.nodeValue.trim()) n.nodeValue = text;
    });
  }

  /* 浏览器 Web Speech 路径仍走运行时权限；原生系统听写自带权限流程，不在这里拦。 */
  function withMicPermission(onReady, onDenied) {
    if (!window.ZG_NATIVE || !window.ZG_NATIVE.isNative) { onReady(); return; }
    window.ZG_NATIVE.requestMicrophone(function (state) {
      if (state === 'granted' || state === 'unavailable') onReady();
      else if (onDenied) onDenied();
    });
  }

  /* 统一错误文案：权限不足才提示去设置；识别服务/无应用/取消都不要误报权限。 */
  function chatError(err, api) {
    if (err === 'not-allowed') api.toast('需要麦克风权限，允许一下再试');
    else if (err === 'no-app' || err === 'unsupported' || err === 'service' || err === 'error')
      api.toast('这个手机暂时不支持语音，先用文字和棱说');
    else if (err === 'aborted' || err === 'no-speech') { /* 用户取消 / 没听清：安静返回 */ }
    else api.toast('没听清，再说一次？');
  }

  /* P10：长按说 */
  function bindChat(el, api) {
    var btn = el.querySelector('[data-go="p28"]');
    if (!btn) return;

    var lp = null, holding = false, released = false, rec = null, wd = null, lbTimer = null;
    var nativeMode = false, awaitingVoice = false;

    function reset() {
      clearTimeout(wd);
      clearTimeout(lbTimer);
      btn.classList.remove('rec');
      setLabel(btn, '长按说');
      holding = false;
      released = true;
      awaitingVoice = false;
    }

    btn.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      holding = false;
      released = false;
      clearTimeout(lp);
      lp = setTimeout(function () {
        holding = true;
        btn.classList.add('rec');
        setLabel(btn, '松手发送');
        if (!ok()) {
          api.toast('这个浏览器不支持语音，先打字吧');
          reset();
          return;
        }
        nativeMode = nativeVoice();
        api.setText('');

        function begin() {
          if (!holding || released) return;   // 用户已在系统授权框期间松手
          rec = listen({
            onPartial: function (t) { api.setText(t); },
            onFinal: function (t) {
              reset();
              if (t) api.send(t);
              else api.toast('没听清，再说一次？');
            },
            onError: function (err) { reset(); chatError(err, api); }
          });
          if (!rec) { reset(); api.toast('这个手机暂时不支持语音，先用文字和棱说'); return; }
          if (nativeMode) return;   // 系统听写界面接管，超时兜底不适用

          /* 兜底：识别服务没回应时别让按钮一直停在录音态 */
          clearTimeout(wd);
          wd = setTimeout(function () {
            if (btn.classList.contains('rec')) {
              if (rec) rec.stop();
              lbTimer = setTimeout(function () {
                if (btn.classList.contains('rec')) { reset(); api.toast('没听到声音'); }
              }, 1200);
            }
          }, 9000);
        }

        if (nativeMode) {
          begin();
        } else {
          withMicPermission(begin, function () {
            if (released) return;   // 松手后才返回拒绝结果，不再补弹提示
            reset();
            api.toast('需要麦克风权限，允许后再长按说');
          });
        }
      }, 280);
    });

    function release(e) {
      var wasHolding = holding;
      clearTimeout(lp);
      /* 先置标志再返回：权限异步回调不能因为「已经松手」而启动识别。 */
      holding = false;
      released = true;
      if (!wasHolding) return;
      e.preventDefault();
      if (rec) rec.stop();
      if (nativeMode) {
        /* 原生听写已接管屏幕，按钮保留 recording 态直到结果回来，
           只换文案并阻止 click 误跳 p28。 */
        awaitingVoice = true;
        btn.classList.add('rec');
        setLabel(btn, '正在听…');
        return;
      }
      /* 松手后最多再等 2.2s，避免一直显示「松手发送」 */
      clearTimeout(lbTimer);
      lbTimer = setTimeout(function () {
        if (btn.classList.contains('rec')) { reset(); api.toast('没听到声音'); }
      }, 2200);
    }
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointerleave', function (e) { clearTimeout(lp); if (holding) release(e); });
    btn.addEventListener('pointercancel', function (e) { clearTimeout(lp); if (holding) release(e); });

    /* 长按后松手不要顺带跳到 p28 */
    btn.addEventListener('click', function (e) {
      if (holding || awaitingVoice || btn.classList.contains('rec')) {
        e.preventDefault();
        e.stopPropagation();
        holding = false;
        released = true;
      }
    }, true);
  }

  /* P28：倾诉，说完就散；权限不可用时不自动跳 p10，避免把返回栈绕成死循环 */
  function mountVent(el, back) {
    var label = null;
    [].forEach.call(el.querySelectorAll('div'), function (d) {
      if (!label && d.children.length === 0 && d.textContent.trim() === '正在听…') label = d;
    });

    var timer = null;
    var rec = null;
    var disposed = false;
    var dialog = null;
    var awaitingSettings = false;

    /* 用 App 自己的返回函数回到上一屏，绝不 push 一个新的 p10 */
    function leave(ms) {
      clearTimeout(timer);
      timer = setTimeout(function () {
        var cur = document.querySelector('.app-screen.in');
        if (cur && cur.dataset.pid === 'p28' && back) back();
      }, ms);
    }

    function closeDialog() {
      if (dialog) { dialog.remove(); dialog = null; }
    }

    /* 从系统设置返回后复查权限：已授权就直接开始听，不必让用户再点一次 */
    function onVisible() {
      if (disposed || !awaitingSettings || document.hidden) return;
      awaitingSettings = false;
      if (!window.ZG_NATIVE) return;
      window.ZG_NATIVE.requestMicrophone(function (state) {
        if (disposed) return;
        if (state === 'granted' || state === 'unavailable') {
          closeDialog();
          start();
        }
      });
    }
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);

    function blocked(title, detail, withSettings) {
      if (disposed || dialog) return;
      closeDialog();
      dialog = document.createElement('div');
      dialog.className = 'zg-mic-mask';
      var box = document.createElement('div');
      box.className = 'zg-mic-dialog';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.innerHTML = '<h3>' + title + '</h3><p>' + detail + '</p>' +
        '<div class="zg-mic-actions">' +
        (withSettings ? '<button type="button" data-zg-mic="settings">去设置</button>' : '') +
        '<button type="button" data-zg-mic="back"' + (withSettings ? ' class="plain"' : '') + '>返回</button>' +
        '</div>';
      dialog.appendChild(box);
      dialog.addEventListener('click', function (e) {
        var btn = e.target.closest && e.target.closest('[data-zg-mic]');
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        if (btn.dataset.zgMic === 'settings') {
          awaitingSettings = true;
          if (window.ZG_NATIVE) window.ZG_NATIVE.openMicrophoneSettings();
        } else {
          closeDialog();
          if (back) back();
        }
      }, true);
      el.appendChild(dialog);
      if (label) label.textContent = title;
    }

    function start() {
      if (disposed) return;
      if (!ok()) {
        blocked('暂时不能语音', '这个手机暂时不支持语音，先用文字和棱说。', false);
        return;
      }
      rec = listen({
        onPartial: function (t) {
          if (label && t) label.textContent = t.slice(-26);
        },
        onEnd: function (t) {
          if (label) label.textContent = t ? '说完了，收好了' : '没关系，下次再说';
          leave(900);
        },
        onError: function (err) {
          if (err === 'not-allowed') {
            blocked('需要麦克风权限', '没有麦克风权限，棱听不见。可以到系统设置里允许，也可以先返回。',
              !!(window.ZG_NATIVE && window.ZG_NATIVE.isNative));
          } else if (err === 'no-app' || err === 'unsupported' || err === 'service' || err === 'error') {
            blocked('暂时不能语音', '这个手机暂时不支持语音，先用文字和棱说。', false);
          } else if (err === 'aborted') {
            if (label) label.textContent = '没关系，下次再说';
            leave(900);
          } else {
            if (label) label.textContent = '没听到声音';
            leave(1300);
          }
        }
      });
    }

    if (nativeVoice()) {
      /* 原生系统听写自己管权限，直接调起，避免误报权限不足 */
      if (label) label.textContent = '正在听…';
      start();
    } else if (window.ZG_NATIVE && window.ZG_NATIVE.isNative) {
      if (label) label.textContent = '正在请求麦克风权限…';
      window.ZG_NATIVE.requestMicrophone(function (state) {
        if (disposed) return;
        if (state === 'granted' || state === 'unavailable') start();
        else blocked('需要麦克风权限', '没有麦克风权限，棱听不见。可以到系统设置里允许，也可以先返回。', true);
      });
    } else {
      start();
    }

    return function () {
      disposed = true;
      clearTimeout(timer);
      closeDialog();
      awaitingSettings = false;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      if (rec) rec.abort();
    };
  }

  window.ZG_VOICE = {
    ok: ok,
    check: function () { return ok(); },
    listen: listen,
    stop: stop,
    abort: abort,
    bindChat: bindChat,
    mountVent: mountVent
  };
})();
