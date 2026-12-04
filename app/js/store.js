/* ============================================================
   折光 · 本机记录数据层
   所有情绪 / 轻记 / 行动都落在 localStorage，不上传。
   对外只暴露 window.ZG_STORE。
   ============================================================ */
(function () {
  'use strict';

  var KEY = 'zg.records.v1';
  var SETTINGS_KEY = 'zg.settings.v1';
  var KIT_KEY = 'zg.kit.v1';
  var ACTION_KEY = 'zg.actions.v1';
  var SCHEMA_KEY = 'zg.schema.v1';
  var KIT_TAGS = ['焦虑', '低落', '烦躁', '疲惫', '通用'];
  var DEFAULT_ACTIONS = ['散步15分钟', '听一首喜欢的歌', '给朋友发消息', '23点前放下手机'];

  /* ============================================================
     数据版本：本地数据的结构版本号。改字段就 +1，并在 MIGRATIONS
     里补一条「从上一版升到这一版」的函数。没有这一步，用户手里的
     旧记录在字段改名后会整条读不出来——而这是「只存本机」的产品
     最不能出的错，因为用户没有云端副本可以重来。
     ============================================================ */
  var SCHEMA = 2;
  /* localStorage 的常见上限是 5MB；实际值各浏览器不同，这里只做水位估算 */
  var LIMIT = 5 * 1024 * 1024;

  function safeParse(raw, fallback) {
    try { return JSON.parse(raw || '') || fallback; } catch (e) { return fallback; }
  }
  function dateKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function shiftDate(days) {
    var d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + days);
    return d;
  }
  function uid() {
    return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function load() {
    var data = safeParse(localStorage.getItem(KEY), null);
    if (!data || !Array.isArray(data.records)) data = { v: SCHEMA, records: [] };
    return data;
  }

  /* ---------------- 写入：失败必须能被听见 ----------------
     原来 6 处 setItem 全是 try/catch 吞错。localStorage 写满时
     「界面说记下了、其实没落盘」，重启就丢——对一个承诺
     「我真实记下你的东西」的产品，这是最不能留的错。
     现在统一走 write()：成功返回 true，失败派发 zg:storage-full，
     由界面给出可见提示并引导导出。 */
  function fire(name, detail) {
    try { window.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (e) {}
  }
  var failedKeys = [];
  function write(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (e) {
      if (failedKeys.indexOf(key) < 0) failedKeys.push(key);
      fire('zg:storage-full', { key: key, reason: (e && e.name) || 'error', quota: usage() });
      return false;
    }
  }

  /* 已用容量：localStorage 按 UTF-16 存，一个字符占两字节 */
  function usage() {
    var chars = 0, keys = 0;
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (!k || k.indexOf('zg.') !== 0) continue;
      chars += (localStorage.getItem(k) || '').length + k.length;
      keys++;
    }
    var bytes = chars * 2;
    return { bytes: bytes, keys: keys, limit: LIMIT, used: Math.min(1, bytes / LIMIT) };
  }

  /* 水位提醒：过 80% / 92% 各提醒一次，每档只提一次，不做弹窗骚扰 */
  var levelWarned = 0, writeTick = 0;
  function checkLevel() {
    if (++writeTick % 8) return;           // 每 8 次写抽样一次，避免每次全量扫描
    var u = usage();
    var stage = u.used >= 0.92 ? 2 : (u.used >= 0.8 ? 1 : 0);
    if (stage > levelWarned) {
      levelWarned = stage;
      fire('zg:storage-near', { used: u.used, stage: stage, bytes: u.bytes });
    }
  }

  function persist(data) {
    if (write(KEY, JSON.stringify(data))) checkLevel();
    return data;
  }

  /* ---------------- 迁移 ---------------- */
  var MIGRATIONS = {
    /* v1 → v2：早期记录只有 ts 没有 date；行动记录早期用单数 name */
    1: function (data) {
      (data.records || []).forEach(function (r) {
        if (!r.date && r.ts) r.date = dateKey(new Date(r.ts));
        if (r.type === 'action' && !Array.isArray(r.names)) r.names = r.name ? [r.name] : [];
        delete r.name;
      });
      return data;
    }
  };

  function migrate() {
    var rec = safeParse(localStorage.getItem(SCHEMA_KEY), null);
    var from = (rec && Number(rec.v)) || 1;
    if (from >= SCHEMA) return { from: from, to: from, ran: 0 };
    var data = load();
    var ran = 0;
    for (var v = from; v < SCHEMA; v++) {
      if (typeof MIGRATIONS[v] === 'function') { data = MIGRATIONS[v](data) || data; ran++; }
    }
    data.v = SCHEMA;
    write(KEY, JSON.stringify(data));
    write(SCHEMA_KEY, JSON.stringify({ v: SCHEMA, at: Date.now() }));
    return { from: from, to: SCHEMA, ran: ran };
  }

  function add(entry) {
    var data = load();
    entry.id = entry.id || uid();
    entry.ts = entry.ts || Date.now();
    entry.date = entry.date || dateKey(new Date(entry.ts));
    data.records.push(entry);
    persist(data);
    return entry;
  }

  /* 行动打卡可能反复点完成：同日同内容只留一条 */
  function addUnique(entry) {
    var data = load();
    var sig = entry.date + '|' + entry.type + '|' + (entry.names || []).join(',');
    var hit = data.records.some(function (r) {
      return r.date + '|' + r.type + '|' + (r.names || []).join(',') === sig;
    });
    if (hit) return null;
    return add(entry);
  }

  /* 极速记录：先存情绪，再补活动标签，合并回同一条 */
  function update(id, patch) {
    var data = load();
    for (var i = 0; i < data.records.length; i++) {
      if (data.records[i].id === id) {
        Object.keys(patch || {}).forEach(function (k) { data.records[i][k] = patch[k]; });
        persist(data);
        return data.records[i];
      }
    }
    return null;
  }

  function list() {
    return load().records.slice().sort(function (a, b) { return b.ts - a.ts; });
  }

  function clear() {
    var removed = [];
    for (var i = localStorage.length - 1; i >= 0; i--) {
      var k = localStorage.key(i);
      if (k && k.indexOf('zg.') === 0) { removed.push(k); localStorage.removeItem(k); }
    }
    return removed.length;
  }

  function exportJSON() {
    /* 备份里带上结构版本：导入时按它决定要不要迁移，而不是假设备份总是最新格式 */
    var payload = {
      app: '折光',
      version: SCHEMA,
      exportedAt: new Date().toISOString(),
      count: load().records.length,
      data: {}
    };
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf('zg.') === 0) {
        try { payload.data[k] = JSON.parse(localStorage.getItem(k)); }
        catch (e) { payload.data[k] = localStorage.getItem(k); }
      }
    }
    return JSON.stringify(payload, null, 2);
  }

  function download() {
    var blob = new Blob([exportJSON()], { type: 'application/json;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '折光-我的记录-' + dateKey() + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* 读回导出的 JSON。只认 zg. 开头的键，不覆盖别的东西。
     返回值 = 实际写入的键数量；文件不对就抛错，由调用方给提示。
     写入走 write()：读备份也可能撑爆配额，不能装作成功。
     备份版本比当前低时，落盘后立刻迁移一次——不做这步，用户从旧机器
     搬回来的记录会在新版本里缺字段。 */
  function importJSON(text) {
    var payload;
    try { payload = JSON.parse(text); } catch (e) { throw new Error('bad-json'); }
    if (!payload || typeof payload !== 'object' || !payload.data || typeof payload.data !== 'object') {
      throw new Error('not-zheguang');
    }
    var n = 0, lost = 0;
    Object.keys(payload.data).forEach(function (k) {
      if (k.indexOf('zg.') !== 0) return;
      if (k === SCHEMA_KEY) return;                 // 版本键最后按备份声明重写，不能沿用文件里的旧值
      var v = payload.data[k];
      if (write(k, typeof v === 'string' ? v : JSON.stringify(v))) n++; else lost++;
    });
    if (!n) throw new Error('write-failed');
    if (lost) fire('zg:storage-full', { key: 'import', reason: 'partial' });

    var from = Number(payload.version) || 1;
    write(SCHEMA_KEY, JSON.stringify({ v: Math.max(1, Math.min(SCHEMA, from)), at: Date.now() }));
    var m = migrate();
    lastImport = { keys: n, lost: lost, from: m.from, to: m.to, migrated: m.ran };
    return n;
  }
  var lastImport = null;

  /* ============================================================
     情绪 → 天气 / 光棱崽四态：全 App 唯一映射表
     走势 / 周报 / 地图 / 年度日历 / 致谢页 / 首页都读这里，
     保证同一条记录在所有页面得到一致的天气与表情。
     三档天气：sun 晴 / cloud 阴 / rain 雨；四态：happy/calm/low/sleep。
     ============================================================ */
  var EMOTION_MAP = [
    /* 正向 · 晴 · happy */
    { re: /愉悦|温暖|充实|开心|兴奋|满足|被理解|高兴|欣喜|值得|松了|好多了|惬意|踏实|安心|放松|自豪|感动|喜欢/, sun: 'happy' },
    /* 中性 · 阴 · calm */
    { re: /平静|普通|麻木|安稳|日常|还好|一般|淡淡|安静|平和|舒缓|松弛/, cloud: 'calm' },
    /* 低能量 · 雨 · low */
    { re: /低落|疲惫|难过|委屈|无力|累|丧|闷|焦虑|烦躁|紧张|慌|压力|绷|失望|生气|愤怒|孤独|孤单|难过|挫败|不安|害怕|担心|内疚|嫉妒|厌烦|困扰|纠结|失眠/, rain: 'low' },
    /* 困倦 · 雨 · sleep */
    { re: /困|睡|疲惫至极|精疲力竭|熬|深夜/, rain: 'sleep' }
  ];
  function classify(label, text) {
    /* 用户亲手选的情绪标签优先：文字里的语气词（如「还好」）不该推翻它。
       只用 label 匹配不到时，才退回到 text。全 App 共读此表，一处改全站一致。 */
    function hit(s) {
      if (!s) return null;
      for (var i = 0; i < EMOTION_MAP.length; i++) {
        if (EMOTION_MAP[i].re.test(s)) return EMOTION_MAP[i];
      }
      return null;
    }
    var e = hit((label || '').trim()) || hit((text || '').trim());
    if (e) {
      var mood = e.sun || e.cloud || e.rain;
      var kind = e.sun ? 'sun' : (e.cloud ? 'cloud' : 'rain');
      var icon = kind === 'sun' ? '☀️' : (kind === 'cloud' ? '🌥' : '🌧');
      return { kind: kind, icon: icon, mood: mood };
    }
    return { kind: 'cloud', icon: '🌥', mood: 'calm' };
  }
  function weatherOf(label, text) {
    var c = classify(label, text);
    return { icon: c.icon, kind: c.kind };
  }

  function stats() {
    var rs = list();
    var days = {}, moods = {}, actions = {}, notes = [];
    rs.forEach(function (r) {
      days[r.date] = 1;
      if (r.type === 'mood' && r.label) moods[r.label] = (moods[r.label] || 0) + 1;
      if (r.type === 'action') (r.names || []).forEach(function (n) { actions[n] = (actions[n] || 0) + 1; });
      if (r.text) notes.push(r.text);
    });
    var moodTop = Object.keys(moods).sort(function (a, b) { return moods[b] - moods[a]; });
    var actionTop = Object.keys(actions).sort(function (a, b) { return actions[b] - actions[a]; });
    return {
      total: rs.length,
      dayCount: Object.keys(days).length,
      firstDate: rs.length ? rs[rs.length - 1].date : null,
      moodTop: moodTop,
      actionTop: actionTop,
      moods: moods,
      actions: actions,
      notes: notes,
      todayCount: rs.filter(function (r) { return r.date === dateKey(); }).length
    };
  }

  function lastNDays(n) {
    var out = [];
    for (var i = n - 1; i >= 0; i--) {
      var d = shiftDate(-i), key = dateKey(d);
      var items = list().filter(function (r) { return r.date === key; });
      var mood = null;
      for (var j = 0; j < items.length; j++) {
        if (items[j].type === 'mood') { mood = items[j]; break; }
      }
      out.push({
        date: key,
        day: d.getDate(),
        weekday: ['日', '一', '二', '三', '四', '五', '六'][d.getDay()],
        items: items,
        mood: mood,
        weather: mood ? weatherOf(mood.label, mood.text) : null
      });
    }
    return out;
  }

  function settings() {
    return safeParse(localStorage.getItem(SETTINGS_KEY), {});
  }
  function saveSettings(patch) {
    var s = settings();
    Object.keys(patch || {}).forEach(function (k) { s[k] = patch[k]; });
    write(SETTINGS_KEY, JSON.stringify(s));
    return s;
  }

  /* ============================================================
     行动清单：用户想做的「小事」。只存名字，不预置假完成记录。
     完成与否另由 zg.records.v1 里 type:'action' 的记录决定。
     ============================================================ */
  function actionLoad() {
    var d = safeParse(localStorage.getItem(ACTION_KEY), null);
    if (!d || !Array.isArray(d.names)) return { v: 1, names: DEFAULT_ACTIONS.slice() };
    return d;
  }
  function actionList() {
    return actionLoad().names.slice();
  }
  function actionAdd(name) {
    name = (name || '').trim();
    if (!name) return false;
    var d = actionLoad();
    if (d.names.indexOf(name) > -1) return false;
    d.names.push(name);
    return write(ACTION_KEY, JSON.stringify(d));
  }
  function actionRemove(name) {
    var d = actionLoad();
    var i = d.names.indexOf(name);
    if (i < 0) return false;
    d.names.splice(i, 1);
    write(ACTION_KEY, JSON.stringify(d));
    return true;
  }
  /* 今日勾选 = 落一条真实的 type:'action' 记录；取消勾选 = 从今天的记录里摘掉。
     首页那张「今日行动」卡片的勾选不再只是 CSS 状态：离开再回来重绘时，
     勾没勾、旁边写「今天做过」还是「还没记过」，都由这份记录说话，不会互相打架。 */
  function actionMarkedToday(name, date) {
    var day = date || dateKey();
    var rs = load().records;
    for (var i = 0; i < rs.length; i++) {
      if (rs[i].type === 'action' && rs[i].date === day && (rs[i].names || []).indexOf(name) > -1) return true;
    }
    return false;
  }
  function actionMark(name, date) {
    name = (name || '').trim();
    if (!name) return null;
    if (actionMarkedToday(name, date)) return null;
    return add({ type: 'action', names: [name], date: date || dateKey(), source: 'home' });
  }
  function actionUnmark(name, date) {
    name = (name || '').trim();
    var day = date || dateKey();
    var data = load();
    var changed = false;
    for (var i = data.records.length - 1; i >= 0; i--) {
      var r = data.records[i];
      if (r.type !== 'action' || r.date !== day) continue;
      var idx = (r.names || []).indexOf(name);
      if (idx < 0) continue;
      r.names.splice(idx, 1);
      changed = true;
      if (!r.names.length) data.records.splice(i, 1);
    }
    if (changed) persist(data);
    return changed;
  }
  /* 某行动最近一次完成日期（YYYY-MM-DD），没有则 null。records 已按 ts 倒序 */
  function actionLast(name) {
    var rs = list();
    for (var i = 0; i < rs.length; i++) {
      if (rs[i].type === 'action' && (rs[i].names || []).indexOf(name) > -1) return rs[i].date;
    }
    return null;
  }
  /* 相对今天的天数差；无效日期返回 null */
  function daysAgo(date) {
    if (!date) return null;
    var a = new Date(date + 'T12:00:00'), b = new Date(dateKey() + 'T12:00:00');
    if (isNaN(a.getTime())) return null;
    return Math.round((b - a) / 86400000);
  }

  /* ============================================================
     情绪急救箱：只放用户自己收进来 / 写下来的方法，绝不预置假内容。
     每条：{ id, title, detail, tag, source, ts, lastUsed, useful }
     来源 source = 'chat'（棱的回应）/ 'self'（自己写的）
     ============================================================ */
  function kitLoad() {
    var d = safeParse(localStorage.getItem(KIT_KEY), null);
    if (!d || !Array.isArray(d.items)) d = { v: 1, items: [] };
    return d;
  }
  function kitPersist(d) {
    write(KIT_KEY, JSON.stringify(d));
    return d;
  }
  function kitList() {
    return kitLoad().items.slice().sort(function (a, b) { return (b.lastUsed || b.ts) - (a.lastUsed || a.ts); });
  }
  function kitAdd(entry) {
    var d = kitLoad();
    var item = {
      id: 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      title: String(entry.title || '').slice(0, 40) || '一个对我有用的方法',
      detail: String(entry.detail || '').slice(0, 300),
      tag: KIT_TAGS.indexOf(entry.tag) > -1 ? entry.tag : '焦虑',
      source: entry.source === 'chat' ? 'chat' : 'self',
      ts: Date.now(),
      lastUsed: 0,
      useful: 0
    };
    d.items.push(item);
    kitPersist(d);
    return item;
  }
  function kitUpdate(id, patch) {
    var d = kitLoad();
    for (var i = 0; i < d.items.length; i++) {
      if (d.items[i].id === id) {
        Object.keys(patch || {}).forEach(function (k) { d.items[i][k] = patch[k]; });
        kitPersist(d);
        return d.items[i];
      }
    }
    return null;
  }
  function kitRemove(id) {
    var d = kitLoad();
    d.items = d.items.filter(function (x) { return x.id !== id; });
    kitPersist(d);
    return d.items;
  }
  function kitUseful(id) {
    var d = kitLoad();
    for (var i = 0; i < d.items.length; i++) {
      if (d.items[i].id === id) {
        d.items[i].useful = (d.items[i].useful || 0) + 1;
        d.items[i].lastUsed = Date.now();
        kitPersist(d);
        return d.items[i];
      }
    }
    return null;
  }
  function kitHas(text) {
    var t = String(text || '').trim().slice(0, 60);
    if (!t) return false;
    return kitLoad().items.some(function (x) { return (x.detail || '').slice(0, 60) === t; });
  }

  /* 启动即迁移：必须早于任何页面读数据，否则页面会先拿到旧结构 */
  var bootMigration = { from: SCHEMA, to: SCHEMA, ran: 0 };
  try { bootMigration = migrate(); } catch (e) {}

  window.ZG_STORE = {
    add: add,
    addUnique: addUnique,
    update: update,
    list: list,
    stats: stats,
    lastNDays: lastNDays,
    weatherOf: weatherOf,
    classify: classify,
    settings: settings,
    saveSettings: saveSettings,
    actionList: actionList,
    actionAdd: actionAdd,
    actionRemove: actionRemove,
    actionMark: actionMark,
    actionUnmark: actionUnmark,
    actionLast: actionLast,
    daysAgo: daysAgo,
    kitList: kitList,
    kitAdd: kitAdd,
    kitUpdate: kitUpdate,
    kitRemove: kitRemove,
    kitUseful: kitUseful,
    kitHas: kitHas,
    exportJSON: exportJSON,
    importJSON: importJSON,
    download: download,
    clear: clear,
    dateKey: dateKey,
    /* 容量与版本：设置页 / 存储失败提示会用 */
    usage: usage,
    migrate: migrate,
    schema: function () { return { v: SCHEMA, boot: bootMigration }; },
    lastImport: function () { return lastImport; }
  };
})();
