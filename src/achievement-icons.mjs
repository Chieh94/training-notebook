// 徽章：底座是圖檔（銅、銀、金、翠綠、白金虹彩、黑金、未解鎖），圖案是向量，疊在盤面上（討論紀錄_285）。
// 一般圖案
const s = (d, width = 3.4) => `<path class="s" d="${d}" stroke-width="${width}"/>`, f = d => `<path class="f" fill-rule="evenodd" d="${d}"/>`, c = (x, y, r) => `<circle class="f" cx="${x}" cy="${y}" r="${r}"/>`, o = (x, y, r) => `<circle class="s" cx="${x}" cy="${y}" r="${r}" stroke-width="3"/>`;
const LINK = s('M28 36l8-8M26 30l-5 5a7 7 0 0 0 10 10l5-5M38 34l5-5a7 7 0 0 0-10-10l-5 5', 4);
const BACK = s('M19 26a15 15 0 1 1-1 12M18 16v11h11', 4);
const STAR = 'M32 13l5.6 12 13.1 1.6-9.7 9 2.6 13L32 42.2 20.4 48.6l2.6-13-9.7-9L26.4 25z';
const ICONS = {
  streak: f('M33 12c2 8 12 12 12 25a13 13 0 0 1-26 0c0-6 3-9 5-12 1 4 2 5 4 6 2-6 1-12 5-19zM32 35c1 4 5 5 5 9a5 5 0 0 1-10 0c0-4 4-5 5-9z'),
  count: s('M17 20h30v28H17zM17 28h30M25 15v8M39 15v8', 3.2) + s('M25 38l5 5 9-9'),
  pr: s('M14 46l12-13 8 7 15-20M38 19h12v12', 4),
  full: f(STAR),
  target: o(32, 32, 17) + o(32, 32, 9.5) + c(32, 32, 3.5),
  superset: LINK,
  triset: c(32, 18, 6) + c(19, 42, 6) + c(45, 42, 6) + s('M29 23l-7 13M35 23l7 13M25 42h14'),
  drop: f('M15 16h8v32h-8zM28 25h8v23h-8zM41 34h8v14h-8z'),
  start: f('M24 17l24 15-24 15z'),
  deload: s('M14 18l12 13 8-7 8 9M50 46V33H37', 4) + s('M42 33l8 13', 4),
  graduate: f('M32 17l22 10-22 10-22-10z') + s('M19 33v9c6 6 20 6 26 0v-9M52 28v13'),
  swap: s('M16 25h30M38 16l9 9-9 9M48 41H18M26 32l-9 9 9 9', 3.6),
  triple: `<g transform="translate(16 7) scale(.5)">${f(STAR)}</g><g transform="translate(5 28) scale(.5)">${f(STAR)}</g><g transform="translate(27 28) scale(.5)">${f(STAR)}</g>`,
  newyear: s('M32 50V34M32 34L20 16M32 34l12-18M32 30V13M24 32L13 27M40 32l11-5'),
  valentine: f('M32 50C10 35 13 17 23 17c5 0 8 4 9 7 1-3 4-7 9-7 10 0 13 18-9 33z'),
  honest: s('M18 33l10 10 19-22', 5),
  editor: f('M16 48l3-11 21-21 8 8-21 21z'),
  plans: s('M32 14l18 9-18 9-18-9zM14 32l18 9 18-9M14 41l18 9 18-9', 3.2),
  flag: s('M20 14v38', 4) + f('M22 16h25l-7 9 7 9H22z'),
  ranks: f('M32 11c2 14 7 19 21 21-14 2-19 7-21 21-2-14-7-19-21-21 14-2 19-7 21-21z'),
  undo: BACK,
  plates: o(32, 32, 18) + o(32, 32, 10) + c(32, 32, 4),
  ai: s('M14 17h36v24H33l-10 9v-9h-9z') + c(25, 29, 2) + c(32, 29, 2) + c(39, 29, 2),
  backup: s('M32 14v20M23 26l9 9 9-9M16 39v10h32V39', 4),
  dark: o(32, 32, 17) + f('M32 15a17 17 0 0 1 0 34z'),
  balance: s('M32 14v36M22 50h20M14 21h36', 3.6) + s('M14 22l-5 13h10zM50 22l-5 13h10z', 2.4) + f('M7 35h14a7 7 0 0 1-14 0zM43 35h14a7 7 0 0 1-14 0z') + c(32, 14, 3.4),
  special: o(28, 36, 16) + o(28, 36, 8) + s('M28 36L46 18', 3.6) + f('M43 13l-1 9 9-1 5-5-7-2-1-6z'),
  months: s('M32 52V31', 4) + f('M31 33C18 34 12 27 12 17c11 0 19 5 19 16zM33 29c0-10 6-16 19-16 0 11-7 17-19 16z') + s('M18 52h28', 4),
  guide: s('M32 20c-5-4-11-5-18-5v31c7 0 13 1 18 5 5-4 11-5 18-5V15c-7 0-13 1-18 5zM32 20v30', 3.2) + s('M20 24l6 1.5M20 32l6 1.5M44 24l-6 1.5M44 32l-6 1.5', 2.6),
  weigh: `<path class="s" d="M19 14h26a5 5 0 0 1 5 5v26a5 5 0 0 1-5 5H19a5 5 0 0 1-5-5V19a5 5 0 0 1 5-5z" stroke-width="3.4"/>` + s('M22 31a10.5 10.5 0 0 1 20 0z', 2.8) + s('M32 30l4-6', 2.8),
  cloud: f('M22 48a11 11 0 0 1-1-22 13 13 0 0 1 25 3 9.5 9.5 0 0 1 0 19zM32 30l-8 8h5v7h6v-7h5z'),
  reply: s('M14 15h36v25H33l-10 9v-9h-9z') + s('M24 27l6 6 11-11', 4),
  advice: f('M32 11a14 14 0 0 1 8 25.5c-1.5 1.2-2 2.5-2 4.5H26c0-2-.5-3.3-2-4.5A14 14 0 0 1 32 11zM32 17l-7 8h4.5v8h5v-8H39z') + s('M27 46h10M29 51h6', 3),
  review: BACK + s('M33 27v9l6 4', 3.4),
};

