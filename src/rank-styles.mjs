// 段位的三種名稱版本：標準版配星星，另外兩版五顆星改叫五個小境界（討論紀錄_269）；三個版本的圖示同一套底色（299）。
// path 是修真與煉體版首頁固定的標題，境界寫在下一行。
export const RANK_STYLES = {
  standard: { label: '標準版', ranks: ['入門', '初階', '中階', '高階', '菁英', '競技選手', '頂尖選手', '世界頂尖'] },
  cultivation: { label: '玄幻修真版', path: '逆天改命', ranks: ['煉氣', '築基', '金丹', '元嬰', '化神', '飛昇', '合道', '超脫'], stages: [
    ['感氣', '引氣', '聚氣', '凝元', '周天'], ['化液', '開海', '鑄臺', '固元', '道基'],
    ['凝丹', '化虛', '凝實', '探玄', '碎丹'], ['凝煞', '煉罡', '靈動', '幻寂', '純陽'],
    ['凝神', '分神', '通神', '煉虛', '返虛'], ['玉璞', '渡劫', '羽化', '登仙', '破界'],
    ['悟道', '問道', '融道', '證道', '道成'], ['斬緣', '無我', '無量', '不朽', '永恆'],
  ] },
  body: { label: '煉體成聖版', path: '淬骨鍛肌', ranks: ['易筋', '鍛骨', '淬體', '煉神', '凡蛻', '入聖', '武神', '超脫'], stages: [
    ['開脈', '吐濁', '納清', '錘鍛', '生威'], ['鳴玉', '錚金', '雷音', '虎嘯', '龍吟'],
    ['沐露', '引雷', '燃血', '映日', '凝華'], ['抱元', '守一', '凝意', '通明', '盛神'],
    ['望霞', '天罡', '萬化', '神藏', '涅槃'], ['叩闕', '抱樸', '和光', '明道', '照世'],
    ['神火', '鎮嶽', '撼天', '獨尊', '不滅'], ['破界', '無極', '萬劫', '歸真', '唯我'],
  ] },
};
export const styleOf = name => Object.hasOwn(RANK_STYLES, name ?? '') ? name : 'standard';
export const rankName = (style, rank) => RANK_STYLES[style].ranks[rank - 1];
export const stageName = (style, rank, star) => RANK_STYLES[style].stages?.[rank - 1][star - 1];

