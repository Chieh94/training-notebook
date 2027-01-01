// 三大項總和的段位門檻：體重的倍數，給一般健身者用。三項的倍數直接相加，不分年齡。
// 新手、中級、進階：Santos Junior 等人 2021（Strength & Conditioning Journal）的阻力訓練程度分級，
// 分別是該文 2 個月、1 年、3 年以上的起點。第五、第六段：Jeff Nippard 整理的進階（約 5 年）與菁英起點。
// 女性第五段的原始數字（4.0）和進階太近，改取前後兩段的中間。
const MULTIPLES = {
  male: [2.4, 3.7, 4.5, 5.5, 7.5],
  female: [1.8, 2.8, 3.7, 4.35, 5],
};
// 最高段（職業競技水準，P499）：2026 年 IPF 無裝備世錦賽各量級第 10 名與冠軍的總和，換成「係數 × 體重的 0.67 次方」。
// star 是拿到第五顆星的係數。
const PRO = { male: { from: 38, star: 45 }, female: { from: 29.5, star: 34.5 } };
// 體重越重，倍數越難維持；超過約 113 公斤一律用 113 公斤算（同 Nippard 的建議）。
const HEAVIEST = 113;
export const hasStandards = sex => Object.hasOwn(MULTIPLES, sex);

// 七個段位各自的起點，最後一個是最高段第五顆星走完的重量（五顆星等寬，第五顆在 4/5 處）。
export function rankThresholds(sex, bodyweight) {
  const weight = Math.min(bodyweight, HEAVIEST), { from, star } = PRO[sex];
  return [0, ...MULTIPLES[sex].map(multiple => multiple * weight), ...[from, from + (star - from) * 5 / 4].map(factor => factor * weight ** 0.67)].map(Math.round);
}