// 動作圖案：人和器材之間留一圈空隙，縮小後姿勢仍然分得開。遮罩的代號每次畫都不同，同一頁重複出現才不會互相影響。
let n = 0;
const P = pts => 'M' + pts.map(p => p.join(' ')).join('L');
function figure({ gear = '', limbs = [], torso, head, front = '', r = 5 }) {
  const id = `mk${++n}`, lines = grow => limbs.map(([w, ...pts]) => `<path d="${P(pts)}" stroke-width="${w + grow}"/>`).join('');
  const shape = grow => `<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${lines(grow)}${torso ? `<path d="${P(torso)}Z" fill="currentColor" stroke-width="${3 + grow}"/>` : ''}</g><circle cx="${head[0]}" cy="${head[1]}" r="${r + grow / 2}" fill="currentColor"/>`;
  return `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><path d="M0 0h64v64H0z" fill="#fff"/><g color="#000">${shape(3.2)}</g></mask><g mask="url(#${id})">${gear}</g>${shape(0)}${front}`;
}
const line = (w, ...pts) => `<path d="${P(pts)}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const rect = (x, y, w, h, r = 1.6) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="currentColor"/>`;
// 正面看的槓鈴、側面看的槓片
const barbell = (y, big = 20) => line(2.6, [4, y], [60, y]) + [[6, big], [10.6, big * .68]].map(([x, h]) => rect(x, y - h / 2, 3.6, h) + rect(60.4 - x, y - h / 2, 3.6, h)).join('');
const plate = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r - 1.9}" fill="none" stroke="currentColor" stroke-width="3.8"/><circle cx="${x}" cy="${y}" r="${Math.max(2, r * .24)}" fill="currentColor"/>`;
const MOVES = {
  squat: () => figure({ gear: barbell(21), head: [32, 12], torso: [[25, 21], [39, 21], [36.5, 37], [27.5, 37]], limbs: [[3.8, [25, 22], [18.5, 30], [18.5, 21]], [3.8, [39, 22], [45.5, 30], [45.5, 21]], [6.4, [29, 39], [16.5, 42]], [6.4, [35, 39], [47.5, 42]], [5, [16.5, 42], [20, 55], [15, 56]], [5, [47.5, 42], [44, 55], [49, 56]]] }),
  bench: () => figure({ gear: rect(8, 42.5, 38, 4.4, 2) + line(3.4, [14, 46], [14, 57]) + line(3.4, [38, 46], [38, 57]) + plate(27, 15, 11), head: [13, 36.5], limbs: [[7.6, [23, 37.5], [37, 38]], [6, [38, 38], [49, 34]], [5, [49, 34], [52, 55], [57, 56]], [4.4, [25, 36], [27, 17]]], r: 4.8 }),
  deadlift: () => figure({ gear: barbell(41, 27), head: [32, 9.5], torso: [[24, 19], [40, 19], [36.5, 34], [27.5, 34]], limbs: [[4.2, [23.5, 20], [21, 41]], [4.2, [40.5, 20], [43, 41]], [5.8, [29, 36], [27, 58]], [5.8, [35, 36], [37, 58]]] }),
  pullup: () => figure({ gear: line(3.4, [6, 11], [58, 11]) + line(3.4, [6, 6], [6, 11]) + line(3.4, [58, 6], [58, 11]), head: [32, 17], torso: [[22, 27], [42, 27], [36, 42], [28, 42]], limbs: [[4.2, [22, 27], [12.5, 24], [15, 11]], [4.2, [42, 27], [51.5, 24], [49, 11]], [5.2, [29, 43], [26, 51], [26.5, 60]], [5.2, [35, 43], [38, 51], [37.5, 60]]] }),
  press: () => figure({ gear: barbell(9, 15), head: [32, 20], torso: [[24, 29], [40, 29], [36.5, 42], [27.5, 42]], limbs: [[4.2, [24, 29], [19, 20], [20, 9]], [4.2, [40, 29], [45, 20], [44, 9]], [5.6, [29, 43], [25, 59]], [5.6, [35, 43], [39, 59]]] }),
  rdl: () => figure({ gear: plate(24, 43, 9), head: [13, 17.5], torso: [[20, 21], [23, 17], [47, 23], [46, 30]], limbs: [[6.4, [46, 27], [42, 42]], [5.2, [42, 42], [42, 58], [36, 58]], [4, [23, 22], [24, 42]]] }),
  loaded: () => figure({ gear: line(3.4, [6, 9], [58, 9]), head: [32, 15], torso: [[22, 24], [42, 24], [36, 37], [28, 37]], limbs: [[4.2, [22, 24], [12.5, 21], [15, 9]], [4.2, [42, 24], [51.5, 21], [49, 9]], [4.8, [28.5, 38], [19.5, 46], [19.5, 58]], [4.8, [35.5, 38], [44.5, 46], [44.5, 58]]], front: line(2, [32, 39], [32, 44]) + plate(32, 52, 7.6) }),
  dip: () => figure({ gear: [14, 50].map(x => line(4, [x - 5, 35], [x + 5, 35]) + line(3.2, [x, 36], [x, 59])).join(''), head: [32, 12], torso: [[24, 21], [40, 21], [36, 37], [28, 37]], limbs: [[4.4, [24, 22], [14, 23], [14, 34]], [4.4, [40, 22], [50, 23], [50, 34]], [5.6, [29.5, 38], [28, 49], [33, 57]], [5.6, [34.5, 38], [36, 49], [37, 56]]] }),
  pull: () => figure({ gear: rect(7, 47, 24, 4.4, 2) + rect(53, 12, 5, 47) + line(2.2, [31, 33], [54, 33]) + line(4, [31, 28], [31, 38]), head: [20, 12], torso: [[16, 21], [22, 20], [24, 42], [17, 42]], limbs: [[6.4, [21, 43], [37, 38]], [5.2, [37, 38], [47, 53], [50, 48]], [4.2, [18, 23], [11, 34], [30, 33]]] }),
  single: () => figure({ gear: rect(4, 41, 13, 4.2, 2) + line(3.2, [7, 45], [7, 58]), head: [33, 10], torso: [[29.5, 19], [36.5, 19], [35.5, 34], [29.5, 34]], limbs: [[6.2, [33, 36], [47, 39]], [5, [47, 39], [45, 56], [51, 57]], [6, [32, 36], [25, 51]], [4.8, [25, 51], [12, 40]], [4, [34, 21], [41, 28], [35, 33]]] }),
  farmer: () => figure({ head: [32, 10], torso: [[24, 20], [40, 20], [36.5, 34], [27.5, 34]], limbs: [[4.2, [23, 21], [15, 37]], [4.2, [41, 21], [49, 37]], [5.6, [29, 36], [25, 46], [24, 58]], [5.6, [35, 36], [40, 46], [38, 58]]], front: [14, 50].map(x => `<path d="M${x - 4.5} 44v-3a4.5 4.5 0 0 1 9 0v3" fill="none" stroke="currentColor" stroke-width="2.8"/><circle cx="${x}" cy="49" r="7" fill="currentColor"/>`).join('') }),
};

export const TROPHIES = new Set(['body', 'explorer']);
// tier 0 還沒拿到、1–5 五級、once 是做一次就完成的成就。獎盃整張都是圖檔。
export function medal(icon, tier) {
  const file = TROPHIES.has(icon) ? `trophy-${icon}${tier ? '' : '-0'}` : `medal-${tier}`;
  return `<span class="medal medal-${tier}" aria-hidden="true"><img src="./icons/badges/${file}.webp" width="320" height="371" alt="">${TROPHIES.has(icon) ? '' : `<svg viewBox="0 0 64 64">${MOVES[icon]?.() ?? `<g transform="translate(-6 -6) scale(1.19)">${ICONS[icon]}</g>`}</svg>`}</span>`;
}
