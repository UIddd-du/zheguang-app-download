/* ============================================================
   折光 · 功能层：把真记录喂回各个页面 + 交互收口
   依赖 store.js，在 app.js 的 initScreen() 里按屏调用。
   ============================================================ */
(function () {
  'use strict';
  var S = window.ZG_STORE;
  if (!S) return;

  function q(root, sel) { return root.querySelector(sel); }
  function qa(root, sel) { return [].slice.call(root.querySelectorAll(sel)); }
  function node(html) { var d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; }
  function escapeHTML(s) {
    return String(s || '').replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function byText(root, text, max) {
    /* 取最后一个匹配 = 最内层元素，避免误伤外层容器 */
    var all = root.querySelectorAll('div,span'), found = null;
    for (var i = 0; i < all.length; i++) {
      var t = (all[i].textContent || '').trim();
      if (t && t.length < (max || 170) && t.indexOf(text) > -1) found = all[i];
    }
    return found;
  }
  function fmt(ts) {
    var d = new Date(ts);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 · ' +
      ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  /* 本周一 → 周日，固定 7 格，和 p14 那个七点同一口径。
     已过去的日子复用 lastNDays 的真实数据；今天之后只放空占位，不编数据。 */
  function weekDays() {
    var WK = ['日', '一', '二', '三', '四', '五', '六'];
    var all = S.lastNDays(7);
    var offset = (new Date().getDay() + 6) % 7;      /* 距本周一几天 */
    var out = all.slice(6 - offset);
    for (var i = 1; i <= 6 - offset; i++) {
      var d = new Date();
      d.setHours(12, 0, 0, 0);
      d.setDate(d.getDate() + i);
      out.push({
        date: d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2),
        day: d.getDate(),
        weekday: WK[d.getDay()],
        items: [], mood: null, weather: null,
        future: true
      });
    }
    return out;
  }
  window.ZG_WEEK = weekDays;

  function toast(el, msg) {
    var root = el.closest('.app-screen') || el;
    var t = q(root, '.toast');
    if (!t) { t = node('<div class="toast"></div>'); root.appendChild(t); }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._tm);
    t._tm = setTimeout(function () { t.classList.remove('show'); }, 1800);
  }

  /* 弹层盖上来时把 toast 收掉：先前的「正在取一次定位…」会正好压在新弹层上方 */
  function dimToast(root) {
    var t = q(root, '.toast');
    if (t) t.classList.remove('show');
  }

  /* App 内弹层：替代浏览器原生 prompt/confirm，风格与急救箱编辑一致。
     askSheet(host, {title, hint, placeholder, value, max, ok, onOk}) */
  function askSheet(host, opt) {
    var root = host.closest('.app-screen') || host;
    var mask = node('<div class="sheet-mask"></div>');
    var sheet = node('<div class="sheet ask-sheet">' +
      '<div class="sheet-h"></div>' +
      '<div style="padding:0 20px 4px">' +
        '<div style="font-size:16px;font-weight:600;line-height:1.4">' + escapeHTML(opt.title || '') + '</div>' +
        (opt.hint ? '<div style="font-size:12px;color:var(--txt2);line-height:1.6;margin-top:4px">' + escapeHTML(opt.hint) + '</div>' : '') +
      '</div>' +
      '<div style="padding:10px 20px 0">' +
        '<input class="inp ask-input" style="width:100%;height:44px;font-size:14px;margin-bottom:0" placeholder="' + escapeHTML(opt.placeholder || '') + '"' +
          ' value="' + escapeHTML(opt.value || '') + '"' + (opt.max ? ' maxlength="' + opt.max + '"' : '') + '>' +
        '<div style="display:flex;gap:10px;margin-top:14px">' +
          '<button class="ask-cancel" style="flex:1;background:none;border:1px solid var(--border);border-radius:999px;color:var(--txt2);font-size:14px;height:44px">取消</button>' +
          '<button class="btn-p ask-ok" style="flex:1;width:auto;margin:0;height:44px;font-size:14px">' + escapeHTML(opt.ok || '保存') + '</button>' +
        '</div>' +
      '</div></div>');
    root.appendChild(mask); root.appendChild(sheet);
    function close() { mask.remove(); sheet.remove(); }
    mask.addEventListener('click', close);
    q(sheet, '.ask-cancel').addEventListener('click', close);
    var input = q(sheet, '.ask-input');
    q(sheet, '.ask-ok').addEventListener('click', function () {
      var val = input.value.trim();
      if (!val) { toast(root, '先写一点点吧'); input.focus(); return; }
      if (opt.onOk(val) === false) return;
      close();
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); q(sheet, '.ask-ok').click(); }
      if (e.key === 'Escape') close();
    });
    setTimeout(function () { try { input.focus(); } catch (e) {} }, 60);
    return close;
  }

  /* 确认弹层：替代 confirm */
  function confirmSheet(host, opt, onYes) {
    var root = host.closest('.app-screen') || host;
    dimToast(root);
    var mask = node('<div class="sheet-mask"></div>');
    var sheet = node('<div class="sheet ask-sheet">' +
      '<div class="sheet-h"></div>' +
      '<div style="padding:0 20px 4px">' +
        '<div style="font-size:15px;font-weight:600;line-height:1.4">' + escapeHTML(opt.title || '确认') + '</div>' +
        (opt.hint ? '<div style="font-size:12px;color:var(--txt2);line-height:1.6;margin-top:4px">' + escapeHTML(opt.hint) + '</div>' : '') +
      '</div>' +
      '<div style="display:flex;gap:10px;padding:14px 20px 20px">' +
        '<button class="ask-cancel" style="flex:1;background:none;border:1px solid var(--border);border-radius:999px;color:var(--txt2);font-size:14px;height:44px">取消</button>' +
        '<button class="btn-p ask-yes" style="flex:1;width:auto;margin:0;height:44px;font-size:14px">' + escapeHTML(opt.ok || '确定') + '</button>' +
      '</div></div>');
    root.appendChild(mask); root.appendChild(sheet);
    function close() { mask.remove(); sheet.remove(); }
    mask.addEventListener('click', close);
    q(sheet, '.ask-cancel').addEventListener('click', close);
    q(sheet, '.ask-yes').addEventListener('click', function () { onYes(); close(); });
  }
  function addOnce(entry) {
    var today = S.dateKey();
    var hit = S.list().some(function (r) {
      return r.date === today && r.type === entry.type &&
        (r.label || '') === (entry.label || '') &&
        (r.text || '') === (entry.text || '') &&
        (r.names || []).join(',') === (entry.names || []).join(',');
    });
    if (!hit) S.add(entry);
  }

  /* ---------- 行动：全 App 只有这一套标签口径 ----------
     今天做过 → 昨天做过 → 前天做过 → 近期做过（3-6 天）
     → 上周做过（7-13 天）→ 有阵子没做（14-29 天）→ 好久没做（30 天以上）。
     只认本机 type:'action' 的真实记录，不数连续、不惩罚断掉的日子，
     断了也只是换个更轻的说法，不说「失败」。 */
  function actionLabel(name) {
    var last = S.actionLast(name);
    var d = S.daysAgo(last);
    if (d === null) return '还没记过';
    if (d <= 0) return '今天做过';
    if (d === 1) return '昨天做过';
    if (d === 2) return '前天做过';
    if (d <= 6) return '近期做过';
    if (d <= 13) return '上周做过';
    if (d <= 29) return '有阵子没做';
    return '好久没做';
  }
  /* 本周七天（周一 → 周日）的日期键，给七个点定坐标 */
  function weekKeys() {
    var d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));   // 周一 = 0，周日 = 6
    var out = [];
    for (var i = 0; i < 7; i++) {
      var x = new Date(d.getTime());
      x.setDate(d.getDate() + i);
      out.push(S.dateKey(x));
    }
    return out;
  }
  /* 七个点固定对应「本周一到周日」：周四记的就在第四点亮，不跟着今天滑动。
     还没到的日子先空着；只反映哪天真的记过，不数连续。 */
  function actionDots(name) {
    var marked = {};
    S.list().forEach(function (r) {
      if (r.type === 'action' && (r.names || []).indexOf(name) > -1) marked[r.date] = 1;
    });
    var wd = ['一', '二', '三', '四', '五', '六', '日'];
    return weekKeys().map(function (key, i) {
      var hit = !!marked[key];
      return '<i' + (hit ? ' class="d"' : '') + ' title="周' + wd[i] +
        (hit ? ' · 做过' : ' · 没记') + '"></i>';
    }).join('');
  }
  function actionRow(name, home) {
    var done = S.actionLast(name) === S.dateKey();
    var key = 'act:' + name;
    if (home) {
      return node('<div class="chk' + (done ? ' done' : '') + '" data-chk="' + escapeHTML(key) +
        '" data-zk="' + escapeHTML(key) + '">' +
        '<span class="box' + (done ? ' done' : '') + '"></span>' +
        '<span class="nm">' + escapeHTML(name) + '</span>' +
        '<span class="ct">' + actionLabel(name) + '</span></div>');
    }
    return node('<div style="display:flex;align-items:center;height:72px;border-radius:14px;background:#fff;' +
      'border:1px solid var(--border);padding:0 14px;margin-bottom:10px;gap:12px">' +
      '<span class="chk' + (done ? ' done' : '') + '" data-chk="' + escapeHTML(key) +
      '" data-zk="' + escapeHTML(key) + '" style="height:auto">' +
      '<span class="box' + (done ? ' done' : '') + '" style="width:28px;height:28px"></span></span>' +
      '<div style="flex:1"><div style="font-size:14px;font-weight:600' +
      (done ? ';text-decoration:line-through;color:var(--txt3)' : '') + '">' + escapeHTML(name) + '</div>' +
      '<div style="font-size:12px;color:var(--txt2);margin-top:2px">' + actionLabel(name) + '</div></div>' +
      '<span class="dots7">' + actionDots(name) + '</span></div>');
  }
  /* 首页与打卡页共用同一份清单和同一套标签，不会各说各话 */
  function renderHomeActions(el) {
    var card = qa(el, '.card').filter(function (c) {
      var t = q(c, '.card-t');
      return t && t.textContent.indexOf('今日行动') > -1;
    })[0];
    if (!card) return;
    qa(card, '.chk').forEach(function (r) { r.remove(); });
    S.actionList().forEach(function (name) { card.appendChild(actionRow(name, true)); });
  }
  function renderCheckActions(el) {
    var add = q(el, '.btn-dash');
    if (!add) return;
    qa(el, 'div[style*="height:72px"]').forEach(function (r) { r.remove(); });
    S.actionList().forEach(function (name) {
      add.parentNode.insertBefore(actionRow(name, false), add);
    });
  }
  /* 勾选/取消勾选：先落库，再只重画这一行，
     「今天做过 / 还没记过」和七个点当场跟着变，卡片不闪、滚动位置不动。 */
  function refreshActionLists(root) {
    if (!root) return;
    if (root.dataset && root.dataset.pid === 'p14') renderCheckActions(root);
    else renderHomeActions(root);
  }
  function setActionDone(name, done, root) {
    if (!name) return;
    if (done) S.actionMark(name); else S.actionUnmark(name);
    var host = root || document.querySelector('.app-screen.in') || document.querySelector('.app-screen');
    if (!host) return S.actionLast(name) === S.dateKey();
    if (host.dataset && host.dataset.pid === 'p14') { refreshActionLists(host); return S.actionLast(name) === S.dateKey(); }
    qa(host, '[data-chk^="act:"]').forEach(function (chk) {
      if ((chk.getAttribute('data-chk') || '').slice(4) !== name) return;
      var isDone = S.actionLast(name) === S.dateKey();
      chk.classList.toggle('done', isDone);
      var box = q(chk, '.box');
      if (box) box.classList.toggle('done', isDone);
      var ct = q(chk, '.ct');
      if (ct) ct.textContent = actionLabel(name);
      var dots = q(chk, '.dots7');
      if (dots) dots.innerHTML = actionDots(name);
    });
    return S.actionLast(name) === S.dateKey();
  }

  /* ---------- 记录采集 ---------- */
  function collectMood(el) {
    var sel = q(el, '.emo.sel');
    if (!sel) return null;
    var label = sel.dataset.label || (q(sel, '.e-lb') || {}).textContent || '';
    var emoji = sel.dataset.emoji || (q(sel, '.e-ic') || {}).textContent || '';
    var rng = q(el, 'input.rng');
    var ta = q(el, 'textarea');
    return {
      type: 'mood',
      label: label.trim(),
      emoji: emoji.trim(),
      intensity: rng ? Number(rng.value) : 3,
      chips: qa(el, '.cs-chip.sel').map(function (c) { return c.textContent.trim(); }),
      text: ta ? ta.value.trim() : ''
    };
  }
  function capture(el, id) {
    var saveBtns = [];
    if (id === 'p09') saveBtns = qa(el, '[data-go="p15"]');
    if (id === 'p13') saveBtns = qa(el, '.sheet [data-go="p15"]');
    saveBtns.forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        var entry = collectMood(el);
        if (!entry) {
          /* 没选情绪就点「记下了」：原来会照常跳到致谢页，却没落任何数据。
             用户以为记下了、其实什么都没存——必须拦住并说清原因。 */
          if (id === 'p13') {
            e.preventDefault();
            e.stopPropagation();
            toast(el, '先选一个最像的感受，再记');
          }
          return;
        }
        addOnce(entry);
      });
    });

    if (id === 'p14') {
      /* 去掉原型演示 toast，避免真实实现与演示双重触发 */
      var demoAdd = q(el, '[data-toast*="可添加自定义行动"]');
      if (demoAdd) demoAdd.removeAttribute('data-toast');
      var done = q(el, 'button[data-go="p15"]');
      if (done) done.addEventListener('click', function () {
        var names = qa(el, 'div[style*="height:72px"]').filter(function (row) {
          return q(row, '.chk.done');
        }).map(function (row) {
          var nm = qa(row, 'div[style*="font-size:14px"]').filter(function (d) {
            return !/最近|偶尔/.test(d.textContent || '');
          })[0];
          return nm ? (nm.textContent || '').trim() : '';
        }).filter(Boolean);
        /* 勾选时已按单个行动落库，这里只补齐没记过的，避免同一天重复计数 */
        names.forEach(function (n) { S.actionMark(n); });
      });
      renderCheckActions(el);
      var add = byText(el, '添加一个新行动');
      if (add) add.addEventListener('click', function () {
        askSheet(el, {
          title: '添加一个小行动',
          hint: '想养成哪一件小事？写短一点就好。不想写也可以关掉。',
          placeholder: '比如：睡前拉伸两分钟', max: 20, ok: '记下',
          onOk: function (name) {
            if (S.actionAdd(name)) {
              renderCheckActions(el);
              toast(el, '已记下：' + name);
            } else toast(el, '这件小事已经在列表里了');
          }
        });
      });
    }
  }

  /* ---------- 成就 ---------- */
  function achievements() {
    var st = S.stats();
    var out = [{ name: '起念', mood: 'happy', need: 1 }];
    if (st.dayCount >= 7) out.push({ name: '洄游', mood: 'calm', need: 7 });
    if (st.dayCount >= 21) out.push({ name: '微光', mood: 'low', need: 21 });
    return out;
  }

  /* ---------- p08「棱 · 今日洞察」：从最近一条真实记录说一句话，不预设昨天 ---------- */
  function enrichHomeInsight(el) {
    var card = q(el, '.ai-card');
    if (!card) return;
    var tx = q(card, '.tx');
    if (!tx) return;
    var rs = S.list().filter(function (r) { return r.type === 'mood'; });
    if (!rs.length) {
      tx.textContent = '我在呢。想记就记一笔，不想记也没关系。';
      return;
    }
    var last = rs[0];
    var m = S.classify(last.label, last.text);
    var line = { happy: '你上一次记下的是亮亮的，我跟着高兴。',
      low: '你上一次记得有点沉，我陪你待过那一刻。',
      sleep: '你上一次睡得不太好，我在呢。',
      calm: '你上一次安安静静的，也很好。' }[m.mood] || '你留下的那一刻，我记着。';
    var extra = (last.text || '').trim().replace(/\s+/g, ' ').slice(0, 26);
    tx.textContent = line + (extra ? '你写过：“' + extra + (last.text.length > 26 ? '…' : '') + '”' : '');
  }

  /* ---------- p08 / p11 首页与成长页 ---------- */
  function enrichHome(el) {
    enrichHomeInsight(el);
    /* 温柔提醒默认开；用户关掉后不再提示（不催促、不弹窗） */
    if (S.settings().reminder === 0) return;
    if (S.stats().todayCount > 0) return;
    var ai = q(el, '.ai-card');
    if (!ai) return;
    var n = node('<div class="pz-scribble" data-go="p09" style="cursor:pointer;text-align:right">今天还没记下自己，去记一笔 ✿</div>');
    ai.parentNode.insertBefore(n, ai.nextSibling);
  }
  /* ---------- p11 周报 / 月报：真切换，整块内容按当前模式重建 ---------- */
  var growthMode = 'week';
  function monthRecords() {
    var d = new Date(), y = d.getFullYear(), m = ('0' + (d.getMonth() + 1)).slice(-2);
    var prefix = y + '-' + m;
    return S.list().filter(function (r) { return (r.date || '').indexOf(prefix) === 0; });
  }
  function switchGrowth(el, mode) {
    growthMode = mode;
    try { sessionStorage.setItem('zg.reportMode', mode); } catch (e) {}
    /* 恢复内容区模板，再用新模式重新接管；事件走委托，重建不影响导航 */
    var sc = q(el, 'div[style*="height:648px"]');
    var tpl = (window.SCREENS && window.SCREENS.p11) ? window.SCREENS.p11.html : null;
    if (sc && tpl) {
      var tmp = document.createElement('div'); tmp.innerHTML = tpl;
      var tplSc = q(tmp, 'div[style*="height:648px"]');
      if (tplSc) { sc.innerHTML = tplSc.innerHTML; qa(sc, '[data-go]').forEach(function (n) { n.setAttribute('data-go', n.getAttribute('data-go')); }); }
    }
    /* seg 高亮 */
    var seg = q(el, '.seg[data-seg]');
    if (seg) [].slice.call(seg.children).forEach(function (s, i) {
      var on = (mode === 'month' ? i === 1 : i === 0);
      s.classList.toggle('on', on);
      s.style.color = on ? '' : 'rgba(255,255,255,.7)';
    });
    enrichGrowth(el);
  }
  function bindGrowthSeg(el) {
    var seg = q(el, '.seg[data-seg]');
    if (!seg || seg._bound) return;
    seg._bound = true;
    seg.addEventListener('click', function (e) {
      var t = e.target;
      if (t.tagName !== 'SPAN') return;
      var mode = (t.textContent || '').indexOf('月') > -1 ? 'month' : 'week';
      if (mode === growthMode) return;
      switchGrowth(el, mode);
    });
    /* 恢复上次模式 */
    try {
      var saved = sessionStorage.getItem('zg.reportMode');
      if (saved === 'month' && growthMode !== 'month') switchGrowth(el, 'month');
    } catch (e) {}
  }

  function enrichGrowth(el) {
    bindGrowthSeg(el);
    /* 月报模式：整卡内容按本月真实记录重建 */
    if (growthMode === 'month') { enrichGrowthMonth(el); return; }

    /* 「这周的你」整卡：日期/天气/文案全部真记录驱动，空状态不摆假故事 */
    enrichWeekStrip(el);

    /* 报告入口不再写死「已生成」：按真实记录天数说，空着就明说空着 */
    var rep = byText(el, '已生成 · 点击查看完整分析');
    if (rep) {
      var days = S.lastNDays(7);
      var marked = days.filter(function (d) { return d.mood || (d.weather && d.weather.kind !== 'cloud') || d.actions; }).length;
      var total = S.stats().total;
      rep.textContent = total
        ? '最近 7 天记下 ' + marked + ' 天 · 点开看看'
        : '空着也没关系 · 点开看看';
    }

    var light = byText(el, '已经亮了三个月');
    if (light) {
      var lit = S.stats().dayCount;
      light.textContent = lit ? '已经亮了 ' + lit + ' 天 · 每一笔都算数' : '还没有点亮的光 · 空着也没关系';
    }
    /* 覆盖 3 片区域同样是写死：按真实已点亮天数给出区域数（每 10 天一片，至少 0） */
    var cover = byText(el, '覆盖 3 片区域');
    if (cover) {
      var areas = Math.floor(S.stats().dayCount / 10);
      cover.textContent = cover.textContent.replace('覆盖 3 片区域', areas ? '覆盖 ' + areas + ' 片区域' : '还没有点亮的区域');
    }

    if (S.stats().todayCount === 0 && S.settings().reminder !== 0) {
      var hero = q(el, '.glz-hero');
      if (hero) {
        var n = node('<div class="pz-scribble" data-go="p09" style="cursor:pointer">今天还没记下自己 · 记一笔 →</div>');
        hero.parentNode.insertBefore(n, hero.nextSibling);
      }
    }

    var badge = byText(el, '你的第一条记录');
    if (badge && S.stats().firstDate) {
      var d = new Date(S.stats().firstDate + 'T12:00:00');
      badge.textContent = '你的第一条记录：' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
    }

    /* 「你发现过的韧性」横滑卡：与 p18 同源，真记录驱动，空状态不摆假故事 */
    enrichGrowthResilience(el);

    /* 「我做到的事」：最近七天真实完成的行动，没有就空着 */
    var weekRecs = [];
    S.lastNDays(7).forEach(function (d) { weekRecs = weekRecs.concat(d.items); });
    renderDoneActions(el, weekRecs, '这周');
  }

  /* ---------- p11「我做到的事」：只由本机真实行动记录生成 ----------
     模板里原来写死了「散步 · 你常常在累的时候选它」「最近一次 · 昨天」和一排亮灯，
     那不是用户的数据。这里整块重建：只列真的记过的行动，
     副标题与七个点都从 records 算，空着就明说空着。 */
  var ACT_ICON = [
    [/散步|走路|走走|出门|晒太阳/, '🚶'],
    [/歌|音乐|听/, '🎵'],
    [/朋友|消息|联系|聊天|家人/, '💬'],
    [/手机|放下/, '📵'],
    [/呼吸|冥想|静坐/, '🌬'],
    [/拉伸|运动|瑜伽|跑|跳/, '🤸'],
    [/水|喝/, '💧'],
    [/睡|晚安/, '🌙'],
    [/书|读/, '📖'],
    [/写|日记/, '✍️'],
    [/整理|收拾|打扫/, '🧺'],
    [/吃|饭|做饭/, '🍚']
  ];
  function actIcon(name) {
    for (var i = 0; i < ACT_ICON.length; i++) if (ACT_ICON[i][0].test(name)) return ACT_ICON[i][1];
    return '✨';
  }
  function actCount(records, name) {
    var n = 0;
    (records || []).forEach(function (r) {
      if (r.type === 'action' && (r.names || []).indexOf(name) > -1) n++;
    });
    return n;
  }
  function renderDoneActions(el, records, unit) {
    var title = byText(el, '我做到的事');
    if (!title) return;
    var card = title.closest('.card');
    if (!card) return;
    /* 整块重来时先清掉上一次的列表容器（含模板里那两行写死的假数据） */
    var old = q(card, '.zg-act-list');
    if (old) old.remove();
    qa(card, '.chk').forEach(function (r) { r.remove(); });
    var list = S.actionList().map(function (n) {
      return { name: n, last: S.actionLast(n), n: actCount(records, n), total: actCount(S.list(), n) };
    }).filter(function (x) { return x.total > 0; });
    list.sort(function (a, b) {
      if (a.last !== b.last) return String(b.last || '').localeCompare(String(a.last || ''));
      return b.n - a.n;
    });
    if (!list.length) {
      card.appendChild(node('<div class="pz-scribble" data-go="p14" style="cursor:pointer;padding:4px 2px">' +
        '还没有记下的行动。挑一件小事，做到了就点一下 ✿</div>'));
      return;
    }
    /* 全部列出，不再只显示三条：卡片内最多露出约三行，多出来的上下滑着看，
       既不把整页撑长，也不用把用户自己做过的事藏起来。 */
    var box = node('<div class="zg-act-list"></div>');
    list.forEach(function (x) {
      var sub = actionLabel(x.name) + (x.n > 1 ? ' · ' + unit + ' ' + x.n + ' 次' : '');
      box.appendChild(node('<div class="chk" style="cursor:pointer" data-go="p14">' +
        '<span style="font-size:22px;width:32px">' + actIcon(x.name) + '</span>' +
        '<span class="nm" style="font-size:14px">' + escapeHTML(x.name) +
        '<div style="font-size:12px;color:var(--txt2);margin-top:2px">' + sub + '</div></span>' +
        '<span class="dots7">' + actionDots(x.name) + '</span></div>'));
    });
    if (list.length > 3) box.className += ' scroll';
    card.appendChild(box);
    if (list.length > 3) {
      card.appendChild(node('<div class="zg-act-more">↑↓ 上下滑看全部 · 共 ' +
        list.length + ' 件</div>'));
    }
  }

  /* ---------- p11 月报模式：整页按本月真实记录重建 ---------- */
  function enrichGrowthMonth(el) {
    var rs = monthRecords();
    var moods = rs.filter(function (r) { return r.type === 'mood'; });
    var d = new Date(), y = d.getFullYear(), m = d.getMonth() + 1;
    var mLabel = m + '月';

    /* 天气卡 → 本月天气 */
    var title = byText(el, '这周的你');
    if (title) title.textContent = '这个月';
    var range = byText(el, '12.09 - 12.15');
    if (range) range.textContent = mLabel + ' 1日 - ' + mLabel + ' ' + d.getDate() + '日';
    var strip = q(el, '.wstrip');
    if (strip) {
      /* 本月按周分 4~5 段，每段取该周主导天气；无记录的周留中性 */
      var weeks = [[1,7],[8,14],[15,21],[22,28],[29,31]];
      strip.innerHTML = weeks.map(function (w, i) {
        var wr = rs.filter(function (r) {
          var day = Number((r.date || '').slice(-2));
          return day >= w[0] && day <= w[1] && r.type === 'mood';
        });
        var c = wr.length ? S.classify(wr[0].label, wr[0].text) : null;
        return '<div class="wday ' + (c ? 'w-' + c.kind : '') + '"><span class="we">' +
          (c ? c.icon : '·') + '</span><span class="wl">' + (i + 1) + '周</span></div>';
      }).join('');
    }
    var sum = byText(el, '这周下了两天小雨') || byText(el, '这一周还没有记下什么');
    if (sum) sum.textContent = moods.length
      ? '这个月记下了 ' + moods.length + ' 个时刻，' + d.getDate() + ' 天里空着的也没关系。'
      : '这个月还没有记下什么，空着也没关系。';

    /* 报告入口 → 本月 */
    var repTitle = byText(el, '本周洞察报告');
    if (repTitle) repTitle.textContent = '📊 本月洞察报告';
    var rep = byText(el, '已生成 · 点击查看完整分析') || byText(el, '最近 7 天记下') || byText(el, '空着也没关系 · 点开看看');
    if (rep) rep.textContent = moods.length ? '本月记下 ' + moods.length + ' 次 · 点开看看' : '空着也没关系 · 点开看看';

    /* 韧性卡 → 本月带文字的记录 */
    var rt = byText(el, '你发现过的韧性');
    if (rt) {
      var card = rt.closest('.card');
      var sx = card && q(card, '.scroll-x');
      if (sx) {
        var notes = moods.filter(function (r) { return (r.text || '').length > 4; });
        sx.innerHTML = notes.length
          ? notes.slice(0, 6).map(function (r) {
              var day = Number((r.date || '').slice(-2));
              return '<div style="min-width:220px;margin-right:10px;padding:12px 14px;background:#FFFDF8;border:1px solid #EADCC8;border-radius:12px">' +
                '<div style="font-size:12px;color:var(--txt2)">' + mLabel + day + '日</div>' +
                '<div style="font-size:13px;line-height:1.6;margin-top:4px">' + escapeHTML(r.text) + '</div></div>';
            }).join('')
          : '<div class="pz-scribble">这个月还没有写下文字，空着也没关系 ✿</div>';
      }
    }

    /* 你的光：本月点亮天数 */
    var light = byText(el, '已经亮了三个月') || byText(el, '还没有点亮的光') || byText(el, '已经亮了 ');
    if (light) {
      var days = {}; rs.forEach(function (r) { days[r.date] = 1; });
      light.textContent = Object.keys(days).length
        ? '本月亮了 ' + Object.keys(days).length + ' 天 · 每一笔都算数'
        : '本月还没有点亮的光 · 空着也没关系';
    }
    var cover = byText(el, '覆盖 3 片区域') || byText(el, '还没有点亮的区域') || byText(el, '覆盖 ');
    if (cover) cover.textContent = cover.textContent.replace(/覆盖 \d+ 片区域|还没有点亮的区域|覆盖 /, '这个月 · 慢慢来');

    /* 我做到的事：本月真实行动统计（与周报同一套渲染，副标题写「这个月 N 次」） */
    renderDoneActions(el, rs, '这个月');
  }

  /* ---------- p11「这周的你」整卡：日期 / 天气 / 文案全由真实记录生成 ---------- */
  function enrichWeekStrip(el) {
    var strip = q(el, '.wstrip');
    if (!strip) return;
    var days = S.lastNDays(7);

    /* 日期区间：用最近七天的真实首尾，替换写死的 12.09 - 12.15 */
    var range = byText(el, '12.09');
    if (range) {
      function mmdd(key) { return key.slice(5).replace('-', '.'); }
      range.textContent = mmdd(days[0].date) + ' - ' + mmdd(days[days.length - 1].date);
    }

    /* 七格天气：有记录→真实天气；没记录→中性云、不摆假晴天假雨 */
    qa(strip, '.wday').forEach(function (d, i) {
      var w = days[i] && days[i].weather;
      d.className = 'wday' + (w ? ' w-' + w.kind : '');
      var we = q(d, '.we');
      if (we) we.textContent = w ? w.icon : '·';
    });

    /* 总结文案：只在有真实记录时生成，否则温柔空着 */
    var sum = byText(el, '这周下了两天小雨');
    if (!sum) return;
    var withMood = days.filter(function (d) { return d.mood; });
    if (!withMood.length) {
      sum.textContent = '这一周还没有记下什么，空着也没关系。等你写下一点什么，棱会把它们收进这里 ✿';
      return;
    }
    var sun = withMood.filter(function (d) { return d.weather.kind === 'sun'; }).length;
    var rain = withMood.filter(function (d) { return d.weather.kind === 'rain'; }).length;
    var blank = days.length - withMood.length;
    sum.textContent = '这周记下了 ' + withMood.length + ' 个时刻，' + sun + ' 个晴天、' +
      rain + ' 个雨天。' + (blank ? '还有 ' + blank + ' 天没记，空着也没关系。' : '每一天，你都来看过自己。');
  }

  /* ---------- p11 成长页「你发现过的韧性」：与 p08 / p18 同一口径 ---------- */
  function enrichGrowthResilience(el) {
    var title = byText(el, '你发现过的韧性');
    if (!title) return;
    var card = title.closest('.card');
    var strip = card && q(card, '.scroll-x');
    if (!strip) return;
    var ms = resilienceMoments(6);
    strip.innerHTML = '';
    if (!ms.length) {
      strip.appendChild(node('<div class="pz-scribble" style="padding:10px 2px">' + RES_EMPTY +
        '<br><span data-go="p18" style="color:var(--primary-deep);cursor:pointer">先看看这些天的每日要点 →</span></div>'));
      return;
    }
    ms.forEach(function (m) {
      strip.appendChild(node(
        '<div style="width:164px;min-height:112px;border-radius:12px;background:var(--orange-bg);border:1px solid var(--primary);padding:12px;flex-shrink:0">' +
          '<div style="font-size:12px;color:var(--txt2)">' + resDay(m.date) + '</div>' +
          '<div style="font-size:14px;font-weight:600;margin-top:4px">' + escapeHTML(m.label || '不太好过') + '</div>' +
          '<div style="font-size:12px;color:var(--txt2);line-height:1.5;margin-top:4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">还是' + escapeHTML(digestEvidence(m)) + '</div>' +
        '</div>'));
    });
  }

  /* ---------- p17 周报 / 月报：都由真记录生成 ---------- */
  function enrichReport(el) {
    var isMonth = false;
    try { isMonth = sessionStorage.getItem('zg.reportMode') === 'month'; } catch (e) {}
    var mode = isMonth ? 'month' : 'week';
    growthMode = mode; /* 返回 p11 时保持同一视图 */

    var days = weekDays();
    var sc = q(el, 'div[style*="height:640px"]');
    var now = new Date(), y = now.getFullYear(), m = ('0' + (now.getMonth() + 1)).slice(-2);
    var prefix = y + '-' + m;
    var rs = isMonth
      ? S.list().filter(function (r) { return (r.date || '').indexOf(prefix) === 0; })
      : S.list().filter(function (r) { return r.date >= days[0].date; });
    /* st 按当前口径统计，而非全量 */
    var st = (function () {
      var moods = {}, actions = {}, notes = [], dset = {};
      rs.forEach(function (r) {
        dset[r.date] = 1;
        if (r.type === 'mood' && r.label) moods[r.label] = (moods[r.label] || 0) + 1;
        if (r.type === 'action') (r.names || []).forEach(function (n) { actions[n] = (actions[n] || 0) + 1; });
        if (r.text) notes.push(r.text);
      });
      return {
        moodTop: Object.keys(moods).sort(function (a, b) { return moods[b] - moods[a]; }),
        actionTop: Object.keys(actions).sort(function (a, b) { return actions[b] - actions[a]; }),
        moods: moods, notes: notes, dayCount: Object.keys(dset).length
      };
    })();

    /* 标题与表述切换周/月 */
    var nt = q(el, '.ntitle');
    if (nt) nt.textContent = isMonth ? '本月洞察报告' : '本周洞察报告';
    var weekWord = isMonth ? '这个月' : '这周';

    /* 先清掉原型写死的全部假内容（标签云/假引文/假规律/假做到/假寄语），
       再按真记录重建。无记录时整屏只留温柔空状态，绝不露假故事。 */
    function clearFake() {
      var law = byText(el, '发现一个规律');
      if (law) { var lc = law.closest('div[style*="green-bg"]') || law.parentElement; if (lc && lc !== el) lc.remove(); }
      var quoteNote = byText(el, '这句话反复出现');
      if (quoteNote) quoteNote.remove();
      var sum = byText(el, '疲惫不是你的全部');
      if (sum) sum.textContent = '';
      var share = q(el, 'button[data-toast*="分享这份洞察"]');
      if (!share) share = q(el, '.btn-p');
    }
    clearFake();

    if (!rs.length) {
      if (sc) {
        sc.innerHTML = '';
        /* 空态不等同于「空白」：说清这里会长出什么，并给一条能立刻走的路 */
        var week = '';
        for (var i = 0; i < 7; i++) week += '<span></span>';
        var empty = node(
          '<div class="rep-empty">' +
            '<i class="pz-tape"></i>' +
            '<div class="rep-empty-t">' + weekWord + '还空着</div>' +
            '<div class="rep-empty-b">记下第一笔之后，这里会长出：<br>' +
              '<i>·</i> 你每天的心情天气<br>' +
              '<i>·</i> 出现最多的感受<br>' +
              '<i>·</i> 你写得最多的一句话</div>' +
            '<div class="rep-empty-week">' + week + '</div>' +
            '<span class="rep-empty-go" data-go="p09">去记第一笔 →</span>' +
            '<div class="rep-empty-b" style="margin-top:12px;font-size:11.5px;color:#B29A82">' +
              '报告只呈现你真实记下的东西，不会替你编一个故事。' +
            '</div>' +
          '</div>');
        sc.appendChild(empty);
      }
      /* 空报告不提供分享：没什么可分享的，别摆一个点了没意义的按钮 */
      var shareBar = qa(el, 'button').filter(function (b) { return /分享这份洞察/.test(b.textContent || ''); })[0];
      if (shareBar) { var bar = shareBar.closest('div[style*="position:absolute"]') || shareBar.parentElement; if (bar) bar.style.display = 'none'; }
      var shareIcon = qa(el, 'svg').filter(function (s) { return (s.getAttribute('style') || '').indexOf('cursor:pointer') > -1; })[0];
      if (shareIcon) shareIcon.style.display = 'none';
      return;
    }

    var range = byText(el, '12月9日 - 12月15日');
    if (range) range.textContent = isMonth
      ? (m + ' / 01 — ' + m + ' / ' + ('0' + now.getDate()).slice(-2))
      : (days[0].date.slice(5).replace('-', ' / ') + ' — ' + days[6].date.slice(5).replace('-', ' / '));

    var row = q(el, 'div[style*="gap:6px;margin-top:16px"]');
    if (row) {
      var cellsData = [];
      if (isMonth) {
        [[1,7],[8,14],[15,21],[22,28],[29,31]].forEach(function (w, i) {
          var wr = rs.filter(function (r) {
            var day = Number((r.date || '').slice(-2));
            return r.type === 'mood' && day >= w[0] && day <= w[1];
          });
          var c = wr.length ? S.classify(wr[0].label, wr[0].text) : null;
          cellsData.push({ icon: c ? c.icon : '·', label: (i + 1) + '周' });
        });
      } else {
        days.forEach(function (d) { cellsData.push({ icon: d.weather ? d.weather.icon : '·', label: d.weekday }); });
      }
      [].slice.call(row.children).forEach(function (c, i) {
        var cells = qa(c, 'div');
        if (cells[0]) cells[0].textContent = cellsData[i] ? cellsData[i].icon : '·';
        if (cells[1]) cells[1].textContent = cellsData[i] ? cellsData[i].label : '';
      });
    }

    var kw = byText(el, '这周出现最多的感受');
    var card = kw && kw.closest('.card');
    if (card) {
      var spans = qa(card, 'span[style*="position:absolute"]');
      var moods = Object.keys(st.moods).sort(function (a, b) { return st.moods[b] - st.moods[a]; });
      spans.forEach(function (s, i) { s.textContent = moods[i] || '—'; });
    }

    var qt = q(el, '.qt');
    var note = rs.filter(function (r) { return r.text; })[0];
    if (qt) qt.textContent = note ? '“' + note.text + '”' : weekWord + '还没有写下文字，空着也没关系。';

    var done = byText(el, '你这周做到的');
    var dcard = done && done.closest('.card');
    if (dcard) {
      var box = qa(dcard, 'div').filter(function (d) { return (d.getAttribute('style') || '').indexOf('line-height:2') > -1; })[0];
      if (box) box.innerHTML = st.actionTop.length
        ? st.actionTop.slice(0, 4).map(function (n) { return '<span style="color:var(--green)">✓</span> ' + n; }).join('<br>')
        : '<span style="color:var(--txt3)">' + weekWord + '还没记下行动，也没关系。</span>';
    }

    var say = byText(el, '棱 对你说');
    if (say && say.nextElementSibling) {
      var top = st.moodTop[0] || '此刻';
      say.nextElementSibling.textContent = '“' + top + '也是你的一部分。' + weekWord + '你把 ' + rs.length +
        ' 个时刻留了下来，接着慢慢来。”';
    }
  }

  /* ---------- p19 情绪走势 ---------- */
  function enrichTrend(el) {
    var days = S.lastNDays(7);
    var st = S.stats();

    /* 原型写死的三条假记录无论有无数据都先移除，别让空用户看到假日记 */
    qa(el, 'div[style*="height:64px"]').forEach(function (row) {
      if (/午后读了会书|去公园晒了太阳|ddl 前有点绷/.test(row.textContent || '')) row.remove();
    });
    var summaryEl = byText(el, '周二最轻，周四最重');

    if (!st.total) {
      if (summaryEl) summaryEl.textContent = '还没有可以看的走势。等你记下一点什么，这里会慢慢长出你自己的天气 ✿';
      var range0 = byText(el, '12月9日 - 12月15日');
      if (range0) range0.textContent = days[0].date.slice(5).replace('-', '月') + '日 - ' + days[6].date.slice(5).replace('-', '月') + '日';
      /* 图表柱子也别留写死的天气图标和高低，全部重置成中性空位 */
      var chart0 = q(el, 'div[style*="height:150px"]');
      if (chart0) [].slice.call(chart0.children).forEach(function (c, i) {
        var bars = qa(c, 'span');
        if (bars[0]) bars[0].textContent = '·';
        if (bars[1]) { bars[1].style.height = '24px'; bars[1].style.background = '#EDE7DE'; }
        if (bars[2]) bars[2].textContent = days[i] ? days[i].weekday : '';
      });
      return;
    }
    var range = byText(el, '12月9日 - 12月15日');
    if (range) range.textContent = days[0].date.slice(5).replace('-', '月') + '日 - ' + days[6].date.slice(5).replace('-', '月') + '日';

    var chart = q(el, 'div[style*="height:150px"]');
    if (chart) [].slice.call(chart.children).forEach(function (c, i) {
      var d = days[i];
      var bars = qa(c, 'span');
      if (!d) return;
      if (bars[0]) bars[0].textContent = d.weather ? d.weather.icon : '·';
      if (bars[1]) {
        var v = d.mood ? d.mood.intensity : 0;
        bars[1].style.height = (34 + v * 13) + 'px';
        bars[1].style.background = d.weather && d.weather.kind === 'rain'
          ? 'linear-gradient(180deg,#DCE6F6,#CBD8EF)'
          : (d.weather && d.weather.kind === 'sun'
            ? 'linear-gradient(180deg,#FFE3BC,#FFD3A0)'
            : 'linear-gradient(180deg,#EFEAE3,#E3DCD3)');
      }
      if (bars[2]) bars[2].textContent = d.weekday;
    });

    var summary = byText(el, '周二最轻，周四最重');
    if (summary) {
      var top = st.moodTop[0] || '各种天气';
      summary.textContent = '这周出现最多的是「' + top + '」。起起伏伏都没关系，它们都是你真实经过的日子。';
    }

    var anchor = byText(el, '按天翻');
    if (anchor) {
      /* 先移除原型写死的三条假记录（15/14/13日），只留真实记录 */
      qa(el, 'div[style*="height:64px"]').forEach(function (row) {
        var t = row.textContent || '';
        if (/午后读了会书|去公园晒了太阳|ddl 前有点绷/.test(t)) row.remove();
      });
      var cursor = anchor;
      days.slice().reverse().slice(0, 5).forEach(function (d) {
        if (!d.mood && !d.items.length) return;
        var text = (d.mood && (d.mood.text || d.mood.label)) ||
          (d.items[0] && (d.items[0].text || (d.items[0].names || []).join('、'))) || '记下了一个时刻';
        /* 有光棱崽就用图，没有才退回天气符号 */
        var emoH = (d.mood && ZG_EMO.of(d.mood))
          ? ZG_EMO.htmlOf(d.mood, 26)
          : '<span style="font-size:14px">' + (d.weather ? d.weather.icon : '✦') + '</span>';
        var emoTxt = d.mood ? d.mood.label : '一个时刻';
        /* 右侧只在「写了字」时显示，避免和左侧情绪名重复 */
        var right = (text === emoTxt || text === '记下了一个时刻') ? '' : text;
        var n = node('<div class="pz-block" style="margin:0 20px 8px;background:#FFFDF8;border:1px solid #EADCC8;border-radius:12px;height:64px;display:flex;align-items:center;padding:0 16px;gap:12px">' +
          '<span style="font-size:14px;font-weight:600;width:62px;flex-shrink:0">' + d.day + '日 ' + d.weekday + '</span>' +
          '<span style="display:inline-flex;align-items:center;gap:5px;font-size:14px;flex-shrink:0">' + emoH + ' ' + emoTxt + '</span>' +
          '<span style="margin-left:auto;font-size:12px;color:var(--txt2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + escapeHTML(right) + '</span></div>');
        cursor.parentNode.insertBefore(n, cursor.nextSibling);
        cursor = n;
      });
    }
  }

  /* ---------- p20 成长足迹 ---------- */
  function enrichFootprints(el) {
    var st = S.stats();
    var sc = q(el, 'div[style*="height:610px"]');
    if (!sc) return;
    var rail = q(sc, 'div[style*="position:absolute"]');
    var cursor = rail || sc.firstChild;

    /* 先删掉原型写死的全部假锚点/假足迹（12月、11月、四条假日记、今天锚点），
       保留时间轴竖线，再用真记录重建；无记录时只留温柔空状态。 */
    [].slice.call(sc.children).forEach(function (d) {
      if (d === rail) return;
      if ((d.getAttribute('style') || '').indexOf('position:relative') > -1) d.remove();
    });

    var badge = byText(el, '你的第一条记录');
    if (!st.total) {
      if (badge) badge.textContent = '还没有第一条记录 · 空着也没关系';
      var empty = node('<div class="pz-scribble" style="margin:24px 12px">还没有可以回看的脚步。等你写下一点什么，棱会把它们一颗颗收在这里 ✿</div>');
      sc.appendChild(empty);
      return;
    }

    if (badge && st.firstDate) {
      var fd = new Date(st.firstDate + 'T12:00:00');
      badge.textContent = '你的第一条记录：' + (fd.getMonth() + 1) + '月' + fd.getDate() + '日';
    }

    S.list().slice(0, 12).forEach(function (r) {
      var emoH = (r.type === 'mood' && ZG_EMO.of(r))
        ? ZG_EMO.htmlOf(r, 22)
        : '<span style="font-size:12px;color:var(--txt3)">' + (r.type === 'action' ? '✿' : '✦') + '</span>';
      var text = r.text || (r.type === 'action' ? (r.names || []).join('、') : r.label || '记下了一个时刻');
      var tag = (r.chips || []).length ? '<div style="margin-top:8px"><span style="display:inline-flex;height:22px;align-items:center;padding:0 10px;border-radius:999px;background:var(--green-bg);color:#3a8a60;font-size:12px">' + escapeHTML(r.chips[0]) + '</span></div>' : '';
      var n = node('<div class="pz-block" style="position:relative;margin-bottom:12px">' +
        '<span style="position:absolute;left:-26px;top:10px;width:12px;height:12px;border-radius:50%;background:#D9904E;box-shadow:0 0 10px 2px rgba(217,144,78,.45)"></span>' +
        '<div style="background:#FFFDF8;border:1px solid #EADCC8;border-radius:12px;padding:12px 14px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--txt2)"><span>' + fmt(r.ts) + '</span><span>' + emoH + '</span></div>' +
        '<div style="font-size:13px;line-height:1.6;margin-top:4px">' + escapeHTML(text) + '</div>' + tag + '</div></div>');
      sc.insertBefore(n, cursor.nextSibling);
      cursor = n;
    });

    var ach = achievements();
    if (ach.length > 1) {
      if (badge) {
        var b = node('<div class="pz-scribble" style="margin:4px 20px 12px">✦ 光棱崽已解锁：' + ach.map(function (a) { return a.name; }).join(' · ') + '</div>');
        badge.parentNode.insertBefore(b, badge.nextSibling);
      }
    }
  }

  /* ---------- p27 折光地图：星空、日记卡、三片全部由真实记录驱动 ----------
     原则：只有真记录过的日子会亮；空着的日子留暗位，不补、不催、不摆假日记。 */
  var MAP_POS = [[58,118],[104,188],[162,150],[270,160],[86,262],[158,276],[242,86],[214,208],[130,240],[196,120],[300,180],[60,180]];
  var MAP_MARKS = [1, 7, 21]; // 起念 / 洄游 / 微光 的解锁天数

  /* 有记录的日子（按日期去重，越新的排前面），每天挑一条代表记录 */
  function recordedDays() {
    var seen = {}, out = [];
    S.list().forEach(function (r) {
      if (seen[r.date]) return;
      seen[r.date] = 1;
      out.push(r);
    });
    return out;
  }

  function enrichMap(el) {
    var st = S.stats();
    var days = recordedDays();          // 已点亮的日子，按时间从新到旧
    var lit = days.length;

    var intro = byText(el, '已经亮了三个月');
    if (intro) intro.textContent = lit
      ? '已经亮了 ' + lit + ' 天 · 空着的日子不用补'
      : '还没有点亮的光 · 空着的日子不用补';

    /* 1. 星图：模板写死的亮星和光环一律熄灭成暗位，再按真记录点亮 */
    var svg = q(el, '.gmap svg');
    if (svg) {
      /* 模板里 7 颗星靠父 <g fill> 上色，连父组一起熄灭，否则空记录时仍会亮 */
      qa(svg, 'g[fill="#FFD580"]').forEach(function (g) {
        g.setAttribute('fill', 'rgba(255,213,128,.14)');
      });
      qa(svg, 'circle').forEach(function (c) {
        if (c.getAttribute('fill') === '#FFD580') {
          c.setAttribute('fill', 'rgba(255,213,128,.14)');
          c.setAttribute('stroke', 'none');
        }
      });
      qa(svg, 'animate').forEach(function (a) { a.parentNode.removeChild(a); });

      if (lit) {
        var g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        days.slice(0, MAP_POS.length).reverse().forEach(function (r, i, arr) {
          var c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          c.setAttribute('cx', MAP_POS[i][0]);
          c.setAttribute('cy', MAP_POS[i][1]);
          c.setAttribute('r', i === arr.length - 1 ? '6' : '4');
          c.setAttribute('fill', '#FFD580');
          if (i === arr.length - 1) { c.setAttribute('stroke', '#fff'); c.setAttribute('stroke-width', '2'); }
          g.appendChild(c);
        });
        svg.appendChild(g);
      }
    }

    /* 2. 日记卡：显示真记录；没有记录就换成引导，并能点进记录页 */
    var dateEl = byText(el, '12月14日');
    var card = dateEl && dateEl.closest('div[style*="border-radius:14px"]');
    var active = -1;
    function renderDiary(r, prefix) {
      if (!card) return;
      if (!r) {
        card.setAttribute('data-go', 'p09');
        card.style.cursor = 'pointer';
        card.innerHTML = '<span style="width:34px;height:34px;border-radius:50%;background:rgba(255,213,128,.15);display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0">✦</span>' +
          '<div style="min-width:0"><div style="font-size:13px;color:#FFD580">还没有点亮的光</div>' +
          '<div style="font-size:12.5px;color:rgba(255,255,255,.6);margin-top:3px;line-height:1.5">想记就记一笔，空着也没关系 ✿</div></div>';
        return;
      }
      card.removeAttribute('data-go');
      card.style.cursor = '';
      var d = new Date(r.ts);
      var wd = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];
      var sign = r.emoji || (r.type === 'mood' ? '✦' : '✿');
      var signH = (r.type === 'mood' && ZG_EMO.of(r))
        ? ZG_EMO.htmlOf(r, 32)
        : '<span style="font-size:15px;color:rgba(255,213,128,.85)">' + escapeHTML(sign) + '</span>';
      var text = r.text || (r.type === 'action' ? (r.names || []).join('、') : r.label || '记下了一个时刻');
      var label = (prefix ? prefix + ' · ' : '') + (d.getMonth() + 1) + '月' + d.getDate() + '日 · 周' + wd;
      card.innerHTML = '<span style="width:42px;height:42px;border-radius:50%;background:rgba(255,213,128,.12);display:flex;align-items:center;justify-content:center;flex-shrink:0;overflow:hidden">' + signH + '</span>' +
        '<div style="min-width:0"><div style="font-size:13px;color:#FFD580">' + escapeHTML(label) + '</div>' +
        '<div style="font-size:12.5px;color:rgba(255,255,255,.6);margin-top:3px;line-height:1.5">' + escapeHTML(text) + '</div></div>';
    }
    renderDiary(days[0] || null);

    /* 3. 三片：按真实天数解锁；未解锁写明还差几天，已解锁可点看那天的记录 */
    var names = ['起念', '洄游', '微光'];
    var chips = qa(el, 'span').filter(function (s) { return /^第\d片/.test(s.textContent.trim()); });
    chips.forEach(function (c, i) {
      var need = MAP_MARKS[i], unlocked = lit >= need;
      c.style.background = unlocked ? 'rgba(255,213,128,.16)' : 'rgba(255,255,255,.04)';
      c.style.borderColor = unlocked ? 'rgba(255,213,128,.5)' : 'rgba(255,255,255,.08)';
      c.style.color = unlocked ? '#FFD580' : 'rgba(255,255,255,.3)';
      c.style.cursor = 'pointer';
      c.addEventListener('click', function () {
        if (!unlocked) { toast(el, '这片还暗着，再记 ' + (need - lit) + ' 天它会亮 ✿'); return; }
        if (active === i) { active = -1; renderDiary(days[0] || null); return; }
        active = i;
        renderDiary(days[need - 1], '第' + (i + 1) + '片 · ' + names[i]);
      });
    });

    /* 4. 底部留白放一张「怎么读这张图」的轻注：只解释，不催促、不设进度 */
    var foot = byText(el, '只有你记录过的日子会亮');
    if (foot && !q(el, '.map-guide')) {
      var guide = node('<div class="map-guide">' +
        '<div class="mg-row">' +
          '<span><i class="mg-d dim"></i>暗点 · 空着</span>' +
          '<span><i class="mg-d lit"></i>亮点 · 记过</span>' +
          '<span><i class="mg-d now"></i>白圈 · 最近</span>' +
        '</div>' +
        '<div class="mg-note">它不长，也没关系。记过的地方，才会亮。</div>' +
      '</div>');
      foot.parentNode.insertBefore(guide, foot.nextSibling);
    }
  }

  /* 数据导入：把之前导出的 JSON 读回来。
     场景很实在——换签名、换手机、误清数据，卸载一次本机 localStorage 就没了，
     有导出没导入等于备份是废纸。 */
  function pickBackup(el) {
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0';
    document.body.appendChild(input);
    function done() { if (input.parentNode) input.remove(); }

    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      if (!file) { done(); return; }
      var reader = new FileReader();
      reader.onload = function () {
        var text = String(reader.result || '');
        /* 先确认再落库：导入是覆盖式的，不能点一下就悄悄改掉现在的记录 */
        confirmSheet(el, {
          title: '用这份备份替换本机数据？',
          hint: '记录、设置和棱记住的事都会换成备份里的内容，现在这些会被覆盖，不能撤销。',
          ok: '导入'
        }, function () {
          var n;
          try { n = S.importJSON(text); }
          catch (e) {
            done();
            toast(el, e.message === 'bad-json' ? '这个文件不是有效的备份' : '这不是折光的备份文件');
            return;
          }
          done();
          toast(el, '已读入 ' + n + ' 项，正在刷新');
          setTimeout(function () { location.reload(); }, 700);
        });
      };
      reader.onerror = function () { done(); toast(el, '文件读取失败'); };
      reader.readAsText(file);
    });

    input.click();
  }

  /* 选项弹层：替代「点一下就跳走」，先把选择摆在眼前。
     listSheet(host, {title, hint, items:[{label, sub, onPick}]}) */
  function listSheet(host, opt) {
    var root = host.closest('.app-screen') || host;
    dimToast(root);
    var mask = node('<div class="sheet-mask"></div>');
    var rows = (opt.items || []).map(function (it, i) {
      return '<div class="row zg-pick-row' + (it.dim ? ' dim' : '') + '" data-pick="' + i + '" style="cursor:pointer">' +
        '<span class="rt">' + escapeHTML(it.label) + '</span>' +
        (it.sub ? '<span class="rv">' + escapeHTML(it.sub) + '</span>' : '') +
        '</div>';
    }).join('');
    var sheet = node('<div class="sheet ask-sheet zg-pick">' +
      '<div class="sheet-h"></div>' +
      '<div style="padding:0 20px 12px">' +
        '<div style="font-size:16px;font-weight:600;line-height:1.4">' + escapeHTML(opt.title || '') + '</div>' +
        (opt.hint ? '<div style="font-size:12px;color:var(--txt2);line-height:1.6;margin-top:4px">' + escapeHTML(opt.hint) + '</div>' : '') +
      '</div>' +
      '<div style="margin:0 16px;border-radius:14px;border:1px solid var(--border);overflow:hidden">' + rows + '</div>' +
      '<div style="padding:12px 16px 0">' +
        '<button class="ask-cancel" style="width:100%;background:none;border:1px solid var(--border);border-radius:999px;color:var(--txt2);font-size:14px;height:42px">取消</button>' +
      '</div></div>');
    root.appendChild(mask); root.appendChild(sheet);
    function close() { mask.remove(); sheet.remove(); }
    mask.addEventListener('click', close);
    q(sheet, '.ask-cancel').addEventListener('click', close);
    qa(sheet, '[data-pick]').forEach(function (row) {
      row.addEventListener('click', function () {
        var it = (opt.items || [])[+row.getAttribute('data-pick')];
        close();
        if (it && it.onPick) it.onPick();
      });
    });
    return close;
  }

  /* 唤起外部 App：先让原生去开，返回 no（没装）就退回网页版。
     网页预览里没有原生桥，直接改 location 试一把即可。 */
  function openExternal(uri, pkg, fallback) {
    var native = window.ZG_NATIVE && window.ZG_NATIVE.openApp ? window.ZG_NATIVE.openApp(uri, pkg) : 'unavailable';
    if (native === 'ok') return 'app';
    if (native === 'unavailable') {
      try { location.href = uri; return 'web'; } catch (e) { return 'no'; }
    }
    if (fallback) {
      try { window.ZG_NATIVE.openApp(fallback, ''); return 'fallback'; } catch (e) {}
      try { location.href = fallback; } catch (e) {}
    }
    return 'no';
  }

  /* ---------- 坐标转换 ----------
     安卓定位给的是 WGS84，高德/腾讯用 GCJ-02，百度用 BD-09。
     不做转换直接塞坐标会偏几百米，所以这里放一份标准换算。 */
  var X_PI = Math.PI * 3000 / 180;
  var GCJ_A = 6378245.0;
  var GCJ_EE = 0.00669342162296594323;
  function outOfChina(lat, lng) {
    return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
  }
  function gcjDLat(x, y) {
    var r = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    r += (20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2 / 3;
    r += (20 * Math.sin(y * Math.PI) + 40 * Math.sin(y / 3 * Math.PI)) * 2 / 3;
    r += (160 * Math.sin(y / 12 * Math.PI) + 320 * Math.sin(y * Math.PI / 30)) * 2 / 3;
    return r;
  }
  function gcjDLng(x, y) {
    var r = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    r += (20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2 / 3;
    r += (20 * Math.sin(x * Math.PI) + 40 * Math.sin(x / 3 * Math.PI)) * 2 / 3;
    r += (150 * Math.sin(x / 12 * Math.PI) + 300 * Math.sin(x / 30 * Math.PI)) * 2 / 3;
    return r;
  }
  function wgs2gcj(lat, lng) {
    if (outOfChina(lat, lng)) return { lat: lat, lng: lng };
    var dLat = gcjDLat(lng - 105, lat - 35);
    var dLng = gcjDLng(lng - 105, lat - 35);
    var rad = lat / 180 * Math.PI;
    var magic = Math.sin(rad);
    magic = 1 - GCJ_EE * magic * magic;
    var sqrtMagic = Math.sqrt(magic);
    dLat = (dLat * 180) / ((GCJ_A * (1 - GCJ_EE)) / (magic * sqrtMagic) * Math.PI);
    dLng = (dLng * 180) / (GCJ_A / sqrtMagic * Math.cos(rad) * Math.PI);
    return { lat: lat + dLat, lng: lng + dLng };
  }
  function gcj2bd(lat, lng) {
    var z = Math.sqrt(lng * lng + lat * lat) + 0.00002 * Math.sin(lat * X_PI);
    var theta = Math.atan2(lat, lng) + 0.000003 * Math.cos(lng * X_PI);
    return { lat: z * Math.sin(theta) + 0.006, lng: z * Math.cos(theta) + 0.0065 };
  }

  /* 就近门诊：先问要不要用定位，再问用哪个地图，最后带着坐标唤起本机 App。
     只给关键词不给坐标时，地图 App 会用自己上次停留的城市——人在成都搜出北京就是这么来的。 */
  function searchNearbyClinic(el) {
    var kw = encodeURIComponent('心理科');

    function mapSheet(coord) {
      var g = coord ? wgs2gcj(coord.lat, coord.lng) : null;
      var b = g ? gcj2bd(g.lat, g.lng) : null;
      var gl = g ? '&lat=' + g.lat.toFixed(6) + '&lon=' + g.lng.toFixed(6) : '';
      var gw = g ? '&center=' + g.lng.toFixed(6) + ',' + g.lat.toFixed(6) : '';
      var bl = b ? '&location=' + b.lat.toFixed(6) + ',' + b.lng.toFixed(6) + '&radius=5000' : '';
      var ql = g ? '&center=' + g.lat.toFixed(6) + ',' + g.lng.toFixed(6) + '&radius=5000' : '';

      /* 先问一遍装了哪几家：装了的排前面并标「已安装」，没装的置灰但仍可点（点了走网页版）。
         不能只靠 openUri 的返回值——那是点完才知道，用户会以为按钮是坏的。 */
      var maps = [
        {
          label: '高德地图', name: '高德', pkg: 'com.autonavi.minimap',
          uri: 'androidamap://poi?sourceApplication=zheguang&keywords=' + kw + gl,
          web: 'https://uri.amap.com/search?keyword=' + kw + gw
        },
        {
          label: '百度地图', name: '百度地图', pkg: 'com.baidu.BaiduMap',
          uri: 'baidumap://map/poi?query=' + kw + bl + '&src=android.zheguang',
          web: 'https://map.baidu.com/search/' + kw
        },
        {
          label: '腾讯地图', name: '腾讯地图', pkg: 'com.tencent.map',
          uri: 'qqmap://map/search?keyword=' + kw + ql + '&referer=zheguang',
          web: 'https://map.qq.com/?what=' + kw
        }
      ];
      var bridge = window.ZG_NATIVE;
      var canTell = !!(bridge && bridge.hasApp);
      maps.forEach(function (m) {
        m.state = canTell ? bridge.hasApp(m.pkg) : 'unavailable';
        m.installed = m.state === 'yes';
      });
      if (canTell && maps.every(function (m) { return m.state === 'unavailable'; })) canTell = false;
      maps.sort(function (a, b) { return (b.installed ? 1 : 0) - (a.installed ? 1 : 0); });
      var installedCount = maps.filter(function (m) { return m.installed; }).length;

      var hint;
      if (canTell && installedCount === 0) {
        hint = '这台手机没装这三家地图，会用网页版搜索——浏览器里可能还要自己选一下城市。';
      } else if (canTell && installedCount < maps.length) {
        hint = coord
          ? '已带上你的位置：装了的直接打开 App，没装的那家会用网页版。'
          : '没装的那家会用网页版。想搜身边，退回去选「用当前位置」。';
      } else {
        hint = coord
          ? '已经拿到你的位置，会直接搜身边的「心理科 · 精神卫生中心」，进去就能导航。'
          : '这次没用定位，地图会按它自己记的城市搜。想搜身边，退回去选「用当前位置」。';
      }

      listSheet(el, {
        title: '用哪个地图找？',
        hint: hint,
        items: maps.map(function (m) {
          return {
            label: m.label,
            sub: m.installed
              ? (coord ? '已安装 · 按当前定位' : '已安装')
              : (m.state === 'no' ? '未安装 · 用网页版' : (coord ? '按当前定位' : '')),
            dim: m.state === 'no',
            onPick: function () {
              var r = openExternal(m.uri, m.pkg, m.web);
              if (r === 'fallback') toast(el, '没装' + m.name + '，已用网页版搜索');
              if (r === 'no') toast(el, '这台手机打不开' + m.name);
            }
          };
        })
      });
    }

    function withLocation(then) {
      var nat = window.ZG_NATIVE;
      if (!nat || !nat.requestLocation) { then(null); return; }
      toast(el, '正在取一次定位…');
      nat.requestLocation(function (coord, state) {
        if (coord) { then(coord); return; }

        /* 权限被系统永久关掉：再点也只会静默失败，必须给一个真能走的出口 */
        if (state === 'blocked') {
          confirmSheet(el, {
            title: '定位权限被系统关掉了',
            hint: '系统不会再弹出授权框了。要去设置里给折光打开「位置信息」，才能按你身边搜。',
            ok: '去设置'
          }, function () {
            if (!nat.openSettings || !nat.openSettings('app')) {
              toast(el, '请到「设置 → 应用 → 折光 → 权限」里打开位置信息');
            }
            then(null);
          });
          return;
        }

        /* 有权限但定位总开关关着：不是权限问题，去开系统定位 */
        if (state === 'disabled') {
          confirmSheet(el, {
            title: '手机的定位服务没开',
            hint: '折光已经有权限，但系统的定位开关是关着的。打开后再点一次「查询」就能搜到身边。',
            ok: '去打开'
          }, function () {
            if (!nat.openSettings || !nat.openSettings('location')) {
              toast(el, '请从下拉通知栏里打开「位置信息」');
            }
            then(null);
          });
          return;
        }

        if (state === 'denied') toast(el, '这次没用定位，地图会按它自己记的城市搜');
        else if (state === 'timeout') toast(el, '定位有点慢，先用关键词搜');
        else toast(el, '没拿到定位，地图会按它自己记的位置搜');
        then(null);
      });
    }

    var nat = window.ZG_NATIVE;
    var known = nat && nat.hasLocationPermission ? nat.hasLocationPermission() : 'unavailable';
    if (known === 'unavailable') { mapSheet(null); return; }   /* 网页预览里没有定位 */
    if (known === 'yes') { withLocation(mapSheet); return; }

    listSheet(el, {
      title: '搜你附近的门诊？',
      hint: '允许的话只在这一刻取一次位置，让地图直接定位到你身边。不上传、不写进记录。',
      items: [
        { label: '用当前位置', sub: '搜得准', onPick: function () { withLocation(mapSheet); } },
        { label: '不用定位', sub: '地图自己判断城市', onPick: function () { mapSheet(null); } }
      ]
    });
  }

  /* ---------- p24 设置：导出 / 隐私锁 / 提醒 / 清除 ---------- */
  function enrichSettings(el) {
    var st = S.settings();
    var dataRow = byText(el, '数据导出');
    var box = dataRow && dataRow.closest('div[style*="border-radius:14px"]');
    if (!box) return;

    function rowHtml(attrs, label, value, danger) {
      return '<div class="row" ' + attrs + '><span class="rt"' + (danger ? ' style="color:#B06A5A"' : '') + '>' + label +
        '</span>' + value + '<span class="ra">›</span></div>';
    }
    var memCount = window.ZG_MEMORY ? window.ZG_MEMORY.all().length : 0;
    box.insertAdjacentHTML('beforeend',
      rowHtml('data-lock', '隐私锁', '<span class="rv">' + (st.pin ? '已开启' : '关闭') + '</span>') +
      rowHtml('data-reminder', '每日温柔提醒', '<span class="sw' + (st.reminder ? ' on' : '') + '" data-sw></span>') +
      rowHtml('data-memory', '棱记住的事', '<span class="rv">' + memCount + ' 条</span>') +
      rowHtml('data-clear', '清除本机数据', '', true));

    qa(box, '[data-export]').forEach(function (r) { r.setAttribute('data-export', ''); });
    /* 本机存储用了多少——「只存本机」的产品应该让用户看得见这件事，
       而不是等写不进去了才说。过了 80% 直接把「该导出了」写在行上。 */
    if (S.usage) {
      var u = S.usage();
      var size = u.bytes >= 1048576 ? (u.bytes / 1048576).toFixed(1) + ' MB'
        : Math.max(1, Math.round(u.bytes / 1024)) + ' KB';
      var pct = Math.round(u.used * 100);
      var warn = pct >= 80;
      box.insertAdjacentHTML('afterbegin',
        '<div class="row" data-usage><span class="rt">本机存储</span>' +
        '<span class="rv"' + (warn ? ' style="color:#B06A5A"' : '') + '>' +
        size + ' · ' + pct + '%' + (warn ? ' 该导出了' : '') + '</span></div>');
    }
    if (dataRow) {
      /* byText 命中的可能是行内的文字节点，取到整行再动，否则新行会插进上一行右侧 */
      var expRow = dataRow.closest('.row') || dataRow;
      expRow.setAttribute('data-export', '');
      expRow.addEventListener('click', function () { S.download(); toast(el, '已导出 JSON 备份'); });
      /* 「数据导入」紧挨在导出下面：导出的文件要能读回来，否则备份没意义 */
      expRow.insertAdjacentHTML('afterend', rowHtml('data-import', '数据导入', ''));
      var impRow = q(box, '[data-import]');
      if (impRow) impRow.addEventListener('click', function () { pickBackup(el); });
    }
    var lock = q(box, '[data-lock]');
    if (lock) lock.addEventListener('click', function () {
      var cur = S.settings().pin;
      if (cur) {
        confirmSheet(el, { title: '关闭隐私锁？', hint: '关闭后进入 App 不再需要输入 PIN。', ok: '关闭' }, function () {
          S.saveSettings({ pin: '' });
          q(lock, '.rv').textContent = '关闭';
          toast(el, '隐私锁已关闭');
        });
      } else {
        askSheet(el, {
          title: '设置隐私锁', hint: '4 位数字，只在这台设备上生效。忘了就没法自己解开，慎设。',
          placeholder: '4 位数字', max: 4, ok: '开启',
          onOk: function (pin) {
            if (!/^\d{4}$/.test(pin)) { toast(el, '需要 4 位数字'); return false; }
            S.saveSettings({ pin: pin });
            q(lock, '.rv').textContent = '已开启';
            toast(el, '隐私锁已开启，下次进入需要输入');
          }
        });
      }
    });
    var rem = q(box, '[data-reminder]');
    if (rem) rem.addEventListener('click', function (e) {
      e.stopPropagation();
      var sw = q(rem, '.sw');
      var on = !sw.classList.contains('on');
      sw.classList.toggle('on', on);
      S.saveSettings({ reminder: on });
      toast(el, on ? '每天会轻轻提醒你记一笔' : '已关闭提醒');
    });
    /* 棱记住的事：查看 / 逐条删 / 清空。只存本机，不上传 */
    var memRow = q(box, '[data-memory]');
    if (memRow) memRow.addEventListener('click', function () {
      var M = window.ZG_MEMORY;
      if (!M) return;
      var rv0 = q(memRow, '.rv'); if (rv0) rv0.textContent = M.all().length + ' 条';
      var mask = document.createElement('div');
      mask.className = 'sheet-mask';
      var sheet = document.createElement('div');
      sheet.className = 'sheet';
      function paint() {
        var list = M.all();
        var body = list.length
          ? list.slice().reverse().map(function (n) {
              return '<div class="mem-item"><span class="mem-tag">' + (n.tag || '事') + '</span>' +
                '<span class="mem-text">' + escapeHTML(n.text) + '</span>' +
                '<span class="mem-del" data-id="' + n.id + '">移除</span></div>';
            }).join('')
          : '<div class="mem-empty">还没有记住什么。你跟棱说过的人和事，它会悄悄记在这里。</div>';
        sheet.innerHTML =
          '<div class="sheet-h"></div>' +
          '<div style="padding:0 20px 6px">' +
            '<div style="font-size:17px;font-weight:600">棱记住的事</div>' +
            '<div style="font-size:12px;color:var(--txt2);line-height:1.7;margin-top:6px">' +
              '只记你主动说过的人、事和偏好，全部存在这台设备上，不会上传。' +
            '</div>' +
          '</div>' +
          '<div class="mem-list">' + body + '</div>' +
          '<div style="padding:10px 20px 20px">' +
            (list.length ? '<button class="btn-p mem-clear" style="width:100%">全部忘掉</button>' : '') +
          '</div>';
        sheet.querySelectorAll('.mem-del').forEach(function (b) {
          b.addEventListener('click', function () {
            M.remove(b.dataset.id);
            paint();
            var rv = q(memRow, '.rv'); if (rv) rv.textContent = M.all().length + ' 条';
          });
        });
        var clrBtn = sheet.querySelector('.mem-clear');
        if (clrBtn) clrBtn.addEventListener('click', function () {
          confirmSheet(el, { title: '让棱全部忘掉？', hint: '这些事只存在这台设备上，删了就找不回来了。', ok: '全部忘掉' }, function () {
            M.clear();
            paint();
            var rv = q(memRow, '.rv'); if (rv) rv.textContent = '0 条';
          });
        });
      }
      paint();
      mask.addEventListener('click', function () { mask.remove(); sheet.remove(); });
      el.appendChild(mask);
      el.appendChild(sheet);
    });

    var clr = q(box, '[data-clear]');
    if (clr) clr.addEventListener('click', function () {
      confirmSheet(el, { title: '清除本机全部数据？', hint: '记录、设置、急救箱和棱记住的事都会清空，不能撤销。想留备份先去导出。', ok: '确认清除' }, function () {
        S.clear();
        location.reload();
      });
    });
  }

  /* ---------- p12 退出登录：清本地昵称与解锁态，回到登录页 ---------- */
  function enrichLogout(el) {
    var btn = q(el, '[data-toast="已退出登录（演示）"]');
    if (!btn) return;
    btn.removeAttribute('data-toast');
    btn.addEventListener('click', function () {
      confirmSheet(el, { title: '退出登录？', hint: '记录仍会留在本机，不会丢失。下次进来还是你的。', ok: '退出' }, function () {
        var st = S.settings(), p = st.profile || {};
        p.nickname = '';
        S.saveSettings({ profile: p });
        try { sessionStorage.removeItem('zg.unlocked'); } catch (e) {}
        toast(el, '已退出登录');
        if (window.zg) window.zg.go('p03');
      });
    });
  }

  /* ---------- p03 注册/登录：真实保存昵称，不再只是跳页 ---------- */
  function enrichAuth(el) {
    var reg = q(el, '#pane-reg button[data-go="p04"]');
    var login = q(el, '#pane-login button[data-go="p08"]');
    function saveNick(input) {
      if (!input) return;
      var name = (input.value || '').trim();
      if (!name) return;
      var st = S.settings(), p = st.profile || {};
      p.nickname = name;
      S.saveSettings({ profile: p });
    }
    if (reg) reg.addEventListener('click', function () {
      saveNick(q(el, '#pane-reg input.inp'));
    });
    if (login) login.addEventListener('click', function () {
      saveNick(q(el, '#pane-login input.inp'));
    });
  }

  /* ---------- p12「我的」页头：昵称/签名/头像首字同步真实设置 ---------- */
  function enrichProfileDisplay(el) {
    var profile = (S.settings().profile) || {};
    var avatar = q(el, 'div[style*="width:80px"][data-go="p24"]');
    var nick = avatar && avatar.nextElementSibling;
    var sign = nick && nick.nextElementSibling;
    var name = (profile.nickname || '').trim() || '你';
    if (avatar && avatar.firstChild) avatar.firstChild.textContent = name.slice(0, 1);
    if (nick) nick.textContent = name;
    if (sign) sign.textContent = (profile.sign || '').trim() || '在这里，慢慢来';
  }

  /* ============================================================
     设置真实生效：个人信息 / 表情数量 / 语音输入 / 提醒统一
     ============================================================ */
  function enrichProfile(el) {
    var st = S.settings();
    var profile = st.profile || {};
    /* 头像与三行个人信息：填入已保存值，点击可编辑 */
    var avatar = q(el, 'div[style*="width:88px"]');
    var name0 = (profile.nickname || '').trim() || '你';
    if (avatar && avatar.firstChild) avatar.firstChild.textContent = name0.slice(0, 1);
    var labels = ['昵称', '个人签名', '生日'];
    var fields = ['nickname', 'sign', 'birth'];
    var defaults = ['林小满', '成长中的自己', '2003-06-18'];
    /* 未设置时显示中性默认值，不再把原型假资料当成用户资料显示 */
    var emptyVals = ['你', '在这里，慢慢来', '未设置'];
    qa(el, '.row').forEach(function (row) {
      var lb = q(row, '.rt'), val = q(row, '.rv');
      if (!lb || !val) return;
      var i = labels.indexOf((lb.textContent || '').trim());
      if (i < 0) return;
      val.textContent = (profile[fields[i]] || '').trim() || emptyVals[i];
      row.style.cursor = 'pointer';
      row.addEventListener('click', function () {
        askSheet(el, {
          title: '修改' + labels[i],
          hint: i === 2 ? '格式如 2003-06-18，只用来写生日，不会上传。' : '只保存在这台设备上。',
          placeholder: defaults[i], value: profile[fields[i]] || '', ok: '保存',
          onOk: function (name) {
            profile[fields[i]] = name;
            var patch = {}; patch.profile = profile;
            S.saveSettings(patch);
            val.textContent = name;
            if (i === 0 && avatar) avatar.firstChild.textContent = name.slice(0, 1);
            toast(el, '已保存');
          }
        });
      });
    });

    /* 表情标签数量 segmented：存到设置，影响 p09 网格 */
    var emoSeg = null;
    qa(el, '.row').forEach(function (row) {
      var lb = q(row, '.rt');
      if (lb && /情绪标签数量/.test(lb.textContent || '')) emoSeg = q(row, '.seg');
    });
    if (emoSeg) {
      var opts = qa(emoSeg, 'span');
      var pick = [6, 12, 18].indexOf(st.emojiCount || 12);
      if (pick < 0) pick = 1;
      opts.forEach(function (o, i) { o.classList.toggle('on', i === pick); });
      opts.forEach(function (o, i) {
        o.addEventListener('click', function () {
          S.saveSettings({ emojiCount: [6, 12, 18][i] });
          toast(el, '已改为 ' + [6, 12, 18][i] + ' 个表情');
        });
      });
    }

    /* 「记录时语音输入」开关：存到设置，p10 语音入口据此显示/隐藏 */
    qa(el, '.row').forEach(function (row) {
      var lb = q(row, '.rt');
      if (!lb || !/语音输入/.test(lb.textContent || '')) return;
      var sw = q(row, '.sw');
      if (!sw) return;
      sw.classList.toggle('on', !!st.voiceInput);
      sw.addEventListener('click', function (e) {
        e.stopPropagation();
        var on = !sw.classList.contains('on');
        sw.classList.toggle('on', on);
        S.saveSettings({ voiceInput: on ? 1 : 0 });
        toast(el, on ? '记录页会显示语音入口' : '已关闭语音入口');
      });
    });

    /* 设置本就即时保存，「保存」按钮是个点了没用的假按钮。
       换成一句静态说明，不再伪装成可点击的按钮。 */
    var saveBtn = q(el, 'button[data-toast="已保存 ✓"]');
    if (saveBtn) {
      var note = node('<div class="pz-scribble" style="text-align:center;color:var(--txt3)">设置已自动保存，不用点 ✿</div>');
      saveBtn.parentNode.replaceChild(note, saveBtn);
    }
  }

  /* ---------- p25 通知提醒：所有开关存到统一状态，真实影响应用内提醒 ---------- */
  function enrichNotices(el) {
    var st = S.settings();
    qa(el, '.row').forEach(function (row) {
      var sw = q(row, '.sw');
      if (!sw) return;
      var lb = q(row, '.rt');
      var label = (lb && lb.textContent || '').trim();
      var key = null;
      if (/每日提醒/.test(label)) key = 'reminder';
      else if (/周报提醒/.test(label)) key = 'weeklyNotice';
      else if (/月报提醒/.test(label)) key = 'monthlyNotice';
      if (!key) return;
      /* 统一状态：与 p24 的「每日温柔提醒」共用 reminder 字段 */
      if (key === 'reminder') sw.classList.toggle('on', !!st.reminder);
      sw.addEventListener('click', function (e) {
        e.stopPropagation();
        var on = !sw.classList.contains('on');
        sw.classList.toggle('on', on);
        var patch = {}; patch[key] = on ? 1 : 0;
        S.saveSettings(patch);
        toast(el, on ? '已开启' : '已关闭');
      });
    });
  }

  /* ---------- p15 安全出口「今天不用」：真实记录 7 天不再打扰 ---------- */
  function enrichSafeExit(el) {
    var span = null;
    qa(el, 'span[data-toast*="7 天内不再打扰"]').forEach(function (s) { span = s; });
    if (!span) return;
    span.removeAttribute('data-toast');
    /* 静默期内整张卡片不出现 */
    if ((S.settings().exitMutedUntil || 0) > Date.now()) {
      var box = span.closest('div[style*="border-radius:14px"]');
      if (box) box.style.display = 'none';
      return;
    }
    /* 7 天内不再打扰已在 careSuggest 之外，这里单独记录一个时间戳 */
    span.addEventListener('click', function () {
      S.saveSettings({ exitMutedUntil: Date.now() + 7 * 86400000 });
      var box = span.closest('div[style*="border-radius:14px"]');
      if (box) box.style.display = 'none';
      toast(el, '好的，7 天内不再打扰你');
    });
  }

  /* ---------- 收藏：真实持久化（p08 / p10 / p18） ---------- */
  function favKey(id, idx) { return 'fav.' + id + '.' + idx; }
  function enrichFavorites(el, id) {
    var targets = qa(el, '[data-toast*="收藏"]').concat(qa(el, '.cp-fav'));
    targets.forEach(function (btn) {
      var idx = btn.dataset.favIdx || '0';
      btn.removeAttribute('data-toast');
      var key = favKey(id, idx);
      var marked = S.settings()[key];
      function paint() {
        var on = !!S.settings()[key];
        btn.textContent = on ? '⭐ 已收藏' : (id === 'p08' ? '收藏这张卡片' : '⭐ 收藏');
        btn.style.color = on ? '#E8A020' : '';
      }
      paint();
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var on = !S.settings()[key];
        var patch = {}; patch[key] = on ? 1 : 0;
        S.saveSettings(patch);
        paint();
        /* p10 洞察卡：收藏时把这句话真的存进急救箱，不再只是一个星标 */
        if (id === 'p10' && on && S.kitAdd) {
          var host = btn.parentElement;
          var insight = host ? (host.textContent || '').replace(/收藏|⭐|已收藏/g, '').replace(/\s+/g, ' ').trim() : '';
          if (insight && !S.kitHas(insight)) {
            S.kitAdd({ title: insight.slice(0, 16), detail: insight, tag: '低落', source: 'chat' });
            toast(el, '收好了，情绪急的时候可以翻出来看看 ✿');
            return;
          }
        }
        toast(el, on ? '已收藏，之后还能在这里找到 ✿' : '已取消收藏');
      });
    });
  }

  /* ============================================================
     韧性：从「每日要点」里长出来，全 App 唯一口径
     - 每个记过的日子都有一条要点：那天的情绪 / 做了什么 / 写下的字
     - 只有「那天不好过，但仍然做了一点」的日子，才盖 ✦ 韧性印章
     证据只算当天，不跨天：要点上写的日期必须和那天发生的事对得上。
     不排名、不评分、不夸人，也不惩罚空白。
     ============================================================ */
  var RES_NEG = ['焦虑', '烦躁', '紧张', '委屈', '生气', '愤怒', '疲惫', '累', '低落',
    '无力', '难过', '孤独', '崩溃', '心累', '丧', '烦', '怕', '慌', '压抑', '失望', '自责', '内疚', '麻木'];
  var RES_EMPTY = '还没有可以回看的时刻。去「记录」记一次情绪、或者做了一件小事，棱会把它收在这里 ✿';

  function isLowMood(r) {
    if (!r || r.type !== 'mood') return false;
    if (r.nuance && String(r.nuance).indexOf('不愉悦') > -1) return true;
    var s = (r.label || '') + ' ' + (r.text || '');
    for (var i = 0; i < RES_NEG.length; i++) if (s.indexOf(RES_NEG[i]) > -1) return true;
    return false;
  }
  function resDay(date) {
    var n = S.daysAgo(date);
    if (n === 0) return '今天';
    if (n === 1) return '昨天';
    if (n === 2) return '前天';
    var d = new Date(date + 'T12:00:00');
    if (isNaN(d.getTime())) return date;
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }
  /* 记录页「今天做了什么，让自己好受一点」的标签带 emoji 前缀，去掉再比较 */
  function stripEmoji(s) {
    return String(s || '').replace(/^[^\u4e00-\u9fa5A-Za-z0-9]+/, '').trim();
  }
  /* 按天聚合的要点。一天一条，最新在前。 */
  function dailyDigest(limit) {
    var byDay = {};
    S.list().forEach(function (r) {
      var d = r.date;
      if (!d) return;
      var it = byDay[d];
      if (!it) it = byDay[d] = { date: d, label: '', emoji: '', acts: [], wrote: null, low: false, stamp: false, count: 0 };
      it.count++;
      function pushAct(s) {
        var v = stripEmoji(s);
        if (v && it.acts.indexOf(v) < 0) it.acts.push(v);
      }
      if (r.type === 'mood') {
        if (!it.label) { it.label = r.label || ''; it.emoji = r.emoji || ''; }
        if (!it.low && isLowMood(r)) it.low = true;
        (r.chips || []).forEach(pushAct);
      }
      if (r.type === 'action') (r.names || []).forEach(pushAct);
      if (r.text && r.text.trim().length > 4 && !it.wrote) it.wrote = r;
    });
    var out = Object.keys(byDay).sort(function (a, b) { return a < b ? 1 : (a > b ? -1 : 0); })
      .map(function (d) {
        var it = byDay[d];
        it.stamp = !!(it.low && (it.acts.length || it.wrote));
        return it;
      });
    return limit ? out.slice(0, limit) : out;
  }
  function digestEvidence(m) {
    if (m.acts.length === 1) return '把「' + m.acts[0] + '」做了';
    if (m.acts.length > 1) return '把「' + m.acts[0] + '」在内的 ' + m.acts.length + ' 件小事做了';
    if (m.wrote) return '写下了几行字';
    return '';
  }
  /* 只有盖了章的那几天，才进「你发现过的韧性」 */
  function resilienceMoments(limit) {
    var out = dailyDigest().filter(function (m) { return m.stamp; });
    return limit ? out.slice(0, limit) : out;
  }

  /* ---------- p08 首页韧性卡 ---------- */
  function enrichResilience(el) {
    var card = q(el, '.res-card');
    if (!card) return;
    var m = resilienceMoments(1)[0];
    var tx = q(card, '.tx');
    if (tx) {
      tx.textContent = m
        ? resDay(m.date) + '你记下「' + m.label + '」，还是' + digestEvidence(m) + '。'
        : '等你哪天记下一点不好过的，又仍然做了一件小事，这里会替你收着。';
    }
    var btn = q(card, 'button');
    if (btn) btn.dataset.favIdx = 'home';
  }

  /* ---------- p18 韧性发现：每日要点流，只有难过的那些天盖章 ✦ ---------- */
  function enrichDiscover(el) {
    var sc = q(el, 'div[style*="height:630px"]');
    if (!sc) return;
    var days = dailyDigest(40);
    var sub = q(el, 'div[style*="margin:4px 40px 16px"]');
    if (sub) sub.innerHTML = '棱帮你记住了那些你以为微不足道的时刻。<br>标 ✦ 的那几天，你不好过，但还是动了。';
    if (!days.length) {
      sc.innerHTML = '';
      sc.appendChild(node('<div class="pz-scribble" style="margin:24px 0">' + RES_EMPTY + '</div>'));
      return;
    }
    sc.innerHTML = '';
    days.forEach(function (m, i) {
      var ev = digestEvidence(m);
      var body;
      if (m.stamp) {
        body = '那天你感到「' + escapeHTML(m.label) + '」，但还是' + escapeHTML(ev) + '。';
      } else if (m.label && ev) {
        /* 好过的日子也留一条：那天写了什么、做了什么，都算今天的样子 */
        body = '那天你记下「' + escapeHTML(m.label) + '」，也' + escapeHTML(ev) + '。';
      } else if (m.label) {
        body = '那天你记下「' + escapeHTML(m.label) + '」，没有硬撑，也没有评判自己。';
      } else {
        body = '那天' + escapeHTML(ev || '你来看过自己一次') + '。';
      }
      var quote = m.wrote && m.wrote.text ? m.wrote.text.slice(0, 80) : '';
      sc.appendChild(node(
        '<div style="border-radius:16px;background:' + (m.stamp ? 'linear-gradient(135deg,#FFF4E6,#FFF8F2)' : '#FFFDF8') + ';border:1px solid ' + (m.stamp ? 'var(--primary)' : '#EADCC8') + ';padding:20px;margin-bottom:12px">' +
          '<div style="display:flex;justify-content:space-between;font-size:12px">' +
            '<span style="color:var(--primary-deep);font-weight:600">' + (m.stamp ? '✦ 韧性时刻' : '· 每日要点') + '</span>' +
            '<span style="color:var(--txt2)">' + resDay(m.date) + '</span>' +
          '</div>' +
          (quote ? '<div style="background:#FFF8F2;border-radius:8px;border-left:3px solid var(--primary);padding:10px 12px;margin-top:12px">' +
            '<div style="font-size:11px;color:var(--txt3)">你当时写：</div>' +
            '<div style="font-size:13px;color:var(--txt2);font-style:italic;line-height:1.6;margin-top:2px">“' + escapeHTML(quote) + '”</div>' +
          '</div>' : '') +
          '<div style="font-size:14px;line-height:1.8;margin-top:12px">' + body + '</div>' +
          '<div style="display:flex;justify-content:space-between;margin-top:16px;font-size:12px;color:var(--txt2)">' +
            '<span class="cp-fav" data-fav-idx="' + i + '" style="cursor:pointer">⭐ 收藏</span>' +
          '</div>' +
        '</div>'));
    });
    /* 分享按钮去掉演示 toast：这条链路留作后续，不做假反馈 */
    enrichFavorites(el, 'p18');
  }

  /* ---------- p27 地图记录卡：真实记录替换写死的 12月14日 ---------- */
  function enrichMapNote(el) {
    var notes = S.list().filter(function (r) { return r.text; });
    qa(el, 'div[style*="border-radius:14px"]').forEach(function (row) {
      var t = row.textContent || '';
      if (t.indexOf('12月14日') > -1 && t.indexOf('去公园晒了太阳') > -1) {
        if (!notes.length) { row.style.display = 'none'; return; }
        var r = notes[0], d = new Date(r.ts);
        var dateEl = q(row, 'div[style*="color:#FFD580"]');
        var textEl = q(row, 'div[style*="rgba(255,255,255,.6)"]');
        if (dateEl) dateEl.textContent = (d.getMonth() + 1) + '月' + d.getDate() + '日';
        if (textEl) textEl.textContent = '“' + r.text.slice(0, 40) + '”';
      }
    });
  }

  /* ---------- p16 对话历史：真实记录回灌（替换写死的 2024 年假数据） ---------- */
  function enrichHistory(el) {
    var sc = q(el, 'div[style*="height:600px"]');
    if (!sc) return;
    var groups = (window.ZG_AI && window.ZG_AI.allHistory) ? window.ZG_AI.allHistory() : [];
    /* 清空原型里写死的假对话，整块重建 */
    sc.innerHTML = '';

    if (!groups.length) {
      sc.appendChild(node('<div class="pz-scribble" style="margin:24px 20px">还没有和棱聊过。去「棱」页说第一句吧，聊过之后这里会留下你们说过的话 ✿</div>'));
      return;
    }

    var lastMonth = '';
    groups.forEach(function (g) {
      var d = g.ts ? new Date(g.ts) : new Date();
      var month = d.getFullYear() + '年' + (d.getMonth() + 1) + '月';
      if (month !== lastMonth) {
        sc.appendChild(node('<div style="font-size:13px;color:var(--txt2);padding:6px 20px 8px">' + month + '</div>'));
        lastMonth = month;
      }
      var time = g.ts
        ? (d.getMonth() + 1) + '月' + d.getDate() + '日 · ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2)
        : '之前的一次对话';
      var preview = (g.preview || '').replace(/<[^>]*>/g, '').slice(0, 80);
      sc.appendChild(node(
        '<div class="pz-block" style="margin:0 20px 10px;background:#FFFDF8;border:1px solid #EADCC8;border-radius:14px;padding:14px 16px;display:flex;gap:12px;align-items:center;cursor:pointer" data-history="' + g.mode + '">' +
          '<span style="width:40px;height:40px;border-radius:50%;background:var(--orange-bg);display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:18px">✦</span>' +
          '<div style="flex:1;min-width:0">' +
            '<div style="font-size:12px;color:var(--txt2)">' + time + ' · ' + g.label + '模式</div>' +
            '<div style="font-size:14px;margin-top:3px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.5">' + preview + '</div>' +
          '</div>' +
          '<div style="text-align:right;flex-shrink:0"><div style="font-size:12px;color:var(--txt2)">' + g.count + '条</div><div style="color:var(--txt3);margin-top:6px">›</div></div>' +
        '</div>'));
    });

    /* 搜索框：按内容过滤真实历史 */
    var search = q(el, 'input[placeholder*="搜索对话"]');
    if (search) search.addEventListener('input', function () {
      var kw = search.value.trim().toLowerCase();
      qa(sc, '[data-history]').forEach(function (row) {
        row.style.display = !kw || (row.textContent || '').toLowerCase().indexOf(kw) > -1 ? '' : 'none';
      });
    });

    /* 点击某条历史 → 进入棱页并载入该模式的对话 */
    qa(sc, '[data-history]').forEach(function (row) {
      row.addEventListener('click', function () {
        try { localStorage.setItem('zg.ai.mode', row.dataset.history); } catch (e) {}
        if (window.zg) window.zg.go('p10');
      });
    });
  }

  /* ---------- 分享：复制真实报告文案到剪贴板（不生成假图片） ---------- */
  function shareText(el, text, okMsg) {
    function done() { toast(el, okMsg || '已复制，可以发给想分享的人 ✿'); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallback(); });
    } else fallback();
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); }
      catch (e) { toast(el, '复制失败，请手动长按选择文字'); }
      ta.remove();
    }
  }
  function enrichShare(el, id) {
    if (id === 'p17') {
      qa(el, '[data-toast*="分享"]').forEach(function (b) {
        b.removeAttribute('data-toast');
        b.addEventListener('click', function () {
          var st = S.stats();
          var txt = '【折光 · 本周洞察】\n这周我留下了 ' + st.total + ' 个时刻。'
            + (st.moodTop[0] ? '出现最多的是「' + st.moodTop[0] + '」。' : '')
            + (st.actionTop[0] ? '我做到了：' + st.actionTop.slice(0, 3).join('、') + '。' : '')
            + '\n起起伏伏都没关系，它们都是我真实经过的日子。';
          shareText(el, txt);
        });
      });
    }
    if (id === 'p18') {
      qa(el, '[data-toast*="分享卡片"]').forEach(function (b) {
        b.removeAttribute('data-toast');
        b.addEventListener('click', function () {
          var card = b.closest('div[style*="border-radius:16px"]');
          var txt = '【折光 · 韧性发现】\n' + (card ? (card.textContent || '').replace(/\s+/g, ' ').slice(0, 120) : '我走过来的每一步，都算数。');
          shareText(el, txt);
        });
      });
    }
  }

  /* ---------- p23 情绪急救箱：真实数据驱动，标签筛选 + 增改删 ---------- */
  function enrichKit(el) {
    var TAGS = ['全部', '焦虑', '低落', '烦躁', '疲惫', '通用'];
    var listHost = q(el, 'div[style*="height:560px"]');
    var tagBar = q(el, '.scroll-x');
    if (!listHost || !tagBar) return;
    var activeTag = '全部';

    /* 顶部原型假卡片全部清掉，换成真数据 */
    listHost.innerHTML = '';

    function esc(s) {
      return String(s || '').replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }
    function relTime(ts) {
      if (!ts) return '';
      var d = Math.floor((Date.now() - ts) / 86400000);
      if (d <= 0) return '今天';
      if (d === 1) return '昨天';
      if (d < 30) return d + '天前';
      var dt = new Date(ts);
      return (dt.getMonth() + 1) + '月' + dt.getDate() + '日';
    }

    function renderTags() {
      tagBar.innerHTML = '';
      TAGS.forEach(function (t) {
        var s = node('<span class="tag" style="cursor:pointer">' + t + '</span>');
        if (t === activeTag) {
          s.className = 'tag tag-on';
          s.style.background = 'var(--primary)';
          s.style.color = '#fff';
        } else {
          s.style.background = '#fff';
          s.style.border = '1px solid var(--border)';
          s.style.color = 'var(--txt2)';
        }
        s.addEventListener('click', function (e) {
          e.stopPropagation();
          activeTag = t;
          renderTags();
          renderList();
        });
        tagBar.appendChild(s);
      });
    }

    function renderList() {
      listHost.innerHTML = '';
      var all = S.kitList();
      var items = activeTag === '全部' ? all : all.filter(function (x) { return x.tag === activeTag; });
      var addBtn = node('<div class="btn-dash" style="width:100%;height:52px">+ 写一个对我有用的方法</div>');
      addBtn.addEventListener('click', function (e) { e.stopPropagation(); openEditor(null); });

      if (!items.length) {
        var empty = node(
          '<div class="pz-scribble" style="margin:28px 8px 20px;text-align:center;line-height:1.9">' +
          (all.length
            ? '「' + activeTag + '」这一类还没有存下方法。<br>你可以从别处收一句棱的话，或自己写一个。'
            : '这里还空着。和棱聊天时，遇到戳中你的那句，点「收进急救箱」；<br>也可以自己写下一个真的帮到过你的小方法。<br>它只属于你，不会催你，也不会打分。') +
          '</div>');
        listHost.appendChild(empty);
        listHost.appendChild(addBtn);
        return;
      }

      items.forEach(function (m) {
        var from = m.source === 'chat' ? '✦ 收自棱的一句话' : '✎ 你写下的';
        var usedLine = m.useful ? ('帮过你 ' + m.useful + ' 次' + (m.lastUsed ? ' · 最近 ' + relTime(m.lastUsed) : '')) : '还没标记过';
        var card = node(
          '<div style="border-radius:14px;background:#fff;border:1px solid var(--border);padding:16px 20px;margin-bottom:12px">' +
            '<div style="display:flex;justify-content:space-between;align-items:center">' +
              '<span class="tag">' + esc(m.tag) + '</span>' +
              '<span style="display:flex;gap:14px;color:var(--txt3);font-size:14px;cursor:pointer">' +
                '<span data-k-edit title="编辑">✎</span><span data-k-del title="删除">✕</span>' +
              '</span>' +
            '</div>' +
            '<div style="font-size:16px;font-weight:600;margin-top:10px">' + esc(m.title) + '</div>' +
            '<div style="font-size:14px;color:var(--txt2);line-height:1.7;margin-top:6px">' +
              (m.source === 'chat' ? '“' : '') + esc(m.detail) + (m.source === 'chat' ? '”' : '') +
            '</div>' +
            '<div style="display:flex;justify-content:space-between;margin-top:12px;font-size:12px">' +
              '<span style="color:var(--txt3)">' + from + ' · ' + relTime(m.ts) + '</span>' +
              '<span style="color:var(--green);cursor:pointer" data-k-use>有用 👍 · ' + esc(usedLine) + '</span>' +
            '</div>' +
          '</div>');
        q(card, '[data-k-edit]').addEventListener('click', function (e) { e.stopPropagation(); openEditor(m); });
        q(card, '[data-k-del]').addEventListener('click', function (e) {
          e.stopPropagation();
          confirmSheet(el, { title: '移出急救箱？', hint: '这条方法会从列表里删掉，不能撤销。', ok: '移出' }, function () {
            S.kitRemove(m.id);
            renderList();
            toast(el, '已移出急救箱');
          });
        });
        q(card, '[data-k-use]').addEventListener('click', function (e) {
          e.stopPropagation();
          S.kitUseful(m.id);
          renderList();
          toast(el, '记下了：这个方法真的帮到你 ✿');
        });
        listHost.appendChild(card);
      });
      listHost.appendChild(addBtn);
    }

    function openEditor(item) {
      var mask = node('<div class="sheet-mask"></div>');
      var sheet = node('<div class="sheet">' +
        '<div class="sheet-h"></div>' +
        '<div style="padding:0 20px 6px">' +
          '<div style="font-size:17px;font-weight:600">' + (item ? '编辑这个方法' : '写一个对我有用的方法') + '</div>' +
          '<div style="font-size:12px;color:var(--txt2);line-height:1.7;margin-top:6px">只有你能看到，不打分，也不催你。</div>' +
        '</div>' +
        '<div style="padding:10px 20px 0">' +
          '<div style="font-size:12px;color:var(--txt2);margin:0 0 6px">一句话标题</div>' +
          '<input class="inp kit-title" style="width:100%;margin:0 0 12px;font-size:14px" placeholder="比如：走到窗边数三种颜色" value="' + esc(item ? item.title : '') + '">' +
          '<div style="font-size:12px;color:var(--txt2);margin:0 0 6px">具体怎么做（选填）</div>' +
          '<textarea class="inp kit-detail" style="width:100%;min-height:72px;margin:0 0 12px;font-size:13px;line-height:1.6" placeholder="写清楚一点，急的时候才用得上">' + esc(item ? item.detail : '') + '</textarea>' +
          '<div style="font-size:12px;color:var(--txt2);margin:0 0 8px">它更像是帮你的哪一类时刻</div>' +
          '<div class="seg kit-tags">' + TAGS.slice(1).map(function (t) {
            return '<span data-t="' + t + '"' + ((item && item.tag === t) || (!item && t === '焦虑') ? ' class="sel"' : '') + '>' + t + '</span>';
          }).join('') + '</div>' +
          '<button class="btn-p kit-save" style="width:100%;margin-top:16px">' + (item ? '保存修改' : '放进急救箱') + '</button>' +
        '</div></div>');
      el.appendChild(mask);
      el.appendChild(sheet);

      function close() { mask.remove(); sheet.remove(); }
      mask.addEventListener('click', close);
      qa(sheet, '.kit-tags span').forEach(function (s) {
        s.addEventListener('click', function () {
          qa(sheet, '.kit-tags span').forEach(function (x) { x.classList.remove('sel'); });
          s.classList.add('sel');
        });
      });
      q(sheet, '.kit-save').addEventListener('click', function () {
        var title = q(sheet, '.kit-title').value.trim();
        var detail = q(sheet, '.kit-detail').value.trim();
        var tagEl = q(sheet, '.kit-tags span.sel');
        var tag = tagEl ? tagEl.dataset.t : '焦虑';
        if (!title && !detail) { toast(el, '写点什么再放进来吧'); return; }
        if (item) S.kitUpdate(item.id, { title: title || item.title, detail: detail, tag: tag });
        else S.kitAdd({ title: title || detail.slice(0, 16), detail: detail, tag: tag, source: 'self' });
        close();
        activeTag = '全部';
        renderTags();
        renderList();
        toast(el, item ? '改好了' : '收好了，它就在你的急救箱里 ✿');
      });
    }

    renderTags();
    renderList();
  }

  /* ---------- 认知小练习：温和的三步 CBT，不打分、不催促 ----------
     原型里这个按钮只是「演示」占位，之前偷懒直接指到急救箱（p23）。
     这里给它真正的内容：写下想法 → 换个角度 → 留一句更温和的话。 */
  function openCbt(el) {
    var mask = node('<div class="sheet-mask"></div>');
    var sheet = node('<div class="sheet cbt-sheet">' +
      '<div class="sheet-h"></div>' +
      '<div style="padding:0 20px 4px">' +
        '<div style="font-size:17px;font-weight:600">认知小练习</div>' +
        '<div style="font-size:12px;color:var(--txt2);line-height:1.7;margin-top:6px">' +
          '不急着改掉想法，只是看看它、再给自己多一个角度。三步，随时能停。' +
        '</div>' +
      '</div>' +
      '<div class="cbt-steps" style="padding:6px 20px 0">' +
        '<div class="cbt-step" data-s="1">' +
          '<div class="cbt-step-t">① 刚才脑子里闪过什么？</div>' +
          '<div class="cbt-step-h">照着原话写下来就好，不用修饰。</div>' +
          '<textarea class="inp cbt-a" placeholder="比如：我什么都做不好"></textarea>' +
        '</div>' +
        '<div class="cbt-step" data-s="2" style="display:none">' +
          '<div class="cbt-step-t">② 还有别的看法吗？</div>' +
          '<div class="cbt-step-h">不反驳自己，只是找一找有没有别的可能。</div>' +
          '<textarea class="inp cbt-b" placeholder="比如：我今天只是很累，不是做不好"></textarea>' +
        '</div>' +
        '<div class="cbt-step" data-s="3" style="display:none">' +
          '<div class="cbt-step-t">③ 留一句更温和的话给自己</div>' +
          '<div class="cbt-step-h">不必积极，真实、不苛责就好。</div>' +
          '<textarea class="inp cbt-c" placeholder="比如：慢一点也没关系"></textarea>' +
          '<div class="cbt-result"></div>' +
        '</div>' +
      '</div>' +
      '<div class="cbt-foot" style="padding:10px 20px 0;display:flex;gap:10px;align-items:center">' +
        '<button class="cbt-prev" style="display:none;background:none;border:none;color:var(--txt2);font-size:13px;cursor:pointer">‹ 上一步</button>' +
        '<button class="btn-p cbt-next" style="flex:1;margin:0">下一步</button>' +
      '</div></div>');
    el.appendChild(mask);
    el.appendChild(sheet);
    function close() { mask.remove(); sheet.remove(); }
    mask.addEventListener('click', close);

    var step = 1;
    var a = q(sheet, '.cbt-a'), bEl = q(sheet, '.cbt-b'), c = q(sheet, '.cbt-c');
    var prev = q(sheet, '.cbt-prev'), next = q(sheet, '.cbt-next');
    function paint() {
      qa(sheet, '.cbt-step').forEach(function (s) {
        s.style.display = Number(s.dataset.s) === step ? '' : 'none';
      });
      prev.style.display = step > 1 ? '' : 'none';
      next.textContent = step === 3 ? '收好' : '下一步';
    }
    prev.addEventListener('click', function () { if (step > 1) { step--; paint(); } });
    next.addEventListener('click', function () {
      if (step === 1) {
        if (!(a.value || '').trim()) { toast(el, '随便写几个字就好'); return; }
        step = 2; paint(); return;
      }
      if (step === 2) {
        if (!(bEl.value || '').trim()) { toast(el, '想不到也可以留空，跳过这步'); }
        step = 3; paint(); return;
      }
      /* step 3：一定要有那句温和的话才算收好 */
      var kind = (c.value || '').trim();
      if (!kind) { toast(el, '给自己留一句话再收好吧'); return; }
      var S2 = window.ZG_STORE;
      var thought = (a.value || '').trim();
      var other = (bEl.value || '').trim();
      q(sheet, '.cbt-result').innerHTML =
        '<div class="cbt-card">' +
          '<div class="cbt-card-h">你给自己的那句话</div>' +
          '<div class="cbt-card-q">「' + escapeHTML(kind) + '」</div>' +
          '<div class="cbt-card-note">原来的想法：' + escapeHTML(thought) +
            (other ? ' · 别的看法：' + escapeHTML(other) : '') + '</div>' +
        '</div>' +
        '<button class="btn-o cbt-keep" style="margin-top:12px">存进情绪急救箱</button>';
      next.style.display = 'none';
      prev.style.display = 'none';
      q(sheet, '.cbt-keep').addEventListener('click', function () {
        if (!S2) { toast(el, '暂时存不了'); return; }
        S2.kitAdd({ title: kind.slice(0, 16), detail: kind, tag: '通用', source: 'self' });
        toast(el, '存好了，急的时候可以翻出来看看 ✿');
        close();
      });
      var done = node('<button class="btn-p" style="flex:1;margin:0">完成</button>');
      q(sheet, '.cbt-foot').appendChild(done);
      done.addEventListener('click', close);
    });
    paint();
  }

  /* ---------- 演示按钮真实化：p21 音频 / p23 急救箱 / p26 热线 ---------- */
  function enrichUtilities(el, id) {
    if (id === 'p21') {
      /* 「今日推荐」不再谎称根据情绪：读今天的真实记录，偏重才建议呼吸，否则中性邀请 */
      var rec = byText(el, '根据你今天的情绪');
      if (rec) {
        var today = new Date();
        var key = today.getFullYear() + '-' + ('0' + (today.getMonth() + 1)).slice(-2) + '-' + ('0' + today.getDate()).slice(-2);
        var todays = S.list().filter(function (r) { return r.date === key && r.type === 'mood'; });
        var heavy = todays.some(function (r) {
          var k = S.classify(r.label, r.text).mood;
          return k === 'low' || k === 'sleep';
        });
        rec.textContent = todays.length
          ? (heavy ? '你今天记得有点沉 · 试试 1 分钟呼吸' : '想静静的时候 · 来次 1 分钟呼吸')
          : '累的时候 · 试试 1 分钟呼吸';
      }
      /* 正念冥想已接入本地真实音频（见 js/audio.js）；
         认知小练习不再跳急救箱，打开自己的 CBT 练习。 */
      qa(el, '[data-toast="认知小练习（演示）"]').forEach(function (b) {
        b.removeAttribute('data-toast');
        b.removeAttribute('data-go');
        b.addEventListener('click', function (e) { e.stopPropagation(); openCbt(el); });
      });
    }

    if (id === 'p23') enrichKit(el);

    if (id === 'p26') {
      /* 热线拨号：号码必须原样传，少一位就拨错人。
         原来用 /(\d{3,4}-\d{3,5})/ 去抠 "010-82951332"，会被截成 "010-82951"，
         拨号盘里只剩半截——所以改成「去掉前缀与括号说明后，保留全部数字」。 */
      qa(el, 'button[data-toast^="拨打"]').forEach(function (b) {
        var raw = (b.getAttribute('data-toast') || '').replace(/^拨打\s*/, '').replace(/[（(].*$/, '');
        var num = raw.replace(/[^\d+]/g, '');
        if (num.length < 5) return;
        b.removeAttribute('data-toast');
        b.addEventListener('click', function (e) {
          e.stopPropagation();
          var r = openExternal('tel:' + num, '', '');
          if (r === 'no') toast(el, '号码：' + num + '（这台设备没有拨号应用）');
        });
      });

      /* 就近门诊：原来直接 window.open 高德网页版，浏览器拿不到定位就默认北京。
         现在先问要不要用定位，再问用哪个地图，带着坐标唤起本机 App 搜附近。 */
      var mapBtn = q(el, '[data-toast="打开地图查询（演示）"]');
      if (mapBtn) {
        mapBtn.removeAttribute('data-toast');
        mapBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          searchNearbyClinic(el);
        });
      }
    }
  }

  /* ---------- p22 补返回口 ---------- */
  function enrichBreath(el) {
    var nav = q(el, '.navbar');
    if (!nav || q(nav, '.nback')) return;
    var back = node('<span class="nback" data-back style="width:32px;height:32px;display:flex;align-items:center;justify-content:center;font-size:20px"><svg class="ico"><use href="#i-back"/></svg></span>');
    nav.insertBefore(back, nav.firstChild);
  }

  /* 记录页的「想多说点吗」原本是一行虚线小字，夹在手绘背景和底部按钮之间，
     点不点都看不出来。改成一眼能看见的轻卡片：说清能补什么，同时写明不想说就跳过。 */
  function enrichMoreEntry(el) {
    var fold = q(el, '[data-fold="p05more"]');
    if (!fold || fold.dataset.zgMore) return;
    fold.dataset.zgMore = '1';
    fold.removeAttribute('style');
    fold.className = 'zg-more-entry';
    fold.innerHTML =
      '<span class="zg-more-label">想多说点吗？</span>' +
      '<span class="zg-more-sub">今天做了什么让自己好受一点 · 不想说就跳过</span>' +
      '<span class="zg-more-arrow">＋</span>';
  }

  /* 记录页底部原来是一条全宽白底按钮栏，固定在 bottom:64px，正好压在
     向上凸起的「棱」图标上；而且它和顶部「完成」都跳 p15，是重复入口。
     直接去掉这条悬浮栏，改用顶部导航的「记下了」提交，棱图标彻底解放。 */
  function cleanRecordFooter(el) {
    var bar = null;
    qa(el, 'div').forEach(function (d) {
      if (!bar && /bottom:\s*64px/.test(d.getAttribute('style') || '')) bar = d;
    });
    if (bar) bar.remove();
    var act = q(el, '.navbar .nact');
    if (act) { act.textContent = '记下了'; act.classList.add('zg-save-nav'); }
  }

  /* 记录页：原型里写死 500px 高，内容稍多就被底部按钮压住、下方还留一块空白。
     改成 flex 撑满整屏，滚动区吃掉剩余高度。 */
  function fitRecordScreen(el) {
    var sc = null;
    qa(el, 'div').forEach(function (d) {
      if (!sc && getComputedStyle(d).overflowY === 'auto') sc = d;
    });
    if (!sc) return;
    el.style.display = 'flex';
    el.style.flexDirection = 'column';
    sc.style.height = 'auto';
    sc.style.flex = '1 1 auto';
    sc.style.minHeight = '0';
    /* 底部按钮+导航会盖住内容，留一段滚动余量，最后一行能完整露出来 */
    sc.style.paddingBottom = '72px';
  }

  function apply(el, id) {
    capture(el, id);
    if (id === 'p03') enrichAuth(el);
    if (id === 'p12') { enrichLogout(el); enrichProfileDisplay(el); }
    if (id === 'p08') {
      /* 首页那张「今天感觉怎么样 / 点击快速记录」悬浮卡一直挂着。
         底部已有记录入口，未记录时也有轻提醒，这里不再重复占着首页。 */
      var quick = q(el, '.p04-qr');
      if (quick) quick.remove();
      /* 原型遗留的铃铛是纯装饰 SVG，点了没反应；反打卡定位也不该摆催促铃。
         提醒功能在「我的 → 通知与提醒」里，这里直接去掉。 */
      var bell = q(el, '.p04-hi svg');
      if (bell) bell.remove();
      renderHomeActions(el);
      enrichHome(el); enrichResilience(el); enrichFavorites(el, 'p08');
    }
    if (id === 'p09') { enrichMoreEntry(el); fitRecordScreen(el); cleanRecordFooter(el); }
    if (id === 'p11') enrichGrowth(el);
    if (id === 'p16') enrichHistory(el);
    if (id === 'p17') { enrichReport(el); enrichShare(el, id); }
    if (id === 'p18') { enrichDiscover(el); enrichShare(el, id); }
    if (id === 'p19') enrichTrend(el);
    if (id === 'p20') enrichFootprints(el);
    if (id === 'p27') { enrichMap(el); enrichMapNote(el); }
    if (id === 'p15') enrichSafeExit(el);
    if (id === 'p21' || id === 'p23' || id === 'p26') enrichUtilities(el, id);
    if (id === 'p24') { enrichSettings(el); enrichProfile(el); }
    if (id === 'p25') enrichNotices(el);
    if (id === 'p22') enrichBreath(el);
  }

  /* ---------- 隐私锁启动门禁 ---------- */
  function gate() {
    var pin = S.settings().pin;
    if (!pin || sessionStorage.getItem('zg.unlocked')) return;
    var wrap = document.getElementById('stageWrap');
    if (!wrap || q(wrap, '.zg-lock')) return;
    var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '清除', '0', '删除'];
    var pad = keys.map(function (label) {
      return '<span data-digit="' + label + '">' + label + '</span>';
    }).join('');
    var ov = node('<div class="zg-lock"><div class="zg-lock-inner">' +
      '<div class="zg-lock-face">✦</div>' +
      '<div class="zg-lock-title">欢迎回来</div>' +
      '<div class="zg-lock-sub">输入 4 位数字，光才会亮起来</div>' +
      '<div class="zg-lock-dots"><i></i><i></i><i></i><i></i></div>' +
      '<div class="zg-lock-pad">' + pad + '</div></div></div>');
    wrap.appendChild(ov);
    var buf = '';
    var dots = qa(ov, '.zg-lock-dots i');
    function paint() { dots.forEach(function (d, i) { d.classList.toggle('on', i < buf.length); }); }
    ov.addEventListener('click', function (e) {
      var b = e.target.closest('[data-digit]');
      if (!b) return;
      var k = b.getAttribute('data-digit');
      if (k === '删除') { buf = buf.slice(0, -1); paint(); return; }
      if (k === '清除') { buf = ''; paint(); return; }
      buf += k; paint();
      if (buf.length === 4) {
        if (buf === pin) {
          sessionStorage.setItem('zg.unlocked', '1');
          ov.remove();
        } else {
          ov.classList.add('shake');
          setTimeout(function () { buf = ''; paint(); ov.classList.remove('shake'); }, 420);
        }
      }
    });
  }

  window.ZG_FEATURES = { apply: apply, gate: gate, favorites: enrichFavorites, setActionDone: setActionDone };
})();
