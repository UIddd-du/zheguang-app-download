/* ============================================================
   情绪形象统一映射（光棱崽 12 态）
   目的：一处维护「标签 / 旧 emoji → 图片」，所有读取点都走这里，
        以后换图只改这一个文件。
   兼容：历史记录里存的是 emoji 字符，仍然能正确对上图。
   ============================================================ */
(function () {
  'use strict';

  var DIR = 'assets/emo/';

  /* 情绪标签 → 文件名 */
  var BY_LABEL = {
    '愉悦': 'joy', '温暖': 'warm', '平静': 'calm', '充实': 'full',
    '普通': 'plain', '低落': 'down', '烦躁': 'grumpy', '焦虑': 'anxious',
    '疲惫': 'tired', '难过': 'sad', '委屈': 'wronged', '麻木': 'numb',
    /* 18 档扩展的六个：复用最接近的形象，靠标签文字区分 */
    '想哭': 'sad', '松口气': 'calm', '快融化': 'tired',
    '无语': 'plain', '被抱住': 'warm', '还好': 'calm'
  };

  /* 旧 emoji 字符 → 文件名（历史数据兼容） */
  var BY_EMOJI = {
    '😊': 'joy', '🥰': 'warm', '😌': 'calm', '💪': 'full',
    '😐': 'plain', '😔': 'down', '😤': 'grumpy', '😰': 'anxious',
    '😩': 'tired', '😢': 'sad', '🥺': 'wronged', '😶': 'numb',
    '🥹': 'sad', '😮‍💨': 'calm', '🫠': 'tired', '😑': 'plain',
    '🤗': 'warm', '🌤': 'calm', '😴': 'tired'
  };

  /* 极淡底色：只做同色系的冷暖/深浅偏移，不做彩虹。
     作用是在 72px 以下靠颜色先分开，弥补五官在小尺寸里的损耗。 */
  var TINT = {
    'joy': '#FFF3D6', 'warm': '#F9DAC2', 'calm': '#E5EBE3', 'full': '#FBE5B4',
    'plain': '#F0ECE1', 'down': '#E1EBF3', 'grumpy': '#F8DAD1', 'anxious': '#FFE7DC',
    'tired': '#E7EAF0', 'sad': '#D7E3F1', 'wronged': '#F8E1E9', 'numb': '#E2E2E6'
  };

  function name(key) {
    if (key === null || key === undefined) return '';
    var k = String(key).trim();
    if (!k) return '';
    return BY_LABEL[k] || BY_EMOJI[k] || '';
  }

  function tint(key) {
    return TINT[name(key)] || '';
  }

  function src(key) {
    var n = name(key);
    return n ? DIR + n + '.png' : '';
  }

  /* 输出一个 <img>；没有对应图时给一个等大的空占位，保证布局不跳 */
  function html(key, px, cls) {
    var size = px || 72;
    var s = src(key);
    if (!s) {
      return '<span class="zg-emo zg-emo-blank" style="width:' + size + 'px;height:' + size + 'px"></span>';
    }
    return '<img class="zg-emo' + (cls ? ' ' + cls : '') + '" src="' + s +
      '" width="' + size + '" height="' + size + '" alt="" draggable="false">';
  }

  /* 记录对象 → 图；优先 label，退到 emoji */
  function of(rec) {
    if (!rec) return '';
    return src(rec.label) || src(rec.emoji);
  }
  function htmlOf(rec, px, cls) {
    var size = px || 72;
    var s = of(rec);
    if (!s) {
      return '<span class="zg-emo zg-emo-blank" style="width:' + size + 'px;height:' + size + 'px"></span>';
    }
    return '<img class="zg-emo' + (cls ? ' ' + cls : '') + '" src="' + s +
      '" width="' + size + '" height="' + size + '" alt="" draggable="false">';
  }

  window.ZG_EMO = {
    DIR: DIR,
    name: name,
    src: src,
    tint: tint,
    html: html,
    of: of,
    htmlOf: htmlOf,
    has: function (key) { return !!name(key); }
  };
})();
