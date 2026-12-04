/* ============================================================
   折光 · 陪伴层 companion.js
   借鉴成熟疗愈产品的六项能力，但严格守住折光的反打卡定位：
   - 不出现连续天数 / 完成率 / 徽章催促
   - 不自动弹窗、不自动跳转；所有建议都可关闭
   - 记录是表达工具，不是任务
   依赖 store.js，由 app.js 的 initScreen() 调用。
   ============================================================ */
(function () {
  'use strict';
  var S = window.ZG_STORE;
  if (!S) return;

  function q(root, sel) { return root.querySelector(sel); }
  function qa(root, sel) { return [].slice.call(root.querySelectorAll(sel)); }
  function node(html) { var d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; }
  function scOf(el) { return q(el, 'div[style*="overflow-y:auto"]'); }

  function toast(el, msg) {
    var root = el.closest('.app-screen') || el;
    var t = q(root, '.toast');
    if (!t) { t = node('<div class="toast"></div>'); root.appendChild(t); }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._tm);
    t._tm = setTimeout(function () { t.classList.remove('show'); }, 2000);
  }

  /* ---------- 情绪 → 光棱崽四态 ---------- */
  /* 与 store.classify 共用同一张映射表：同一条记录不会在天气和表情上自相矛盾 */
  var LINES = {
    happy: '看到你今天亮亮的，我也跟着轻轻高兴。',
    low: '有点沉的日子，我陪你待一会儿，不急着好起来。',
    sleep: '睡不着的夜里，我在这儿，陪你安静待着。',
    calm: '安安静静的一天，也很好。我在这儿。'
  };
  function moodOf(label, text) {
    var k = S.classify(label, text).mood;
    return { k: k, line: LINES[k] };
  }
  function recentMood() {
    var rs = S.list();
    for (var i = 0; i < rs.length; i++) if (rs[i].type === 'mood') return rs[i];
    return null;
  }

  /* ============================================================
     1) 两击极速记录（首页 p08）
     点一个情绪 + 点一个活动 = 存一条，不写字、不跳页、不点完成。
     ============================================================ */
  var QUICK_EMOS = [
    ['😊', '愉悦'], ['😌', '平静'], ['😐', '普通'], ['😔', '低落'], ['😰', '焦虑']
  ];
  var QUICK_ACTS = ['🚶 散步', '🎵 听首歌', '🫂 找人说话', '🛁 热水澡', '🌙 好好睡'];

  function quickLog(el) {
    var sc = scOf(el);
    if (!sc || q(sc, '.cp-quick')) return;
    var emos = QUICK_EMOS.map(function (e, i) {
      var tint = ZG_EMO.tint(e[1] || e[0]);
      return '<span class="cp-qemo" data-qemo="' + e[1] + '" data-emoji="' + e[0] + '" role="button" tabindex="0"' +
        (tint ? ' style="--emo-tint:' + tint + '"' : '') + '>' +
        '<span class="cp-qemo-ic">' + ZG_EMO.html(e[1] || e[0], 40) + '</span><span>' + e[1] + '</span></span>';
    }).join('');
    var acts = QUICK_ACTS.map(function (a) {
      return '<span class="cp-qact" data-qact="' + a + '" role="button" tabindex="0">' + a + '</span>';
    }).join('');
    var box = node(
      '<div class="cp-quick pz-card">' +
        '<i class="pz-tape"></i>' +
        '<div class="cp-quick-h">记一笔，两下就好 <span class="cp-quick-sub">不想写也可以</span></div>' +
        '<div class="cp-qemos">' + emos + '</div>' +
        '<div class="cp-qacts">' + acts + '</div>' +
        '<div class="cp-quick-hint">不用连续打卡。选一个最像的就好，活动可以不选。</div>' +
      '</div>');
    sc.insertBefore(box, sc.firstChild);

    var pendingId = null;
    box.addEventListener('click', function (e) {
      var em = e.target.closest('[data-qemo]');
      var ac = e.target.closest('[data-qact]');
      if (em) {
        qa(box, '[data-qemo]').forEach(function (x) { x.classList.remove('sel'); });
        em.classList.add('sel');
        qa(box, '[data-qact]').forEach(function (x) { x.classList.remove('sel'); });
        var entry = S.add({ type: 'mood', label: em.dataset.qemo, emoji: em.dataset.emoji, chips: [], quick: true });
        pendingId = entry.id;
        toast(el, '记下了 · ' + em.dataset.qemo);
        return;
      }
      if (ac) {
        if (!pendingId) { toast(el, '先点一个表情，再点活动 ✿'); return; }
        qa(box, '[data-qact]').forEach(function (x) { x.classList.toggle('sel', x === ac); });
        var act = ac.dataset.qact.replace(/^\S+\s/, '');
        S.update(pendingId, { chips: [act] });
        toast(el, '也记下了 · ' + act);
      }
    });
  }

  /* ============================================================
     2) 情绪颗粒度四象限（记录页 p09）
     能量高低 × 愉悦与否 → 细分情绪词。命名得越准，越能照顾自己。
     作为可选入口，点词即存，不改原有记录流程。
     ============================================================ */
  var QUADRANTS = [
    { cls: 'q-hi-pl', t: '高能 · 愉悦', words: ['开心', '兴奋', '满足', '温暖', '被理解'] },
    { cls: 'q-lo-pl', t: '低能 · 愉悦', words: ['平静', '放松', '安心', '惬意', '踏实'] },
    { cls: 'q-hi-un', t: '高能 · 不愉悦', words: ['焦虑', '烦躁', '紧张', '委屈', '生气'] },
    { cls: 'q-lo-un', t: '低能 · 不愉悦', words: ['疲惫', '低落', '无力', '难过', '孤独'] }
  ];

  function nuancePanel(el) {
    var grid = q(el, '.emo-grid');
    if (!grid || q(el, '.cp-quad')) return;
    var quads = QUADRANTS.map(function (g) {
      var words = g.words.map(function (w) {
        return '<span class="cp-qword" data-word="' + w + '" data-quad="' + g.t + '" role="button" tabindex="0">' + w + '</span>';
      }).join('');
      return '<div class="cp-quad-cell ' + g.cls + '"><div class="cp-quad-t">' + g.t + '</div><div class="cp-quad-w">' + words + '</div></div>';
    }).join('');
    var wrap = node(
      '<div class="cp-quad">' +
        '<div class="cp-quad-fold" data-cpquad><span>给情绪起个更准的名字</span><span class="cp-quad-ar">展开 ▾</span></div>' +
        '<div class="cp-quad-body" style="display:none">' +
          '<div class="cp-quad-axis"><span>能量高</span><span>愉悦 ← → 不愉悦</span><span>能量低</span></div>' +
          '<div class="cp-quad-grid">' + quads + '</div>' +
          '<div class="cp-quad-tip">不用选对，选一个最接近的就好。它只是帮你看清此刻。</div>' +
        '</div>' +
      '</div>');
    grid.parentNode.insertBefore(wrap, grid.nextSibling);

    wrap.addEventListener('click', function (e) {
      var fold = e.target.closest('[data-cpquad]');
      if (fold) {
        var body = q(wrap, '.cp-quad-body');
        var open = body.style.display !== 'none';
        body.style.display = open ? 'none' : 'block';
        q(wrap, '.cp-quad-ar').textContent = open ? '展开 ▾' : '收起 ▴';
        return;
      }
      var w = e.target.closest('[data-word]');
      if (w) {
        var label = w.dataset.word;
        var mood = moodOf(label).k;
        var emoji = mood === 'happy' ? '😊' : (mood === 'low' ? '😔' : (mood === 'sleep' ? '😴' : '😌'));
        S.add({ type: 'mood', label: label, emoji: emoji, nuance: w.dataset.quad, text: '', precise: true });
        qa(wrap, '[data-word]').forEach(function (x) { x.classList.remove('sel'); });
        w.classList.add('sel');
        toast(el, '记下了 · ' + label + '，这个说法很贴切');
      }
    });
  }

  /* ============================================================
     3) 棱会回应你（致谢页 p15 + 首页 hero）
     根据刚记下的情绪切换四态与一句话，是陪伴，不是评价或任务。
     ============================================================ */
  function companionReply(el, id) {
    var m = recentMood();
    var mood = moodOf(m && m.label, m && m.text);
    var src = 'assets/design/glz-' + mood.k + '-lively.png';

    if (id === 'p15') {
      /* 顶部大圆里的棱镜 SVG → 光棱崽 */
      var topOrb = q(el, 'div[style*="width:120px"][style*="height:120px"]');
      if (topOrb) {
        topOrb.innerHTML = '<img src="' + src + '" alt="" style="width:112px;height:112px;object-fit:contain;display:block">';
        topOrb.style.background = '#FDF3E3';
        topOrb.style.border = '1px solid #EADCC8';
      }
      var lens = q(el, '.lens');
      if (lens) {
        lens.innerHTML = '<img src="' + src + '" alt="" style="width:100%;height:100%;object-fit:contain;display:block">';
        lens.style.cssText += ';background:transparent;border:0;overflow:visible;width:34px;height:34px';
      }
      var lines = qa(el, 'span');
      lines.forEach(function (sp) {
        if (sp.textContent.indexOf('你上周也有过类似的感受') > -1) {
          /* 无记录时不假装知道用户今天的状态——只回应「你记下了」这个动作 */
          sp.textContent = m ? mood.line : '记下了就好。想说什么都行，不想说也没关系。';
        }
      });
      /* 致谢页顶部按真实记录回显情绪与强度 */
      var chip = q(el, 'div[style*="height:56px"]');
      if (chip && m) {
        chip.innerHTML = '<span style="display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;flex-shrink:0">' + ZG_EMO.htmlOf(m, 36) + '</span> ' +
          m.label + ' · 强度 ' + (m.intensity || 3) + '/5';
      }
    }

    if (id === 'p08') {
      var hero = q(el, '.glz-hero');
      if (hero) {
        /* 夜里让它睡下：同一只角色，换姿态而不是换设定 */
        var hr = new Date().getHours();
        var night = hr >= 22 || hr < 5;
        var key = night ? 'sleep' : mood.k;
        var img = q(hero, '.glz-sticker img');
        if (img) {
          img.src = 'assets/design/glz-' + key + '-lively.png';
          if (img.parentNode) img.parentNode.classList.toggle('sleep', key === 'sleep');
        }
        var note = q(hero, '.glz-note');
        if (note) {
          /* 首页只放短句，长台词留给致谢页，避免挤在贴纸旁溢出 */
          var short = { happy: '今天也<br>亮亮的。', low: '我在<br>陪着你。', sleep: '安静<br>待一会儿。', calm: '今天不用<br>做得更好。' };
          note.innerHTML = night ? '夜里了，<br>早点休息。' : (m ? (short[mood.k] || short.calm) : short.calm);
        }
      }
    }
  }

  /* ============================================================
     4) 按情绪给调节建议（致谢页 p15）—— 必须可关闭
     记下较重情绪后，给一张“要不要试试 1 分钟呼吸”的小卡。
     默认显示一次；点“不用了”永久关闭此类建议；设置里可重新打开。
     绝不自动跳转、不弹窗、不打断。
     ============================================================ */
  function careSuggest(el) {
    var m = recentMood();
    if (!m) return;
    var mood = moodOf(m.label, m.text);
    if (mood.k !== 'low') return;                       /* 只在较重情绪时出现 */
    var st = S.settings();
    if (st.careOff) return;                             /* 用户关过就不再出现 */

    var card = node(
      '<div class="cp-care">' +
        '<div class="cp-care-t">想的话，陪自己做 1 分钟</div>' +
        '<div class="cp-care-b">有时候先照顾身体，心会慢慢跟上。不想做也完全没关系。</div>' +
        '<div class="cp-care-acts">' +
          '<span class="cp-care-go" data-go="p22">试试呼吸 →</span>' +
          '<span class="cp-care-no">不用了，谢谢</span>' +
        '</div>' +
      '</div>');
    var holder = q(el, 'div[style*="padding-top:110px"]') || el;
    /* 致谢页内容较多：让它可滚动，确保“不用了”按钮任何机型都能点到 */
    holder.style.overflowY = 'auto';
    holder.style.maxHeight = '100%';
    holder.style.paddingBottom = '96px';
    holder.appendChild(card);
    q(card, '.cp-care-no').addEventListener('click', function () {
      S.saveSettings({ careOff: true });
      card.remove();
      toast(el, '好，以后不再提这件事');
    });
  }

  /* ============================================================
     5) 年度像素日历（走势页 p19）
     365 格真实记录上色。空着的日子用浅米色，不标“失败”、不算连续。
     ============================================================ */
  function yearPixels(el) {
    var sc = scOf(el);
    if (!sc || q(el, '.cp-year')) return;
    var byDate = {};
    S.list().forEach(function (r) {
      var w = S.weatherOf(r.label);
      var rank = { rain: 3, cloud: 2, sun: 1 };
      if (!byDate[r.date] || rank[w.kind] > rank[byDate[r.date].kind]) byDate[r.date] = w;
    });
    var now = new Date();
    var year = now.getFullYear();
    var start = new Date(year, 0, 1);
    var total = ((year % 4 === 0 && year % 100 !== 0) || year % 400 === 0) ? 366 : 365;
    var cells = '';
    for (var i = 0; i < total; i++) {
      var d = new Date(year, 0, 1 + i);
      var key = S.dateKey(d);
      var w = byDate[key];
      var kind = w ? w.kind : 'blank';
      cells += '<i class="cp-px cp-px-' + kind + '" title="' + (key) + (w ? ' · ' + w.icon : '') + '"></i>';
    }
    var filled = Object.keys(byDate).filter(function (k) { return k.indexOf(year + '-') === 0; }).length;
    var card = node(
      '<div class="cp-year pz-card">' +
        '<i class="pz-tape pz-tape-blue"></i>' +
        '<div class="cp-year-h">' + year + ' 年，你看过的光 <span class="cp-year-n">' + filled + ' 天有记录</span></div>' +
        '<div class="cp-year-grid">' + cells + '</div>' +
        '<div class="cp-year-legend"><span><i class="cp-px cp-px-sun"></i>晴</span><span><i class="cp-px cp-px-cloud"></i>多云</span><span><i class="cp-px cp-px-rain"></i>雨</span><span><i class="cp-px cp-px-blank"></i>空白</span></div>' +
        '<div class="cp-year-tip">空着的格子不用补。那也是你的一年。</div>' +
      '</div>');
    sc.appendChild(card);
  }

  /* ============================================================
     6) 场景化快捷入口（首页 p08）
     “睡不着 / 好焦虑 / 想静一静” → 直接进对应练习，降低理解门槛。
     ============================================================ */
  var SCENES = [
    ['睡不着', 'p22', '🌙'],
    ['好焦虑', 'p23', '🫧'],
    ['想静一静', 'p21', '🌿']
  ];
  function scenes(el) {
    var sc = scOf(el);
    if (!sc || q(sc, '.cp-scenes')) return;
    var chips = SCENES.map(function (s) {
      return '<span class="cp-scene" data-go="' + s[1] + '" role="button" tabindex="0">' +
        '<span class="cp-scene-ic">' + s[2] + '</span>' + s[0] + '</span>';
    }).join('');
    var card = node(
      '<div class="cp-scenes">' +
        '<div class="cp-scenes-h">此刻的你，需要什么？</div>' +
        '<div class="cp-scene-row">' + chips + '</div>' +
      '</div>');
    sc.insertBefore(card, q(sc, '.cp-quick') ? q(sc, '.cp-quick').nextSibling : sc.firstChild);
  }

  /* ============================================================
     设置页 p24：把“情绪小建议”开关补回去（用户可重新打开）
     ============================================================ */
  function suggestSetting(el) {
    if (q(el, '[data-care]')) return;
    var st = S.settings();
    var box = q(el, '[data-reminder]');
    if (!box) return;
    var row = node('<div class="row" data-care><span class="rt">情绪小建议</span>' +
      '<span class="sw' + (st.careOff ? '' : ' on') + '" data-sw></span><span class="ra">›</span></div>');
    box.parentNode.insertBefore(row, box.nextSibling);
    row.addEventListener('click', function (e) {
      e.stopPropagation();
      var sw = q(row, '.sw');
      var on = !sw.classList.contains('on');
      sw.classList.toggle('on', on);
      S.saveSettings({ careOff: !on });
      toast(el, on ? '遇到较重情绪时，会轻声问你要不要练习' : '已关闭情绪小建议');
    });
  }

  function apply(el, id) {
    if (id === 'p08') { quickLog(el); scenes(el); }
    if (id === 'p09') nuancePanel(el);
    if (id === 'p15') { companionReply(el, id); careSuggest(el); }
    if (id === 'p19') yearPixels(el);
    if (id === 'p24') suggestSetting(el);
    if (id === 'p08') companionReply(el, id);
  }

  window.ZG_COMPANION = { apply: apply, moodOf: moodOf };
})();