const f = d => `<path class="f" d="${d}"/>`, s = (d, w = 3.4) => `<path class="s" d="${d}" stroke-width="${w}"/>`, c = (x, y, r, k = 'f', w = 3.4) => `<circle class="${k}" cx="${x}" cy="${y}" r="${r}"${k === 's' ? ` stroke-width="${w}"` : ''}/>`;
const burst = (n, a, b, w = 3) => Array.from({ length: n }, (_, i) => { const t = i * 2 * Math.PI / n - Math.PI / 2, p = r => `${(32 + r * Math.cos(t)).toFixed(1)} ${(32 + r * Math.sin(t)).toFixed(1)}`; return s(`M${p(a)}L${p(b)}`, w); }).join('');
const sitting = (y = 0) => c(32, 21 + y, 5.6) + f(`M32 ${28 + y}c6 0 8.5 4 9.5 9l6 5.5c2.6 2.6 1 6-2.6 6H19.1c-3.6 0-5.2-3.4-2.6-6l6-5.5c1-5 3.5-9 9.5-9z`);
const round = value => +value.toFixed(2);
// 龍骨的一節脊椎：k 是大小。
const spine = (y, k) => f(`M${round(32 - 5 * k)} ${y}h${round(10 * k)}l${round(7 * k)} ${round(-2 * k)}c${round(3 * k)} 0 ${round(3 * k)} ${round(4 * k)} 0 ${round(5 * k)}l${round(-6 * k)} ${round(2 * k)}v${round(2 * k)}h${round(-12 * k)}v${round(-2 * k)}l${round(-6 * k)} ${round(-2 * k)}c${round(-3 * k)} ${-k} ${round(-3 * k)} ${round(-5 * k)} 0 ${round(-5 * k)}z`);
const ICONS = {
  cultivation: [
    s('M22 48c-6-6 5-10 0-16s4-10 1-16') + s('M33 50c-6-7 6-11 0-18s5-11 1-18') + s('M44 48c-6-6 5-10 0-16s4-10 1-16'),
    f('M25 17h14l3 8H22z') + f('M19 28h26l3.5 8h-33z') + f('M12.5 39h39l4 9h-47z'),
    c(32, 32, 12) + `<path class="cutline" d="M25 31a7.5 7.5 0 0 1 6-6"/>` + s('M14.5 25a19 19 0 0 1 10-10M49.5 39a19 19 0 0 1-10 10M14.5 39a19 19 0 0 0 10 10M49.5 25a19 19 0 0 0-10-10', 3),
    sitting() + s('M17 29a17 17 0 0 1 30 0', 2.6),
    f('M32 11c4 8 11 12 11 22a11 11 0 0 1-22 0c0-10 7-14 11-22z') + `<path class="cut" d="M32 25c3 4 5.5 6 5.5 10a5.5 5.5 0 0 1-11 0c0-4 2.5-6 5.5-10z"/>` + s('M14 47c10 7 26 7 36 0', 3),
    s('M32 36V12M23 20l9-9 9 9', 4.4) + s('M20 32v-5M44 32v-5', 3.2) + f('M14 54a5.5 5.5 0 0 1 1-10.9 8 8 0 0 1 14 1 7 7 0 0 1 12-1 6 6 0 0 1 9 5 3.5 3.5 0 0 1-1 5.9z'),
    c(32, 32, 19, 's', 3) + f('M32 13a19 19 0 0 1 0 38 9.5 9.5 0 0 1 0-19 9.5 9.5 0 0 0 0-19z') + c(32, 22.5, 3) + `<circle class="cut" cx="32" cy="41.5" r="3"/>`,
    s('M32 32c-4-6-7-9-11-9a9 9 0 0 0 0 18c4 0 7-3 11-9s7-9 11-9a9 9 0 0 1 0 18c-4 0-7-3-11-9z', 4.2) + s('M18 15a22 22 0 0 1 28 0M18 49a22 22 0 0 0 28 0', 2.6) + c(32, 9, 2.4) + c(32, 55, 2.4),
  ],
  body: [
    f('M17 24a4 4 0 0 1 7.5-2 4 4 0 0 1 7.5-2 4 4 0 0 1 7.5 1.5A4 4 0 0 1 47 25v12c0 6-3 8-4 10v6H23v-6c-3-3-6-6-6-11z') + `<path class="cutline" d="M24.5 22v9M32 20v11M39.5 21.5V31M17.5 32.5H36a3.5 3.5 0 0 1 0 7h-8"/>`,
    [[10, .72], [18.5, .85], [28, 1], [38, 1], [48, .82]].map(([y, k]) => spine(y, k)).join(''),
    f('M33 10c2 9 13 13 13 26a14 14 0 0 1-28 0c0-6 3-9 5-13 1 4 3 6 5 6 2-6 1-12 5-19z') + `<path class="cut" d="M32 35c1 4 5 5 5 9a5 5 0 0 1-10 0c0-4 4-5 5-9z"/>`,
    s('M10 34c12-17 32-17 44 0-12 15-32 15-44 0z') + c(32, 33, 7.5) + s('M32 9v6M18 12l3 5.5M46 12l-3 5.5', 3),
    f('M31 30C27 17 17 11 11 14c-3 2 0 17 9 19-6 1-8 7-5 12 4 6 13 3 16-8z') + f('M33 30c4-13 14-19 20-16 3 2 0 17-9 19 6 1 8 7 5 12-4 6-13 3-16-8z') + s('M32 26v24M32 26c-1-5-3-8-6-10M32 26c1-5 3-8 6-10', 2.6),
    c(32, 22, 14, 's', 2.6) + sitting(1),
    `<g transform="rotate(38 32 32)">${f('M30.3 20h3.4v40h-3.4z') + f('M32 1l5 12-3 8h-4l-3-8z') + f('M35 21c9 1 12-3 13-9 5 9 2 20-6 22-1-5-3-7-7-8z') + f('M29 21c-9 1-12-3-13-9-5 9-2 20 6 22 1-5 3-7 7-8z') + f('M27 39h10v3H27z')}</g>`,
    burst(12, 20, 25) + s('M26 46.5A16 16 0 1 1 41 45', 3.4) + f('M32 19l3.5 9.5L45 32l-9.5 3.5L32 45l-3.5-9.5L19 32l9.5-3.5z'),
  ],
};
// 標準版的小槓鈴：逐階變重，菁英起兩端往下彎。
// plates 是一邊的槓片高度（由內到外）、width 槓片厚度、angle 下彎角度、inner 中間槓身的一半長、scale 在圓裡的大小。
const LIFTS = [
  { plates: [15], width: 6, angle: 0, inner: 13, scale: .82 }, { plates: [23], width: 7, angle: 0, inner: 13, scale: .82 },
  { plates: [31], width: 8, angle: 0, inner: 12.5, scale: .82 }, { plates: [33, 22], width: 7.5, angle: 0, inner: 11, scale: .8 },
  { plates: [34, 25], width: 7.8, angle: 10, inner: 11, scale: .8 }, { plates: [35, 30], width: 8.6, angle: 17, inner: 10.5, scale: .78 },
  { plates: [36, 33, 23], width: 6.8, angle: 22, inner: 10, scale: .73 }, { plates: [37, 36, 29], width: 7.4, angle: 29, inner: 9.5, scale: .69 },
];
const GAP = 1.3;
function liftGlyph({ plates, width, angle, inner, scale }) {
  const turn = angle * Math.PI / 180, length = plates.length * (width + GAP) + 3.4, drop = inner * Math.tan(turn) / 2;
  const middle = 32 - drop - length * .45 * Math.sin(turn), y = round(middle + drop), edge = round(32 - 32 * scale);
  const side = `<g transform="translate(${32 + inner} ${y}) rotate(${angle})">${s(`M0 0H${round(length)}`, 4.4)}${plates.map((height, index) => `<rect class="f" x="${round(index * (width + GAP))}" y="${-height / 2}" width="${width}" height="${height}" rx="2.6"/>`).join('')}</g>`;
  return `<g transform="translate(${edge} ${round(edge + (angle ? 1.4 : 0))}) scale(${scale})">${s(`M${32 - inner} ${y}Q32 ${round(middle - drop)} ${32 + inner} ${y}`, 4.4)}${side}<g transform="matrix(-1 0 0 1 64 0)">${side}</g></g>`;
}
// 最高階外框的虹色：用小弧段接成一圈，同一頁重複出現也不會有漸層 id 相撞的問題。
const RAINBOW = [[255, 107, 107], [255, 179, 71], [250, 224, 94], [104, 211, 145], [77, 182, 232], [129, 120, 240], [226, 116, 214]], ARCS = 56;
const rainbow = Array.from({ length: ARCS }, (_, index) => {
  const at = index / ARCS * RAINBOW.length, from = RAINBOW[Math.floor(at)], to = RAINBOW[(Math.floor(at) + 1) % RAINBOW.length];
  const point = step => { const turn = step / ARCS * 2 * Math.PI; return `${round(32 + 29.9 * Math.sin(turn))} ${round(32 - 29.9 * Math.cos(turn))}`; };
  return `<path fill="none" stroke="rgb(${from.map((value, part) => Math.round(value + (to[part] - value) * (at % 1)))})" stroke-width="3.6" d="M${point(index)}A29.9 29.9 0 0 1 ${point(index + 1.25)}"/>`;
}).join('');
export function rankIcon(style, rank, className = '') {
  // 0 是還沒進第一階的新手，只有一支空槓。
  const glyph = style === 'standard' ? liftGlyph(LIFTS[rank - 1] ?? { plates: [], width: 8, angle: 0, inner: 22, scale: .82 }) : `<g transform="translate(5.8 5.8) scale(.82)">${ICONS[style][rank - 1]}</g>`;
  return `<svg class="rank-icon rank-icon-${rank} ${className}" viewBox="0 0 64 64" aria-hidden="true"><circle class="disc" cx="32" cy="32" r="30.5"/>${rank === RANK_STYLES[style].ranks.length ? rainbow : ''}${glyph}</svg>`;
}

