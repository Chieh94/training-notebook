import { sourceText } from './i18n.mjs';

export const zoneLabels = Object.freeze({ squat: '深蹲架', bench: '臥推架', lb: '磅啞鈴', kg: '公斤啞鈴' });

export function equipmentZone(exercise) {
  const zone = exercise.equipmentZone;
  if (exercise.weightBasis === 'barbell') {
    if (zone === 'squat' || zone === 'bench') return zone;
    return exercise.name.includes('臥推') ? 'bench' : 'squat';
  }
  if (exercise.weightBasis === 'dumbbell') return zone === 'kg' ? 'kg' : 'lb';
  return null;
}

// 舊版的 equipmentZone 只代表開訓時的設定，當時可能已換區。
export function snapshotDumbbellZone(exercise) {
  if (exercise.weightBasis !== 'dumbbell') return null;
  return exercise.recordedDumbbellUnit === 'lb' ? 'lb' : 'kg';
}

export function supportsMachineUnit(exercise) {
  return exercise.mode !== 'time' && ['machine', 'assisted'].includes(exercise.weightBasis);
}

// 機械的單位隨動作一起進入訓練快照；舊機械紀錄一律以 kg 解讀。
export function snapshotWeightUnit(exercise) {
  if (exercise.weightBasis === 'dumbbell') return snapshotDumbbellZone(exercise);
  if (exercise.weightBasis === 'weighted') return exercise.externalUnit ?? 'kg';
  return supportsMachineUnit(exercise) && exercise.machineUnit === 'lb' ? 'lb' : 'kg';
}

export function plateInventory(profile, zone) {
  const selected = profile.equipmentZones?.[zone];
  return selected ? profile.plates.filter(plate => selected.includes(plate.weight)) : profile.plates;
}

export function validStockList(list) {
  return Array.isArray(list) && list.every((weight, i) =>
    Number.isFinite(weight) && weight > 0 && (i === 0 || weight > list[i - 1]));
}

const defaultKettlebells = { kg: [8, 12, 16, 20, 24, 28, 32], lb: [18, 26, 35, 44, 53, 62, 70] };

export function kettlebellWeights(profile, unit) {
  return [...(profile.kettlebellWeights?.[unit] ?? defaultKettlebells[unit])];
}

export function dumbbellWeights(profile, zone) {
  const list = profile.equipmentZones?.[zone];
  if (list) return [...list].sort((a, b) => a - b);
  const increment = zone === 'lb' ? 5 : 2;
  return Array.from({ length: zone === 'lb' ? 20 : 25 }, (_, i) => (i + 1) * increment);
}

const kgPerLb = 0.45359237;
export function dumbbellKg(value, zone) {
  if (value == null || zone !== 'lb') return value;
  return Number((value * kgPerLb).toFixed(2));
}

export function dumbbellWeightFields(value, zone) {
  return { weight: dumbbellKg(value, zone), weightLb: zone === 'lb' ? value : null };
}

// 器械的原始輸入獨立於之後可修改的共用單位和重量口徑。
export function nativeWeightFields(value, unit, basis) {
  const fields = dumbbellWeightFields(value, unit);
  if (value != null && unit === 'lb' && ['machine', 'assisted', 'weighted'].includes(basis)) {
    fields.weightUnit = 'lb';
    fields.inputWeightBasis = basis;
  }
  return fields;
}

export function matchesDumbbellKg(weightLb, kg) {
  return Number.isFinite(weightLb) && weightLb >= 0 && dumbbellKg(weightLb, 'lb') === kg;
}

export function dumbbellDisplayWeight(kg, zone, weightLb) {
  if (kg == null || zone !== 'lb') return kg;
  if (matchesDumbbellKg(weightLb, kg)) return weightLb;
  // 舊紀錄只存兩位公斤，使用固定換算，避免調整器材清單改變歷史數字。
  const pounds = kg / kgPerLb;
  for (const decimals of [0, 1]) {
    const candidate = Number(pounds.toFixed(decimals));
    if (dumbbellKg(candidate, zone) === kg) return candidate;
  }
  return Number(pounds.toFixed(2));
}

// 舊版重存課表會移除 weightLb。可從公斤還原的磅數仍可與舊版共用。
export function needsExactPlanPounds(set) {
  return matchesDumbbellKg(set.weightLb, set.weight) &&
    dumbbellDisplayWeight(set.weight, 'lb') !== set.weightLb;
}

