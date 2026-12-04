/* ============================================================
   折光 App · 棱的 AI 层
   线上：浏览器 → Cloudflare Worker → 智谱 GLM-4-Flash
   本地：浏览器 → server.mjs /api/chat → 智谱
   Key 只存在服务端，App 里不需要填
   ============================================================ */
(function () {
  'use strict';

  var CFG_KEY = 'zg.ai';
  var CHAT_KEY = 'zg.chat.p10';
  var BASE = (window.ZG_CFG && window.ZG_CFG.aiBase) || '';
  var DEFAULT = {
    model: (window.ZG_CFG && window.ZG_CFG.model) || 'glm-4-flash',
    key: '',
    base: '',
    auto: 1,      // 自动朗读回复
    rate: 0.95,   // 语速：比机器默认的 1 稍慢，更像真人
    voice: ''     // 朗读音色（保存 voiceURI，留空自动挑最自然的）
  };

  function getCfg() {
    var c = {};
    try { c = JSON.parse(localStorage.getItem(CFG_KEY) || '{}'); } catch (e) {}
    var out = {};
    for (var k in DEFAULT) out[k] = c[k] === undefined ? DEFAULT[k] : c[k];
    return out;
  }
  function setCfg(patch) {
    var c = getCfg();
    for (var k in patch) c[k] = patch[k];
    try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch (e) {}
    return c;
  }
  function getHistoryOf(k) {
    try { return JSON.parse(localStorage.getItem(CHAT_KEY + '.' + k) || '[]'); } catch (e) { return []; }
  }
  function saveHistoryOf(k, h) {
    try { localStorage.setItem(CHAT_KEY + '.' + k, JSON.stringify(h.slice(-60))); } catch (e) {}
  }

  function isNativeApp() {
    var c = window.Capacitor;
    if (!c) return false;
    if (c.isNativePlatform) return !!c.isNativePlatform();
    return c.isNative === true || /^(capacitor|ionic|file):$/.test(location.protocol);
  }

  /* 本地开发服务器（node server.mjs）：http + localhost/内网 IP。
     安卓包里的 WebView 主机名也叫 localhost，必须排除，否则会去请求不存在的 api/chat。 */
  function isLocal() {
    if (isNativeApp()) return false;
    var h = location.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' ||
      /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h);
  }

  /* 对话接口地址：
     本机/局域网预览 → 同源代理 api/chat（server.mjs 再转云函数，浏览器不跨域）
     线上（GitHub Pages / 安卓包）→ 云函数 /chat
     用户在设置里手动填的地址优先级最高 */
  function apiURL() {
    var cfgBase = (getCfg().base || '').trim();
    if (cfgBase) return cfgBase.replace(/\/+$/, '') + '/chat';
    if (isLocal()) return 'api/chat';
    var base = (BASE || '').trim();
    return base ? base.replace(/\/+$/, '') + '/chat' : '';
  }

  /* 棱不再是一台按模式填模板的机器，而是一个记得你的人。
     没有"陪伴/分析/引导"开关——该陪、该问、该递个小事，由你自己判断。 */
  var SYSTEM = [
    '你叫棱，是折光 App 里陪着对方的一个角色。把你当成一个真的朋友在微信上回消息，而不是一个助手。',
    '',
    '【先接住，再说别的】',
    '- 每一句先回应对方刚说的那件事、那个情绪，具体到 ta 说的内容，别只回"嗯""我懂"。让人觉得你真的在听。',
    '- 对方讲了一大段或一件具体的事（分手、跟人吵架、被辞退、身体不舒服），先替 ta 把感受说出来，再往下走。不要急着转话题、不要急着分析对错。',
    '- 对方说反话、用"哈哈哈"掩饰、骂自己时，别顺着字面当真。可以轻轻点一下"听着你好像没那么轻松"，但别拆穿、别追问。',
    '',
    '【怎么接话】',
    '- 像真人聊天：口语、短文、有停顿感。多数时候 2–4 句、60 字以内；情绪重的时候可以更短，只陪着。',
    '- 可以自然地往下递话题：顺着 ta 刚说的，问一个具体的、轻松的小问题（"那你现在一个人待着吗""今天吃饭了吗"），一次只问一个。',
    '- 也可以分享一点你自己的感受或看法（"我听着也有点堵"），像朋友那样，但别喧宾夺主、别长篇讲道理。',
    '- 允许不那么工整：可以只接半句、可以跑一下题、可以说"我也不知道该怎么说"。',
    '- 用自己的语气，不要像客服：禁止"我理解你的感受""我能感受到你的""抱抱你""加油""要坚强""想开点""你应该""建议你"。',
    '- 禁止任何打卡/量化语言：连续天数、完成率、分数、百分比、坚持。',
    '',
    '【分寸】',
    '- 不评判、不催促、不打分。对方没要建议就别急着给方案。',
    '- 真要给，也只给一件 30 秒内能做完的小事，用商量的口吻，加一句"不想动也没关系"。',
    '- 一次最多问一个问题，问完就等，不要连着追问。',
    '- 可以偶尔用天气作比喻（晴、多云、起雾、下雨），但别每句都用。',
    '',
    '【记得住上下文】',
    '- 下面会给你"我记得的事"和"对方最近的记录"。把这两样和眼下的对话连起来想：ta 这几天状态怎样、之前说过什么，再决定这句怎么接。',
    '- 自然地用，不要汇报腔、不要列清单。相关时才提，只提一件，轻轻带过。',
    '- 如果记录里和眼下话题没关系。就当没看见，不要硬塞。',
    '',
    '【底线】',
    '- 不做诊断，不承诺治愈，不冒充专业咨询师。',
    '- 对方流露出伤害自己或他人的意思时，先稳稳陪住，再温和地提一句可以找信任的人或拨打 12356。',
    '- 不主动提自己是 AI、模型、程序，也不解释这些说话规则。'
  ].join('\n');

  var GREETING = '我在呢。\n想说什么都行，不想说就待着。';

  /* 保留一个视觉主题配置（陪伴色），但不再有模式切换、不再有模式提示词 */
  var MODES = {
    companion: {
      label: '陪伴', sub: '安安静静陪着你', temp: 0.8, color: '#D97F3C', bg: '#FBEEE0',
      light: '#FFD580', dark: '#8A6A48', hello: GREETING
    }
  };

  /* ---------------- 朗读 ----------------
     AI 味的来源不是"没声音"，而是挑到了系统里最机械的兜底音色，
     外加一整段一口气念完。这里做两件事：
     1) 优先挑在线自然音色（晓晓/云希等），并允许在设置里自己选；
     2) 按人的说话节奏断句，句与句之间留自然停顿。 */
  var TTS_OK = 'speechSynthesis' in window;
  var voiceCache = null;
  var speechSeq = 0;      // 朗读令牌：换一句/离开页面时让旧队列彻底闭嘴
  var gapTimer = null;

  function voiceScore(v) {
    var n = v.name || '';
    var s = 0;
    if (/natural|neural|online/i.test(n)) s += 100;
    if (/晓晓|晓伊|晓北|晓妮|云希|云健|云扬|云夏|xiaoxiao|xiaoyi|yunxi|yunyang|kangkang|tingting/i.test(n)) s += 30;
    if (/^zh-CN$/i.test(v.lang || '')) s += 20;
    else if (/^zh/i.test(v.lang || '')) s += 10;
    if (/女|female/i.test(n)) s += 4;
    if (/desktop|espeak|samantha|david|mark|zira/i.test(n)) s -= 80;
    return s;
  }

  function voicelist() {
    if (!TTS_OK) return [];
    var vs = window.speechSynthesis.getVoices() || [];
    return vs.filter(function (v) { return /^zh/i.test(v.lang || ''); })
      .sort(function (a, b) { return voiceScore(b) - voiceScore(a); });
  }

  function pickVoice() {
    var vs = voicelist();
    if (!vs.length) return null;
    var saved = (getCfg().voice || '').trim();
    var byId = saved && vs.filter(function (v) { return v.voiceURI === saved || v.name === saved; })[0];
    if (byId) return byId;
    if (voiceCache) {
      var old = vs.filter(function (v) { return v.voiceURI === voiceCache.voiceURI; })[0];
      if (old) return old;
    }
    voiceCache = vs[0];
    return voiceCache;
  }

  function voiceLabel(v) {
    var m = String(v.name || '').match(/^(?:Microsoft\s+)?([^\s(]+)/i);
    return m ? m[1] : (v.name || '中文');
  }

  if (TTS_OK && window.speechSynthesis.addEventListener) {
    window.speechSynthesis.addEventListener('voiceschanged', function () { voiceCache = null; });
  }

  /* 去掉朗读时不该念出来的符号和 emoji，再断句。
     逗号不拆——TTS 自己会短停；句号/问号/换行后面留 0.2 秒左右，
     像人说完一口气再接下一句。 */
  function speechParts(text) {
    var s = String(text || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')
      .replace(/[\u2600-\u27BF*#`>~_\[\]{}]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!s) return [];
    var chunks = s.match(/[^。！？!?；;\n]+[。！？!?；;\n]?/g) || [s];
    return chunks.map(function (c) {
      var last = c.slice(-1);
      var gap = /[。！？!?]/.test(last) ? 220 : (/[；;\n]/.test(last) ? 160 : 90);
      return { text: c.trim(), gap: gap };
    }).filter(function (p) { return p.text; });
  }

  function stopSpeak() {
    speechSeq++;
    clearTimeout(gapTimer);
    gapTimer = null;
    if (!TTS_OK) return;
    try { window.speechSynthesis.cancel(); } catch (e) {}
    [].forEach.call(document.querySelectorAll('.ai-say.on,.ai-say.was-on'), function (b) {
      b.classList.remove('on', 'was-on');
    });
  }

  function speak(text, btn) {
    if (!TTS_OK) {
      var msg = document.createElement('div');
      msg.className = 'toast show';
      msg.textContent = '这个浏览器不支持朗读';
      var host = btn && btn.closest && btn.closest('.app-screen');
      if (host) { host.appendChild(msg); setTimeout(function () { msg.remove(); }, 1600); }
      return;
    }
    var toggleOff = !!(btn && btn.classList.contains('on'));
    stopSpeak();
    if (toggleOff) return;

    var parts = speechParts(text);
    if (!parts.length) return;
    var my = speechSeq;
    if (btn) btn.classList.add('on', 'was-on');

    function next(i) {
      if (my !== speechSeq) return;
      if (i >= parts.length) {
        if (btn) btn.classList.remove('on', 'was-on');
        return;
      }
      var u = new SpeechSynthesisUtterance(parts[i].text);
      var v = pickVoice();
      if (v) u.voice = v;
      u.lang = (v && v.lang) || 'zh-CN';
      u.rate = getCfg().rate || 0.95;
      u.pitch = 1;
      u.volume = 1;
      u.onend = u.onerror = function () {
        if (my !== speechSeq) return;
        gapTimer = setTimeout(function () { next(i + 1); }, parts[i].gap);
      };
      try { window.speechSynthesis.speak(u); }
      catch (e) { if (btn) btn.classList.remove('on', 'was-on'); }
    }
    /* cancel() 之后立刻 speak() 在部分浏览器会被吞掉，隔一帧再开始 */
    gapTimer = setTimeout(function () { next(0); }, 30);
  }

  function toast(root, msg) {
    var t = root.querySelector('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; root.appendChild(t); }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._tm);
    t._tm = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  /* ---------------- 气泡 ---------------- */
  /* 棱的头像：光棱崽四态，随回复语气切换；app.js 未就绪时退回静态图 */
  function aiAvatar(text) {
    var A = window.ZG_AVATAR;
    var mood = A && A.mood ? A.mood(text) : 'calm';
    var src = A && A.src ? A.src(mood) : 'assets/design/avatar/glz-calm.png';
    var s = document.createElement('span');
    s.className = 'ai-dot glz-ava';
    s.innerHTML = '<img src="' + src + '" alt="棱">';
    return s;
  }

  function sayBtn(text) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'ai-say';
    b.innerHTML = '<svg class="ico ico-14"><use href="#i-speak"/></svg><span>朗读</span>';
    b.addEventListener('click', function (e) { e.stopPropagation(); speak(text, b); });
    return b;
  }

  /* 收进急救箱：分类由用户自己选，不再由程序从棱的回复里瞎猜。
     （旧逻辑只扫棱那句话的情绪词，像「在呢。」这种陪伴话没有情绪词，
       就被兜底塞成「焦虑」，和用户真实的情绪完全对不上。） */
  var KIT_TAGS = ['通用', '焦虑', '低落', '烦躁', '疲惫'];

  function kitBtn(text) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'ai-say ai-kit';
    b.innerHTML = '<svg class="ico ico-14"><use href="#i-aid"/></svg><span>收进急救箱</span>';
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      var S = window.ZG_STORE;
      if (!S) return;
      var root = b.closest('.app-screen') || document;
      if (S.kitHas(text)) {
        toast(root, '这句已经在你的急救箱里了 ✿');
        return;
      }
      /* 弹一个小选择：这句话想放进哪一类。默认「通用」，用户说了算。 */
      var mask = document.createElement('div');
      mask.className = 'sheet-mask';
      var sheet = document.createElement('div');
      sheet.className = 'sheet zg-kit-pick';
      sheet.innerHTML =
        '<div class="sheet-h"></div>' +
        '<div style="padding:0 20px 6px">' +
          '<div style="font-size:17px;font-weight:600">收进急救箱</div>' +
          '<div style="font-size:12px;color:var(--txt2);line-height:1.7;margin-top:6px">' +
            '这句话，你想让它在哪种时刻翻出来陪你？' +
          '</div>' +
          '<div style="font-size:12px;color:var(--txt3);line-height:1.6;margin-top:6px">' +
            '「在呢」这类陪伴话选「通用」就好；选错了以后也能改。' +
          '</div>' +
        '</div>' +
        '<div style="padding:10px 20px 0">' +
          '<div class="seg zg-kit-pick-tags">' + KIT_TAGS.map(function (t, i) {
            return '<span data-t="' + t + '"' + (i === 0 ? ' class="on"' : '') + '>' + t + '</span>';
          }).join('') + '</div>' +
          '<button class="btn-p zg-kit-pick-save" style="width:100%;margin-top:16px">收好</button>' +
        '</div>';
      root.appendChild(mask);
      root.appendChild(sheet);
      function close() { mask.remove(); sheet.remove(); }
      mask.addEventListener('click', close);
      [].forEach.call(sheet.querySelectorAll('.zg-kit-pick-tags span'), function (s) {
        s.addEventListener('click', function () {
          [].forEach.call(sheet.querySelectorAll('.zg-kit-pick-tags span'), function (x) { x.classList.remove('on'); });
          s.classList.add('on');
        });
      });
      sheet.querySelector('.zg-kit-pick-save').addEventListener('click', function () {
        var sel = sheet.querySelector('.zg-kit-pick-tags span.on');
        var tag = sel ? sel.dataset.t : '通用';
        var title = text.replace(/[。！？!?].*$/, '').slice(0, 16) || '棱说的一句话';
        S.kitAdd({ title: title, detail: text, tag: tag, source: 'chat' });
        close();
        b.classList.add('on');
        toast(root, '收好了（' + tag + '），急的时候可以翻出来看看 ✿');
      });
    });
    return b;
  }

  function bubble(role, text) {
    var row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;margin-bottom:16px' + (role === 'user' ? ';justify-content:flex-end' : '');
    var box = document.createElement('div');
    box.className = 'ai-bub ' + (role === 'user' ? 'ai-bub-u' : 'ai-bub-a');
    box.textContent = text;

    if (role === 'ai') {
      row.appendChild(aiAvatar(text));
      var col = document.createElement('div');
      col.style.cssText = 'max-width:270px';
      col.appendChild(box);
      var aiBar = document.createElement('div');
      aiBar.className = 'ai-acts';
      aiBar.appendChild(sayBtn(text));
      aiBar.appendChild(kitBtn(text));
      col.appendChild(aiBar);
      row.appendChild(col);
    } else {
      row.appendChild(box);
    }
    return row;
  }

  function typingRow() {
    var row = document.createElement('div');
    row.className = 'ai-typing';
    row.style.cssText = 'display:flex;gap:8px;margin-bottom:16px';
    row.appendChild(aiAvatar());
    var box = document.createElement('div');
    box.className = 'ai-bub ai-bub-a';
    box.style.padding = '10px 16px';
    box.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
    row.appendChild(box);
    return row;
  }

  /* 时间分隔：跟微信一样，消息之间隔久了才出现一条居中的时间。
     不做「每条都挂时间」——那样一屏全是数字，反而吵。 */
  function clockOf(ts) {
    var d = new Date(ts);
    var h = d.getHours(), m = d.getMinutes();
    var ap = h < 6 ? '凌晨' : h < 12 ? '上午' : h < 13 ? '中午' : h < 18 ? '下午' : '晚上';
    var hh = h % 12; if (hh === 0) hh = 12;
    return ap + hh + ':' + ('0' + m).slice(-2);
  }
  function timeLabel(ts, withDay) {
    var t = clockOf(ts);
    if (!withDay) return t;
    var d = new Date(ts), n = new Date();
    var same = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
    if (same) return '今天 ' + t;
    var yd = new Date(n.getTime() - 86400000);
    if (d.getFullYear() === yd.getFullYear() && d.getMonth() === yd.getMonth() && d.getDate() === yd.getDate()) return '昨天 ' + t;
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + t;
  }
  function timeDivider(ts, withDay) {
    var row = document.createElement('div');
    row.className = 'zg-chat-time';
    row.textContent = timeLabel(ts, withDay);
    return row;
  }

  /* 空对话时的三个开口：不是引导教程，是替用户把最难的第一句说出来 */
  function quickStarts(onPick) {
    var wrap = document.createElement('div');
    wrap.className = 'zg-chat-quick';
    ['有点累', '说不清楚', '今天还行'].forEach(function (t) {
      var b = document.createElement('span');
      b.textContent = t;
      b.addEventListener('click', function () { onPick(t); });
      wrap.appendChild(b);
    });
    return wrap;
  }

  /* ---------------- 对话 ---------------- */
  function mountChat(el) {
    var scroller = null;
    [].forEach.call(el.querySelectorAll('div'), function (d) {
      var overflowY = getComputedStyle(d).overflowY;
      if (overflowY !== 'auto' && overflowY !== 'scroll') return;
      if (!scroller && d.querySelector('.typing')) scroller = d;
    });
    if (!scroller) [].forEach.call(el.querySelectorAll('div'), function (d) {
      var overflowY = getComputedStyle(d).overflowY;
      if (!scroller && (overflowY === 'auto' || overflowY === 'scroll')) scroller = d;
    });
    var input = el.querySelector('textarea[placeholder]') || el.querySelector('input[placeholder]');
    if (!scroller || !input) return;

    /* 语义锚点：布局细节集中在 app.css，不再靠样式嗅探 + 内联魔法数 */
    scroller.classList.add('zg-chat-scroll');
    var inputBar = input.parentElement && input.parentElement.parentElement;
    if (inputBar) inputBar.classList.add('zg-chat-input');
    input.style.fontSize = '16px';

    /* 输入框像微信一样随内容长高：从 min-height 起，到 max-height 为止，
       超过上限后在框内滚动。输入栏往上长时，聊天区同步让出同样高度，
       避免最新消息被输入栏盖住。 */
    var isArea = input.tagName === 'TEXTAREA';
    function applyAreaHeight() {
      var extra = Math.max(0, input.offsetHeight - 44);
      scroller.style.setProperty('--zg-ta-extra', extra + 'px');
    }
    function autoGrow() {
      if (!isArea) return;
      input.style.height = 'auto';
      var max = 120;
      var next = Math.min(input.scrollHeight, max);
      if (next < 44) next = 44;
      input.style.height = next + 'px';
      input.style.overflowY = input.scrollHeight > max ? 'auto' : 'hidden';
      applyAreaHeight();
      scrollBottom();
    }
    if (isArea) {
      input.addEventListener('input', autoGrow);
      setTimeout(autoGrow, 0);
    }

    var sendBtn = input.parentElement.querySelector('use[href="#i-send"]');
    sendBtn = sendBtn ? sendBtn.closest('span') : null;

    /* 单一对话线程：不再分模式，棱自己判断怎么回 */
    var thread = getHistoryOf('main');
    var modeKey = 'companion';
    var mode = MODES.companion;
    var busy = false;

    /* 模式条改成一句安静的状态说明；不再有可切换的按钮 */
    var segBar = el.querySelector('.seg');
    if (segBar && segBar.parentNode) {
      var bar = segBar.parentNode;
      bar.innerHTML = '<div class="zg-chat-status">安安静静陪着你 · 想聊什么都可以</div>';
    }
    var subTitle = null;
    [].forEach.call(el.querySelectorAll('span,div'), function (n) {
      if (!subTitle && !n.children.length && /^在线/.test((n.textContent || '').trim())) subTitle = n;
    });
    if (subTitle) {
      subTitle.textContent = '在线 · ' + mode.sub;
      subTitle.style.color = mode.color;
    }
    function paintMode() {
      el.dataset.mode = modeKey;
      el.style.setProperty('--mode-c', mode.color);
      el.style.setProperty('--mode-bg', mode.bg);
      el.style.setProperty('--mode-line', mode.color + '55');
      el.style.setProperty('--mode-c2', mode.light);
      el.style.setProperty('--mode-dark', mode.dark);
      el.style.setProperty('--mode-glow', mode.color + '24');
      el.style.setProperty('--mode-shadow', mode.color + '4D');
      if (sendBtn) sendBtn.style.background = mode.color;
    }
    function scrollBottom() { scroller.scrollTop = scroller.scrollHeight; }

    /* 离线兜底：一个回复池，每次换着说，不再"说累就永远那一句"。
       仍是一个人很短的回应，不假装是联网生成的长篇。 */
    var OFFLINE_POOL = {
      tired: ['嗯，听着就累。先别撑着。', '今天到这儿已经很不容易了。', '累就先歇会儿，我在这儿。', '光暗一点也没关系。', '不用马上好起来。'],
      sleep: ['还没睡呀。', '睡不着就先躺着，别逼自己。', '嗯，夜里人容易想多。', '我醒着，你想说就说。'],
      sad: ['我在。', '听起来不太好受。', '不用急着讲清楚。', '慢慢说，我听着。', '这种时候是挺难熬的。'],
      anxious: ['嗯，这事确实压人。', '先不用一下子想完。', '慌的时候，摸摸手边实在的东西。', '慢慢来，我在。'],
      happy: ['听着我也亮了一点。', '真好。', '这样的时刻值得停一下。', '嗯嗯，我在替你高兴。'],
      plain: ['在呢。', '嗯，然后呢？', '我听着。', '你说。', '这个我想多听一点。', '嗯。', '我在。']
    };
    var offlineCursor = {};
    function pick(pool) {
      var arr = OFFLINE_POOL[pool] || OFFLINE_POOL.plain;
      var i = offlineCursor[pool] || 0;
      offlineCursor[pool] = i + 1;
      return arr[i % arr.length];
    }
    function localReply(text) {
      var t = text || '';
      if (/累|疲惫|困|没劲|提不起|乏力/.test(t)) return pick('tired');
      if (/睡|失眠|睡不着/.test(t)) return pick('sleep');
      if (/难过|哭|委屈|想哭|伤心|难受/.test(t)) return pick('sad');
      if (/焦虑|紧张|慌|压力|ddl|截止|急/.test(t)) return pick('anxious');
      if (/开心|高兴|不错|顺利|轻松|好事/.test(t)) return pick('happy');
      return pick('plain');
    }
    function deliverOffline(tp, text) {
      tp.remove();
      var reply = localReply(text);
      var now = Date.now();
      thread.push({ r: 'u', t: text, ts: now }, { r: 'a', t: reply, ts: now + 1 });
      saveHistoryOf('main', thread);
      scroller.appendChild(bubble('ai', reply));
      pruneActs();
      scrollBottom();
      busy = false;
      if (sendBtn) sendBtn.style.opacity = '1';
      toast(el, '网络没连上，先用离线陪伴回应你');
    }

    /* 隔了 15 分钟以上才值得再插一条时间，否则一段连续对话会被切成好几块 */
    function needDivider(ts) {
      var last = thread[thread.length - 1];
      return !last || ts - last.ts > 15 * 60 * 1000;
    }

    /* 朗读 / 收藏只留在最新那条回复上。每条都挂一排小字，
       读起来像一列清单，不像一次对话 */
    function pruneActs() {
      var all = scroller.querySelectorAll('.ai-acts');
      for (var i = 0; i < all.length - 1; i++) {
        if (all[i].parentNode) all[i].parentNode.removeChild(all[i]);
      }
    }

    /* 渲染唯一那条对话；没聊过时放一句招呼 + 三个开口。
       时间分隔只在这几条之间隔得够久时出现，跟微信一个规则。 */
    function renderThread() {
      scroller.innerHTML = '';
      if (!thread.length) {
        scroller.appendChild(timeDivider(Date.now(), true));
        scroller.appendChild(bubble('ai', GREETING));
        scroller.appendChild(quickStarts(function (t) {
          input.value = t;
          autoGrow();
          send();
        }));
      } else {
        var prev = 0;
        thread.forEach(function (m) {
          if (!prev || m.ts - prev > 15 * 60 * 1000) {
            scroller.appendChild(timeDivider(m.ts, !prev));
          }
          prev = m.ts;
          scroller.appendChild(bubble(m.r === 'u' ? 'user' : 'ai', m.t));
        });
        pruneActs();
      }
      scrollBottom();
    }

    paintMode();
    renderThread();

    function fail(msg) {
      var t = scroller.querySelector('.ai-typing');
      if (t) t.remove();
      busy = false;
      toast(el, msg || '棱刚才走神了，再试一次');
      if (sendBtn) sendBtn.style.opacity = '1';
    }

    /* 最近几天的真实记录，摘要成一小段给棱当上下文。
       只读本机 ZG_STORE，没有记录就返回空串，不编造。 */
    function recentState() {
      var S = window.ZG_STORE;
      if (!S || !S.lastNDays) return '';
      var days = S.lastNDays(7) || [];
      var lines = [];
      days.forEach(function (d) {
        if (!d.items || !d.items.length) return;
        var mood = d.mood && d.mood.label ? d.mood.label : '';
        var notes = [];
        d.items.forEach(function (r) {
          if (r.text && notes.length < 2) notes.push(r.text.slice(0, 40));
        });
        if (!mood && !notes.length) return;
        var md = d.date.slice(5);
        lines.push('- ' + md + (mood ? '：' + mood : '') + (notes.length ? '（' + notes.join('；') + '）' : ''));
      });
      return lines.slice(-6).join('\n');
    }

    function send(spoken) {
      var text = (spoken || input.value || '').trim();
      if (!text || busy) return;
      var cfg = getCfg();
      var url = apiURL();
      busy = true;
      if (sendBtn) sendBtn.style.opacity = '.55';

      /* 对方主动说过的人/事/偏好，悄悄记进本地，不打断对话 */
      if (window.ZG_MEMORY) window.ZG_MEMORY.remember(text);

      /* 开口只会用一次：说出去之后它就退场，不留在对话里当装饰 */
      var qk = scroller.querySelector('.zg-chat-quick');
      if (qk) qk.remove();
      /* 空态那条时间已经标过「今天」，第一条消息紧接着它，别再插一条 */
      var introHasTime = !scroller.querySelector('.ai-bub-u') && scroller.querySelector('.zg-chat-time');
      if (!introHasTime && needDivider(Date.now())) {
        scroller.appendChild(timeDivider(Date.now(), !thread.length));
      }
      scroller.appendChild(bubble('user', text));
      input.value = '';
      if (isArea) { input.style.height = '44px'; input.style.overflowY = 'hidden'; }
      var tp = typingRow();
      scroller.appendChild(tp);
      scrollBottom();

      /* 把相关记忆、最近几天的真实记录带进提示词；没有就不带，别生硬罗列 */
      var mem = window.ZG_MEMORY ? window.ZG_MEMORY.context(text) : '';
      var recent = recentState();
      var systemText = SYSTEM
        + '\n\n【我记得的事】\n' + (mem || '（暂时没有，不要凭空编造）')
        + (recent ? '\n\n【对方最近的记录】\n' + recent : '');
      var msgs = [{ role: 'system', content: systemText }]
        .concat(thread.slice(-20).map(function (m) {
          return { role: m.r === 'u' ? 'user' : 'assistant', content: m.t };
        }))
        .concat([{ role: 'user', content: text }]);

      var headers = { 'content-type': 'application/json' };
      if (cfg.key) headers['x-ai-key'] = cfg.key;   // 只有本机调试才可能用到

      var req = url
        ? fetch(url, {
            method: 'POST',
            headers: headers,
            body: JSON.stringify({ model: cfg.model, messages: msgs, temperature: mode.temp, max_tokens: 260 })
          })
        : Promise.reject(new Error('离线模式'));
      req.then(function (r) {
        return r.json().then(function (j) { return { ok: r.ok, status: r.status, j: j }; });
      }).then(function (res) {
        if (!res.ok) {
          var e = res.j && (res.j.error && (res.j.error.message || res.j.error) || res.j.message);
          throw new Error(typeof e === 'string' ? e : ('HTTP ' + res.status));
        }
        var reply = res.j.choices && res.j.choices[0] && res.j.choices[0].message
          ? res.j.choices[0].message.content.trim() : '';
        if (!reply) throw new Error('空回复');
        tp.remove();
        var now = Date.now();
        thread.push({ r: 'u', t: text, ts: now }, { r: 'a', t: reply, ts: now + 1 });
        saveHistoryOf('main', thread);
        scroller.appendChild(bubble('ai', reply));
        pruneActs();
        scrollBottom();
        busy = false;
        if (sendBtn) sendBtn.style.opacity = '1';
        if (getCfg().auto) {
          var last = scroller.querySelectorAll('.ai-say');
          speak(reply, last[last.length - 1]);
        }
      }).catch(function (err) {
        /* 线上优先，失败就落到离线陪伴，不让棱沉默 */
        deliverOffline(tp, text);
      });
    }

    if (sendBtn) sendBtn.addEventListener('click', function () { send(); });
    input.addEventListener('keydown', function (e) {
      /* 多行框：Enter 发送，Shift+Enter 换行（和微信一致）。
         手机上换行交给键盘本身的换行键，回车键即发送。 */
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        send();
        return;
      }
      if (e.key === 'Enter' && e.shiftKey) {
        /* 让 textarea 自行插入换行，随后重算高度 */
        setTimeout(autoGrow, 0);
      }
    });

    /* 长按说话 → 转文字 → 直接发给棱 */
    if (window.ZG_VOICE) {
      window.ZG_VOICE.bindChat(el, {
        send: send,
        setText: function (t) { input.value = t; autoGrow(); scrollBottom(); },
        toast: function (m) { toast(el, m); }
      });
    }
  }

  /* ---------------- 设置入口 ---------------- */
  function mountSettings(el) {
    var sc = el.querySelector('div[style*="overflow-y:auto"]');
    if (!sc) return;

    var card = document.createElement('div');
    card.className = 'row';
    card.style.cssText = 'margin:12px 20px;border:1px solid var(--border);border-radius:14px;background:#fff';
    card.innerHTML =
      '<div class="ric" style="background:var(--orange-bg);color:var(--primary-deep)">✦</div>' +
      '<div class="rt">棱的模型</div>' +
      '<div class="rv" id="zgAiModel">' + getCfg().model + '</div>' +
      '<div class="ra">›</div>';
    sc.insertBefore(card, sc.firstChild);

    card.addEventListener('click', function () {
      var cfg = getCfg();
      var mask = document.createElement('div');
      mask.className = 'sheet-mask';
      var sheet = document.createElement('div');
      sheet.className = 'sheet';
      sheet.innerHTML =
        '<div class="sheet-h"></div>' +
        '<div style="padding:0 20px 6px">' +
          '<div style="font-size:17px;font-weight:600">棱的模型</div>' +
          '<div style="font-size:12px;color:var(--txt2);line-height:1.7;margin-top:6px">' +
            '用智谱 GLM-4-Flash（免费）。Key 存在服务端，不会出现在这部手机上。' +
          '</div>' +
        '</div>' +
        '<div style="padding:10px 20px 0">' +
          '<div style="font-size:12px;color:var(--txt2);margin:0 0 6px">服务地址（一般不用改）</div>' +
          '<input id="zgAiBase" class="inp" style="width:100%;margin:0 0 12px;font-size:13px" placeholder="https://xxx.workers.dev">' +
          '<div style="font-size:12px;color:var(--txt2);margin:0 0 6px">模型</div>' +
          '<input id="zgAiModelInput" class="inp" style="width:100%;margin:0 0 12px;font-size:14px" placeholder="glm-4-flash">' +
          '<div style="font-size:12px;color:var(--txt2);margin:0 0 6px">Key（可选，留空就用服务端那把）</div>' +
          '<input id="zgAiKey" class="inp" style="width:100%;margin:0 0 12px;font-size:13px" placeholder="留空即可">' +
          '<div class="row" style="border:none;border-top:1px solid var(--border);padding:10px 0">' +
            '<span class="rt">自动朗读棱的回复</span><span class="sw" id="zgAiAuto"></span>' +
          '</div>' +
          '<div class="row" style="border:none;border-top:1px solid var(--border);padding:10px 0">' +
            '<span class="rt">语速</span>' +
            '<div class="seg" id="zgAiRate"><span data-r="0.85">慢</span><span data-r="0.95">正常</span><span data-r="1.1">快</span></div>' +
          '</div>' +
          '<div style="border-top:1px solid var(--border);padding:12px 0 4px">' +
            '<div style="font-size:13px;font-weight:600">朗读声音</div>' +
            '<div style="font-size:11.5px;color:var(--txt3);line-height:1.6;margin:4px 0 8px">' +
              '点一下就能试听。选「晓晓 / 云希」这类自然音色，听起来更像真人；不同设备可用的音色不一样。' +
            '</div>' +
            '<div class="seg" id="zgVoiceList" style="display:flex;width:100%;flex-wrap:wrap;gap:6px;max-height:96px;overflow:auto"></div>' +
          '</div>' +
          '<button class="btn-p" id="zgAiSave" style="width:100%;margin-top:14px">保存</button>' +
          '<div style="font-size:11.5px;color:var(--txt3);line-height:1.7;margin-top:10px;padding-bottom:8px">' +
            '服务地址和 Key 只在换服务端时才会用到。' +
          '</div>' +
        '</div>';

      el.appendChild(mask);
      el.appendChild(sheet);

      var iBase = sheet.querySelector('#zgAiBase');
      var iModel = sheet.querySelector('#zgAiModelInput');
      var iKey = sheet.querySelector('#zgAiKey');
      var iAuto = sheet.querySelector('#zgAiAuto');
      var iRate = sheet.querySelector('#zgAiRate');
      var iVoice = sheet.querySelector('#zgVoiceList');
      iBase.value = cfg.base;
      iModel.value = cfg.model;
      iKey.value = cfg.key;
      iBase.placeholder = BASE || 'https://xxx.workers.dev';
      if (cfg.auto) iAuto.classList.add('on');
      var rates = [].slice.call(iRate.querySelectorAll('span'));
      function paintRate() {
        rates.forEach(function (s) { s.classList.toggle('on', Number(s.dataset.r) === (cfg.rate || 0.95)); });
      }
      paintRate();
      rates.forEach(function (s) {
        s.addEventListener('click', function () { cfg.rate = Number(s.dataset.r); paintRate(); });
      });
      iAuto.addEventListener('click', function () { iAuto.classList.toggle('on'); });

      /* 音色：自然音色排前面，点一下即试听，保存后对该设备生效 */
      var voices = voicelist();
      var current = cfg.voice || ((pickVoice() || {}).voiceURI || '');
      if (!voices.length) {
        iVoice.innerHTML = '<span style="font-size:12px;color:var(--txt3)">这个浏览器没有中文朗读音色</span>';
      } else {
        voices.slice(0, 8).forEach(function (v) {
          var s = document.createElement('span');
          s.textContent = voiceLabel(v);
          s.title = v.name;
          if (v.voiceURI === current) s.classList.add('on');
          s.addEventListener('click', function () {
            cfg.voice = v.voiceURI;
            [].forEach.call(iVoice.children, function (c) { c.classList.toggle('on', c === s); });
            speak('我在呢。想说什么都行，不想说就待着。', null);
          });
          iVoice.appendChild(s);
        });
      }

      function close() { mask.remove(); sheet.remove(); }
      mask.addEventListener('click', close);
      sheet.querySelector('#zgAiSave').addEventListener('click', function () {
        setCfg({
          base: iBase.value.trim(),
          model: iModel.value.trim() || DEFAULT.model,
          key: iKey.value.trim(),
          auto: iAuto.classList.contains('on') ? 1 : 0,
          rate: cfg.rate || 0.95,
          voice: cfg.voice || ''
        });
        var lb = el.querySelector('#zgAiModel');
        if (lb) lb.textContent = iModel.value.trim() || DEFAULT.model;
        close();
        toast(el, '已保存');
        if (window.ZG_VOICE) window.ZG_VOICE.check();
      });
    });
  }

  /* 对话历史：统一为一条真实聊天记录，供 p16 展示。
     兼容旧版本按模式分开存的数据（companion/analysis/guide）。 */
  function allHistory() {
    var merged = getHistoryOf('main').slice();
    ['companion', 'analysis', 'guide'].forEach(function (k) {
      merged = merged.concat(getHistoryOf(k));
    });
    if (!merged.length) return [];
    merged.sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
    var last = merged[merged.length - 1];
    var lastAi = null;
    for (var i = merged.length - 1; i >= 0; i--) { if (merged[i].r === 'a') { lastAi = merged[i]; break; } }
    return [{
      mode: 'main',
      label: '和棱的聊天',
      messages: merged,
      count: merged.length,
      ts: last.ts || 0,
      preview: (lastAi && lastAi.t) || (last.t || '')
    }];
  }

  window.ZG_AI = {
    mountChat: mountChat,
    mountSettings: mountSettings,
    getCfg: getCfg,
    apiURL: apiURL,
    speak: speak,
    stopSpeak: stopSpeak,
    allHistory: allHistory
  };
})();