// 首頁名稱下一行的五格圖案：標準版星星、修真版太極、煉體版拳頭。
// 同一個 24×24 的框裡，實心圓比星星顯得大，所以太極畫小一點，看起來才會一樣大。
const MARKS = {
  standard: '<path d="M12 .8l3.3 7.4 8 .8-6 5.4 1.7 7.9-7-4.1-7 4.1 1.7-7.9-6-5.4 8-.8z"/>',
  cultivation: '<g transform="translate(1.1 1.1) scale(.91)"><path fill-rule="evenodd" d="M12 1a11 11 0 1 1 0 22 11 11 0 0 1 0-22zm0 1.9a9.1 9.1 0 0 0 0 18.2 4.55 4.55 0 0 1 0-9.1 4.55 4.55 0 0 0 0-9.1zm0 12.1a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2z"/><circle cx="12" cy="7.4" r="1.6"/></g>',
  body: '<g transform="translate(-6.9 -9) scale(.59)"><path d="M17 24a4 4 0 0 1 7.5-2 4 4 0 0 1 7.5-2 4 4 0 0 1 7.5 1.5A4 4 0 0 1 47 25v12c0 6-3 8-4 10v6H23v-6c-3-3-6-6-6-11z"/><path class="slit" d="M24.5 22v9M32 20v11M39.5 21.5V31M17.5 32.5H36a3.5 3.5 0 0 1 0 7h-8"/></g>',
};
export const rankMark = style => `<svg viewBox="0 0 24 24" aria-hidden="true">${MARKS[style]}</svg>`;
