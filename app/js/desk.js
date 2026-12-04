/* ============================================================
   折光 · 首页桌面层 desk.js
   把首页从「一列卡片」改成「一张能翻的桌子」：
   第一页是今天（记一笔 / 需要什么 / 棱的洞察），
   第二页是这周（7 天天气 + 最近记录），左右滑动或用小点切换。
   只做容器与手势，不碰原有渲染与落库逻辑；
   两页都用真实记录，没有一条假数据。
   ============================================================ */
(function () {
  'use strict';
  var S = window.ZG_STORE;
  if (!S) return;

  function q(root, sel) { return root.querySelector(sel); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function node(html) { var d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; }

  /* 这周：本周一到周日 7 格 + 真记录摘要 */
  function weekHTML() {
    /* 与 p14 的七点同口径：固定周一到周日，今天之后的格子只是占位 */
    var days = window.ZG_WEEK ? window.ZG_WEEK() : S.lastNDays(7);
    var rs = S.list().filter(function (r) { return r.date >= days[0].date; });
    var moodCount = {}, dayCount = 0, texts = [];
    rs.forEach(function (r) {
      if (r.type === 'mood' && r.label) moodCount[r.label] = (moodCount[r.label] || 0) + 1;
      if (r.text) texts.push(r.text);
    });
    days.forEach(function (d) { if (d.items.length) dayCount++; });
    var top = Object.keys(moodCount).sort(function (a, b) { return moodCount[b] - moodCount[a]; })[0];

    var cells = days.map(function (d) {
      var ic = d.weather ? d.weather.icon : '·';
      var on = d.items.length ? ' on' : '';
      var fut = d.future ? ' future' : '';
      return '<div class="desk-day' + on + fut + '">' +
        '<span class="desk-day-ic">' + ic + '</span>' +
        '<span class="desk-day-w">' + d.weekday + '</span></div>';
    }).join('');

    var recent = S.list().slice(0, 3).map(function (r) {
      var t = r.type === 'mood' ? (r.label || '一个时刻')
        : ((r.names || []).join('、') || '做了一件小事');
      var w = r.type === 'mood' ? S.weatherOf(r.label, r.text) : null;
      var line = (r.text || '').trim().replace(/\s+/g, ' ').slice(0, 22);
      return '<div class="desk-row">' +
        '<span class="desk-row-ic">' + (w ? w.icon : '✿') + '</span>' +
        '<span class="desk-row-t">' + esc(t) + '</span>' +
        '<span class="desk-row-x">' + esc(line) + '</span></div>';
    }).join('');

    if (!rs.length) {
      return '<div class="desk-in">' +
        '<div class="desk-sheet">' +
        '<div class="desk-h"><span>这周</span><span class="desk-back" data-desk-back>回到今天 ›</span></div>' +
        '<div class="desk-strip">' + cells + '</div>' +
        '<div class="desk-empty">这一周还没有记下什么。<br>空着也没关系，翻回左边随时可以记。</div>' +
        '</div></div>';
    }

    return '<div class="desk-in">' +
      '<div class="desk-sheet">' +
      '<div class="desk-h"><span>这周</span><span class="desk-back" data-desk-back>回到今天 ›</span></div>' +
      '<div class="desk-strip">' + cells + '</div>' +
      '<div class="desk-sum">' +
        '记了 <b>' + dayCount + '</b> 天' +
        (top ? '　·　出现最多的是「<b>' + esc(top) + '</b>」' : '') +
      '</div>' +
      (recent ? '<div class="desk-sub">最近留下的</div>' + recent : '') +
      '<div class="desk-links">' +
        '<span class="desk-link" data-go="p17">看完整报告 →</span>' +
        '<span class="desk-link" data-go="p19">情绪走势 →</span>' +
      '</div>' +
      '</div></div>';
  }

  function apply(el, id) {
    if (id !== 'p08') return;
    if (q(el, '.desk-week')) return;

    var sc = q(el, 'div[style*="overflow-y:auto"]');
    if (!sc) return;
    var sr = el.getBoundingClientRect();
    var r = sc.getBoundingClientRect();
    if (!r.width || !r.height) return;

    var pane = node('<div class="desk-week" data-desk-week>' + weekHTML() + '</div>');
    pane.style.left = (r.left - sr.left) + 'px';
    pane.style.top = (r.top - sr.top) + 'px';
    pane.style.width = r.width + 'px';
    pane.style.height = r.height + 'px';
    el.appendChild(pane);

    /* 第一页的入口放进「记一笔」卡片标题行：不挡内容，也不靠隐藏手势 */
    var h = q(el, '.cp-quick .cp-quick-h');
    var tip = node('<span class="desk-tip" data-desk-tip>这周 ›</span>');
    if (h) h.appendChild(tip);
    else sc.appendChild(tip);

    var open = false;
    function show(v) {
      open = v;
      pane.classList.toggle('on', v);
      tip.textContent = v ? '回到今天 ›' : '这周 ›';
    }

    pane.addEventListener('click', function (e) {
      if (e.target.closest('[data-desk-back]')) { e.preventDefault(); show(false); }
    });
    tip.addEventListener('click', function () { show(!open); });

    /* 手势：横向位移明显大于纵向才翻页，避免和纵向滚动打架 */
    var sx = 0, sy = 0, tracking = false;
    el.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) { tracking = false; return; }
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; tracking = true;
    }, { passive: true });
    el.addEventListener('touchend', function (e) {
      if (!tracking) return;
      tracking = false;
      var t = e.changedTouches[0];
      var dx = t.clientX - sx, dy = t.clientY - sy;
      if (Math.abs(dx) < 46 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      show(dx < 0);
    }, { passive: true });

    /* 手指刚落在提示条上时别让它翻两次 */
    tip.addEventListener('touchstart', function (e) { e.stopPropagation(); }, { passive: true });
  }

  window.ZG_DESK = { apply: apply };
})();
