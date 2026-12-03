/* ============================================================
   折光 App · 棱的本地记忆
   只记对方主动说过的人、事、偏好；不评分、不画像、不上传。
   存 localStorage，键名以 zg. 开头，自动纳入导出/清除。
   ============================================================ */
(function () {
  'use strict';

  var KEY = 'zg.memory.v1';
  var MAX = 40;           // 最多记 40 条，够用又不会变成监控
  var REL = '(?:妈|妈妈|爸|爸爸|老婆|老公|女友|男友|对象|朋友|同事|同学|室友|老板|领导|老师|姐|哥|妹|弟|猫|狗|孩子|儿子|女儿)';
  var NAME = '[\\u4e00-\\u9fa5]{1,4}';

  function load() {
    try {
      var a = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }
  function save(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX))); } catch (e) {}
  }
  function now() { return Date.now(); }

  /* 从一句话里抽取值得记的事。宁可漏，不可乱记。 */
  function extract(text) {
    var t = String(text || '').trim();
    if (!t || t.length > 120) return [];
    var out = [];

    function add(s, tag) {
      s = String(s || '').trim().replace(/[。！？!?，,]$/, '');
      if (s.length < 3 || s.length > 40) return;
      out.push({ id: String(now()) + '-' + Math.random().toString(36).slice(2, 6),
                 text: s, tag: tag || '事', ts: now(), hits: 0 });
    }

    /* 明确的自述："我妈最近身体不好" / "我养了只猫叫团子" */
    var m = t.match(new RegExp('(我' + REL + '[^，。！？!?]{2,28})'));
    if (m) add(m[1], '人');
    m = t.match(new RegExp('(我(?:养了|有只|买了|捡了)只?[^，。！？!?]{1,20})'));
    if (m) add(m[1], '事');

    /* 称呼+名字："同事小李" "朋友阿哲" */
    m = t.match(new RegExp('(' + REL + NAME + '(?:说|做|是|叫)[^，。！？!?]{0,24})'));
    if (m) add(m[1], '人');

    /* 偏好："我最喜欢xx" "我讨厌xx" "我在xx上班" */
    m = t.match(new RegExp('(我(?:最喜欢|喜欢|讨厌|怕|在|做|住|从事)[^，。！？!?]{2,26})'));
    if (m) add(m[1], '偏好');

    /* 去重：和已有条目高度相似就不再记 */
    var have = load();
    return out.filter(function (n) {
      return !have.some(function (o) {
        return o.text === n.text || (o.text.length > 6 && n.text.indexOf(o.text) > -1);
      });
    });
  }

  function remember(text) {
    var got = extract(text);
    if (!got.length) return [];
    var list = load().concat(got);
    save(list);
    return got;
  }

  /* 依当前话题挑相关记忆：只挑 1–2 条，相关才带，不硬塞 */
  function recall(text, limit) {
    var list = load();
    if (!list.length) return [];
    var t = String(text || '');
    var scored = list.map(function (n) {
      var s = 0;
      /* 逐字比对关键词，命中一个字给一点分，够粗糙但够用 */
      var chars = n.text.replace(REL, '').split('');
      chars.forEach(function (c) {
        if (/[\u4e00-\u9fa5]/.test(c) && t.indexOf(c) > -1) s++;
      });
      return { n: n, s: s };
    }).filter(function (x) { return x.s >= 2; });
    scored.sort(function (a, b) { return b.s - a.s || b.n.ts - a.n.ts; });
    var pick = scored.slice(0, limit || 2).map(function (x) { return x.n; });
    if (pick.length) {
      /* 记下被提起的次数，用于"排序"，不是给对方打分 */
      var byId = {};
      pick.forEach(function (n) { byId[n.id] = 1; });
      save(list.map(function (n) { return byId[n.id] ? Object.assign({}, n, { hits: (n.hits || 0) + 1 }) : n; }));
    }
    return pick;
  }

  /* 给提示词用的一段话；没记忆就返回空串，不打扰模型 */
  function context(text) {
    var items = recall(text, 2);
    if (!items.length) return '';
    return items.map(function (n) { return '- ' + n.text; }).join('\n');
  }

  function all() { return load(); }
  function remove(id) { save(load().filter(function (n) { return n.id !== id; })); }
  function clear() { try { localStorage.removeItem(KEY); } catch (e) {} }

  window.ZG_MEMORY = {
    context: context,
    remember: remember,
    all: all,
    remove: remove,
    clear: clear,
    extract: extract
  };
})();
