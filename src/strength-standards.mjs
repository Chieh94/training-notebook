// 三大項總和的段位門檻：體重的倍數，給一般健身者用。三項的倍數直接相加，不分年齡。
// 初階、中階、高階：Santos Junior 等人 2021（Strength & Conditioning Journal）的阻力訓練程度分級，
// 分別是該文 2 個月、1 年、3 年以上的起點，用體重的倍數。
const MULTIPLES = { male: [2.4, 3.7, 4.5], female: [1.8, 2.8, 3.7] };
// 菁英以上用比賽成績，寫成「係數 × 體重的 0.67 次方」，輕重量級才一樣難（P499–P500）。
// 菁英是參賽者的中間值、競技選手約前 12%、頂尖選手約世錦賽前十名，世界頂尖是使用者定的男 75 kg 800 kg（女性取相同水準）。
// 最後一個是世界頂尖第五顆星走完的重量。
const FACTORS = { male: [27.7, 33.3, 39, 44.4, 50], female: [18.5, 24, 29.5, 34, 37] };
// 體重越重，成績越難跟著提高；超過約 113 公斤一律用 113 公斤算。
const HEAVIEST = 113;
export const hasStandards = sex => Object.hasOwn(MULTIPLES, sex);

// 八個段位各自的起點，最後再加一個終點。
export function rankThresholds(sex, bodyweight) {
  const weight = Math.min(bodyweight, HEAVIEST);
  return [0, ...MULTIPLES[sex].map(multiple => multiple * weight), ...FACTORS[sex].map(factor => factor * weight ** 0.67)].map(Math.round);
}