// 把使用者填的十進位重量轉成同一單位的整數，包括指數表示的小數。
function decimalParts(value) {
  const [mantissa, exponent = '0'] = String(value).split('e');
  const [whole, fraction = ''] = mantissa.split('.');
  return { digits: BigInt(whole + fraction), places: fraction.length - Number(exponent) };
}

function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}

export function calculatePlates(target, barWeight, plates) {
  if (!Number.isFinite(target) || target < barWeight) return { total: null, exact: false, perSide: [] };
  const stock = plates.filter(plate => plate.pairs > 0 && plate.weight <= target).sort((a, b) => b.weight - a.weight);
  const decimals = [target, barWeight, ...stock.map(plate => plate.weight)].map(decimalParts);
  const places = decimals.reduce((max, part) => Math.max(max, part.places), 0);
  const [goal, bar, ...singleWeights] = decimals.map(part => part.digits * 10n ** BigInt(places - part.places));
  const capacity = goal - bar;
  const weights = singleWeights.map(weight => 2n * weight);
  const limits = stock.map(plate => BigInt(plate.pairs));
  const n = stock.length;
  const remainingLoad = Array(n + 1).fill(0n);
  const increments = Array(n + 1).fill(0n);
  for (let i = n - 1; i >= 0; i--) {
    remainingLoad[i] = remainingLoad[i + 1] + weights[i] * limits[i];
    increments[i] = gcd(weights[i], increments[i + 1]);
  }

  let bestLoad = -1n, bestCount = 0n;
  let best = [];
  const counts = Array(n).fill(0n);
  function consider(load, count) {
    if (load > bestLoad || (load === bestLoad && count < bestCount)) {
      bestLoad = load;
      bestCount = count;
      best = [...counts];
    }
  }
  function search(i, load, count) {
    if (i === n) { consider(load, count); return; }
    const space = capacity - load;
    if (remainingLoad[i] <= space) {
      let totalCount = count;
      for (let j = i; j < n; j++) {
        counts[j] = limits[j];
        totalCount += limits[j];
      }
      consider(load + remainingLoad[i], totalCount);
      return;
    }
    const maximum = load + space - space % increments[i];
    if (maximum < bestLoad) return;
    const weight = weights[i];
    const byWeight = space / weight;
    const high = byWeight < limits[i] ? byWeight : limits[i];
    if (i === n - 1) {
      counts[i] = high;
      consider(load + weight * high, count + high);
      return;
    }
    let low = 0n;
    if (i === n - 2) {
      // 兩種片：同一餘數選用較多重片，能達的總重至少一樣高，片數也較少。
      const period = weights[i + 1] / increments[i];
      if (high >= period) low = high - period + 1n;
    }
    // 由重到輕先試較多重片，相同重量與片數時第一個解就是規格指定的解。
    for (let copies = high; copies >= low; copies--) {
      const nextLoad = load + copies * weight;
      if (nextLoad + remainingLoad[i + 1] < bestLoad) break;
      if (maximum === bestLoad) {
        const lighter = weights[i + 1];
        const missing = bestLoad - nextLoad;
        const minExtra = missing > 0n ? (missing + lighter - 1n) / lighter : 0n;
        if (count + copies + minExtra >= bestCount) break;
      }
      counts[i] = copies;
      search(i + 1, nextLoad, count + copies);
    }
  }
  search(0, 0n, 0n);
  const perSide = stock.flatMap((plate, i) => best[i] ? [{ weight: plate.weight, count: Number(best[i]) }] : []);
  return { total: Number(`${bar + bestLoad}e-${places}`), exact: bar + bestLoad === goal, perSide };
}

export function plateButtonLabel(target, barWeight, plates, translate = sourceText) {
  const weight = typeof target === 'string' && target.trim() !== '' ? Number(target) : target;
  const { total, exact, perSide } = calculatePlates(weight, barWeight, plates);
  if (total === null) return translate('槓片');

  const load = perSide.map(({ weight, count }) => count === 1 ? String(weight) : `${weight}×${count}`).join('＋');
  const label = load ? translate('每邊 {load}', { load }) : translate('空槓');
  return exact ? label : `≈ ${label}`;
}
