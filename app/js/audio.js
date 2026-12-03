/* ============================================================
   折光 App · 本地真实音频
   1) 三段可离线播放的环境音，不依赖网络
   2) 用户点按才播放，不做假播放，也不自动播放
   3) 支持音色切换 / 音量 / 定时停止 / 离场清理
   ============================================================ */
(function () {
  'use strict';

  var KEY = 'zg.audio.v1';
  var TRACKS = [
    { id: 'rain', label: '暖光雨', icon: '🌧', file: 'assets/audio/ambience-rain.mp3' },
    { id: 'forest', label: '林间风', icon: '🌿', file: 'assets/audio/ambience-forest.mp3' },
    { id: 'ocean', label: '远海潮', icon: '🌊', file: 'assets/audio/ambience-ocean.mp3' }
  ];
  var TIMERS = [
    { m: 0, label: '不定时' },
    { m: 5, label: '5 分钟' },
    { m: 10, label: '10 分钟' },
    { m: 15, label: '15 分钟' }
  ];

  var state = { root: null, audio: null, timer: null, fadeTimer: null, keydown: null, source: '' };

  function settings() {
    var d = { track: 'rain', volume: 0.5, minutes: 5 };
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || '{}');
      if (s && typeof s === 'object') {
        if (s.track) d.track = s.track;
        if (typeof s.volume === 'number') d.volume = Math.max(0, Math.min(1, s.volume));
        if (typeof s.minutes === 'number') d.minutes = s.minutes;
      }
    } catch (e) {}
    return d;
  }

  function save(patch) {
    var s = settings();
    Object.keys(patch || {}).forEach(function (k) { s[k] = patch[k]; });
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
    return s;
  }

  function track(id) {
    for (var i = 0; i < TRACKS.length; i++) if (TRACKS[i].id === id) return TRACKS[i];
    return TRACKS[0];
  }

  function qa(root, sel) { return [].slice.call(root.querySelectorAll(sel)); }

  function icons() {
    return {
      play: '<svg width="28" height="28" viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg>',
      pause: '<svg width="28" height="28" viewBox="0 0 24 24"><rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor"/></svg>',
      speaker: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M12 17.8v2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M6.7 11.9a5.3 5.3 0 0 0 10.6 0" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><rect x="9.5" y="4.6" width="5" height="8.9" rx="2.5" stroke="currentColor" stroke-width="1.6"/></svg>'
    };
  }

  function tip(msg) {
    var root = state.root;
    if (!root) return;
    var t = root.querySelector('.audio-tip');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._tm);
    t._tm = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  function clearTimer() {
    if (state.timer) { clearTimeout(state.timer); state.timer = null; }
  }

  function armTimer() {
    clearTimer();
    var m = settings().minutes;
    if (!m || !state.audio || state.audio.paused) return;
    state.timer = setTimeout(function () {
      if (!state.audio) return;
      state.audio.pause();
      clearTimer();
      sync();
      tip('时间到了，声音轻轻停下了。想继续随时可以再点。');
    }, m * 60 * 1000);
  }

  function sync() {
    var root = state.root;
    if (!root) return;
    var s = settings();
    var a = state.audio;
    var playing = !!(a && !a.paused && !a.ended);

    qa(root, '[data-audio-track]').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-audio-track') === s.track);
    });
    qa(root, '[data-audio-minute]').forEach(function (b) {
      b.classList.toggle('on', Number(b.getAttribute('data-audio-minute')) === Number(s.minutes));
    });
    var play = root.querySelector('[data-audio-toggle]');
    if (play) {
      play.innerHTML = playing ? icons().pause : icons().play;
      play.setAttribute('aria-label', playing ? '暂停' : '播放');
    }
    var label = root.querySelector('.audio-now');
    if (label) label.textContent = track(s.track).label;
    var status = root.querySelector('.audio-status');
    if (status) status.textContent = playing ? '正在陪你听 · 循环播放' : '准备好了，点一下开始';
    var eq = root.querySelector('.audio-eq');
    if (eq) eq.classList.toggle('on', playing);
    var vol = root.querySelector('.audio-vol');
    if (vol) vol.value = String(Math.round(s.volume * 100));
  }

  function clearFade() {
    if (state.fadeTimer) { clearInterval(state.fadeTimer); state.fadeTimer = null; }
  }

  /* 音量从 0 平滑升到设定值，避免点播放那一瞬间的冲击感 */
  function fadeIn() {
    clearFade();
    var a = state.audio;
    if (!a) return;
    var target = settings().volume;
    var steps = 18;
    var i = 0;
    a.volume = 0;
    state.fadeTimer = setInterval(function () {
      i++;
      if (!state.audio) { clearFade(); return; }
      var p = Math.min(1, i / steps);
      a.volume = target * p * p * (3 - 2 * p);
      if (i >= steps) clearFade();
    }, 40);
  }

  function play() {
    if (!state.audio) return;
    var p = state.audio.play();
    if (p && p.catch) {
      p.catch(function () {
        sync();
        tip('声音还没起来，再点一次播放就好。');
      });
    }
    fadeIn();
    sync();
    armTimer();
  }

  function pause() {
    clearFade();
    if (state.audio) state.audio.pause();
    clearTimer();
    sync();
  }

  function setTrack(id) {
    var t = track(id);
    var wasPlaying = !!(state.audio && !state.audio.paused);
    save({ track: t.id });
    if (state.audio) {
      state.audio.src = t.file;
      state.audio.load();
      if (wasPlaying) play(); else sync();
    }
  }

  function setMinutes(m) {
    save({ minutes: Number(m) || 0 });
    sync();
    if (state.audio && !state.audio.paused) armTimer();
  }

  function open(el, opts) {
    var root = el && el.closest ? el.closest('.app-screen') : null;
    if (!root) return;
    close(true);

    var s = settings();
    var t = track(s.track);
    var layer = document.createElement('div');
    layer.className = 'audio-layer';
    layer.innerHTML =
      '<div class="audio-mask" data-audio-close></div>' +
      '<section class="audio-sheet" role="dialog" aria-label="柔软空间 · 听一听">' +
        '<span class="audio-tape"></span>' +
        '<img class="audio-glz" src="assets/design/glz-calm-lively.png" alt="">' +
        '<div class="audio-head">' +
          '<div><h2>听一听</h2><p>让声音先替你待一会儿</p></div>' +
          '<button type="button" class="audio-x" data-audio-close aria-label="关闭">×</button>' +
        '</div>' +
        '<div class="audio-nowwrap">' +
          '<div class="audio-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></div>' +
          '<div><div class="audio-now">' + t.label + '</div><div class="audio-status">准备好了，点一下开始</div></div>' +
        '</div>' +
        '<button type="button" class="audio-play" data-audio-toggle aria-label="播放">' + icons().play + '</button>' +
        '<div class="audio-tracks">' +
          TRACKS.map(function (x) {
            return '<button type="button" class="audio-chip" data-audio-track="' + x.id + '">' +
              '<span>' + x.icon + '</span>' + x.label + '</button>';
          }).join('') +
        '</div>' +
        '<div class="audio-row"><span>到时轻轻停下</span><div class="audio-timers">' +
          TIMERS.map(function (x) {
            return '<button type="button" class="audio-min" data-audio-minute="' + x.m + '">' + x.label + '</button>';
          }).join('') +
        '</div></div>' +
        '<label class="audio-row audio-volume"><span>音量</span>' +
          '<input class="audio-vol" type="range" min="0" max="100" value="' + Math.round(s.volume * 100) + '">' +
        '</label>' +
        '<div class="audio-foot">声音来自手机本地 · 断网也能听</div>' +
        '<div class="audio-tip"></div>' +
        '<div class="audio-host"></div>' +
      '</section>' +
    '</div>';
    root.appendChild(layer);
    state.root = layer;
    state.source = opts && opts.source || '';

    var audio = document.createElement('audio');
    audio.loop = true;
    audio.preload = 'auto';
    audio.playsInline = true;
    audio.setAttribute('playsinline', '');
    audio.src = t.file;
    audio.volume = s.volume;
    layer.querySelector('.audio-host').appendChild(audio);
    state.audio = audio;

    audio.addEventListener('play', sync);
    audio.addEventListener('pause', function () { clearTimer(); sync(); });
    audio.addEventListener('error', function () { tip('这段声音暂时打不开，换一个试试。'); });

    layer.addEventListener('click', function (e) {
      if (e.target.closest('[data-audio-close]')) { e.stopPropagation(); close(true); return; }
      var tr = e.target.closest('[data-audio-track]');
      if (tr) { e.stopPropagation(); setTrack(tr.getAttribute('data-audio-track')); return; }
      var mn = e.target.closest('[data-audio-minute]');
      if (mn) { e.stopPropagation(); setMinutes(mn.getAttribute('data-audio-minute')); return; }
      if (e.target.closest('[data-audio-toggle]')) { e.stopPropagation(); if (audio.paused) play(); else pause(); return; }
    });
    layer.addEventListener('input', function (e) {
      if (!e.target.matches('.audio-vol')) return;
      clearFade();
      var v = Number(e.target.value) / 100;
      audio.volume = v;
      save({ volume: v });
    });

    state.keydown = function (e) {
      if (e.key === 'Escape') close(true);
    };
    document.addEventListener('keydown', state.keydown);
    sync();
  }

  function close(stop) {
    clearTimer();
    clearFade();
    if (state.audio) {
      if (stop) {
        try { state.audio.pause(); } catch (e) {}
        state.audio.removeAttribute('src');
        try { state.audio.load(); } catch (e) {}
      }
      state.audio = null;
    }
    if (state.keydown) {
      document.removeEventListener('keydown', state.keydown);
      state.keydown = null;
    }
    if (state.root && state.root.parentNode) state.root.parentNode.removeChild(state.root);
    state.root = null;
    state.source = '';
  }

  /* 页面离场时一定收声，避免隐藏页面还在响 */
  function leave() { close(true); }

  /* 把原型里的演示入口改成真实音频入口 */
  function apply(el, id) {
    if (!el) return;
    if (id === 'p21') {
      var card = el.querySelector('[data-audio-open="p21"],[data-toast="正念音频播放（演示）"]');
      if (card) {
        card.removeAttribute('data-toast');
        card.removeAttribute('data-go');
        card.setAttribute('data-audio-open', 'p21');
        var lines = card.querySelectorAll('div');
        var sub = lines[lines.length - 1];
        if (sub) sub.textContent = '本地音频 · 可定时';
      }
    }
    if (id === 'p22') {
      var nav = el.querySelector('.navbar');
      if (nav) {
        var btn = document.createElement('span');
        btn.className = 'audio-nav-btn';
        btn.setAttribute('data-audio-open', 'p22');
        btn.setAttribute('aria-label', '环境音');
        btn.innerHTML = icons().speaker;
        var right = nav.lastElementChild;
        if (right && right.tagName && right.tagName.toLowerCase() === 'svg') nav.replaceChild(btn, right);
        else nav.appendChild(btn);
      }
    }
    qa(el, '[data-audio-open]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        open(el, { source: b.getAttribute('data-audio-open') });
      });
    });
  }

  window.ZG_AUDIO = {
    apply: apply,
    open: open,
    close: close,
    leave: leave,
    tracks: TRACKS,
    settings: settings
  };
})();
