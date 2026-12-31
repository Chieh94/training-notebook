// 三大項總和的段位門檻：體重的倍數，給一般健身者用。三項的倍數直接相加，不分年齡。
// 新手、中級、進階：Santos Junior 等人 2021（Strength & Conditioning Journal）的阻力訓練程度分級，
// 分別是該文 2 個月、1 年、3 年以上的起點。高手、頂尖與頂尖滿星：Jeff Nippard 整理的進階（約 5 年）、菁英與最高級起點。
// 女性高手的原始數字（4.0）和進階太近，改取進階與頂尖的中間。
const MULTIPLES = {
  male: [2.4, 3.7, 4.5, 5.5, 7.5, 8.75],
  female: [1.8, 2.8, 3.7, 4.35, 5, 6.5],
};
// 體重越重，倍數越難維持；超過約 113 公斤一律用 113 公斤算（同 Nippard 的建議）。
const HEAVIEST = 113;
export const hasStandards = sex => Object.hasOwn(MULTIPLES, sex);

// 六個段位各自的起點，最後一個是頂尖滿星。
export const rankThresholds = (sex, bodyweight) =>
  [0, ...MULTIPLES[sex].map(multiple => Math.round(multiple * Math.min(bodyweight, HEAVIEST)))];
