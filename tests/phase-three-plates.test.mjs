import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePlates, dumbbellDisplayWeight, dumbbellKg, dumbbellWeightFields, dumbbellWeights, equipmentZone, plateButtonLabel, plateInventory } from '../src/plates.mjs';
import { createState, defaultProfileSettings } from '../src/core.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { legacyState } from './fixtures.mjs';

test('新建資料使用已定稿的 20 kg 空槓、兩架全選槓片與公斤／磅兩套啞鈴', () => {
  const { profile } = createState('2026-12-06');
  const inventory = [25, 20, 15, 10, 5, 2.5, 1.25].map(weight => ({ weight, pairs: 20 }));
  assert.equal(profile.barWeight, 20);
  assert.deepEqual(profile.plates, inventory);
  for (const rack of ['squat', 'bench']) assert.deepEqual(plateInventory(profile, rack), inventory);
  assert.deepEqual(dumbbellWeights(profile, 'kg'), Array.from({length: 25}, (_, i) => 2 * (i + 1)));
  assert.deepEqual(dumbbellWeights(profile, 'lb'), Array.from({length: 20}, (_, i) => 5 * (i + 1)));
});

test('深蹲架與臥推架共用槓重及對數，各自選片；空分區只剩空槓', () => {
  const profile = defaultProfileSettings();
  profile.equipmentZones = { squat: [20, 10, 5, 2.5, 999] };
  const label = (name, target) => {
    const zone = equipmentZone({ weightBasis: 'barbell', name });
    return plateButtonLabel(target, profile.barWeight, plateInventory(profile, zone));
  };
  assert.equal(label('低背槓深蹲', 100), '每邊 20×2');
  assert.equal(label('低背槓深蹲', 105), '每邊 20×2＋2.5');
  assert.equal(label('槓鈴臥推', 100), '每邊 25＋15');
  assert.deepEqual(plateInventory(profile, 'squat').map(plate => plate.weight), [20, 10, 5, 2.5]);
  profile.plates.find(plate => plate.weight === 20).pairs = 1;
  assert.equal(label('低背槓深蹲', 100), '每邊 20＋10×2');
  profile.equipmentZones.squat = [];
  assert.equal(label('低背槓深蹲', 105), '≈ 空槓');
});

test('無分區的格式 5 備份匯入後所有槓鈴配置沿用總庫存、啞鈴預設磅', () => {
  const old = legacyState('2026-12-03');
  const restored = parseBackup(exportJSON(old));
  for (const move of restored.exercises) {
    const zone = equipmentZone(move);
    if (move.weightBasis === 'barbell') {
      assert.equal(zone, move.name.includes('臥推') ? 'bench' : 'squat');
      for (const kg of [20, 63, 100, 105]) {
        assert.deepEqual(calculatePlates(kg, 20, plateInventory(restored.profile, zone)), calculatePlates(kg, 20, old.profile.plates));
      }
    }
    if (move.weightBasis === 'dumbbell') assert.equal(zone, 'lb');
  }
  assert.deepEqual(dumbbellWeights(restored.profile, 'lb'), Array.from({ length: 20 }, (_, i) => (i + 1) * 5));
  assert.deepEqual(dumbbellWeights(restored.profile, 'kg'), Array.from({ length: 25 }, (_, i) => (i + 1) * 2));
});

test('磅啞鈴選項換算到兩位公斤，公斤選項保留原值，留白與零可區分', () => {
  const profile = { equipmentZones: { lb: [45, 25], kg: [] } };
  const lbs = dumbbellWeights(profile, 'lb');
  assert.deepEqual(lbs, [25, 45]);
  assert.deepEqual(dumbbellWeights(profile, 'kg'), []);
  assert.equal(dumbbellKg(25, 'lb'), 11.34);
  assert.equal(dumbbellDisplayWeight(11.34, 'lb'), 25);
  assert.equal(dumbbellDisplayWeight(dumbbellKg(45, 'lb'), 'lb'), 45);
  assert.equal(dumbbellDisplayWeight(dumbbellKg(27, 'lb'), 'lb'), 27);
  assert.equal(dumbbellDisplayWeight(dumbbellKg(27.4, 'lb'), 'lb'), 27.4);
  for (const weightLb of [0, 12.25, 12.75, 27.01]) {
    const values = dumbbellWeightFields(weightLb, 'lb');
    assert.equal(dumbbellDisplayWeight(values.weight, 'lb', values.weightLb), weightLb);
  }
  for (const invalid of ['27.01', -27.01, NaN, 50]) {
    assert.equal(dumbbellDisplayWeight(12.25, 'lb', invalid), 27);
  }
  assert.deepEqual(dumbbellWeightFields(12, 'kg'), { weight: 12, weightLb: null });
  assert.deepEqual(dumbbellWeightFields(null, 'lb'), { weight: null, weightLb: null });
  assert.equal(dumbbellKg(12, 'kg'), 12);
  assert.equal(dumbbellDisplayWeight(12, 'kg'), 12);
  assert.equal(dumbbellDisplayWeight(12, 'lb'), 26.46);
  for (const value of [0, null]) {
    assert.equal(dumbbellKg(value, 'lb'), value);
    assert.equal(dumbbellDisplayWeight(value, 'lb'), value);
  }
});

test('分區欄位匯入驗證容許舊版已移除的庫存及已改用其他器材的動作', () => {
  const state = createState('2026-12-03');
  state.profile.equipmentZones = { squat: [125, 5], kg: [] };
  state.exercises[0].equipmentZone = 'kg';
  const restored = parseBackup(exportJSON(state));
  assert.equal(equipmentZone(restored.exercises[0]), 'squat');
  assert.deepEqual(plateInventory(restored.profile, 'squat').map(plate => plate.weight), [5]);
  for (const zone of [null, 'other', ['kg']]) {
    state.exercises[0].equipmentZone = zone;
    assert.throws(() => parseBackup(JSON.stringify(state)), /器材分區/);
  }
  delete state.exercises[0].equipmentZone;
  for (const invalid of [{ lb: [2, 2] }, { kg: [0] }, { lb: '25' }, { other: [] }, null]) {
    state.profile.equipmentZones = invalid;
    assert.throws(() => parseBackup(JSON.stringify(state)), /備份格式不正確/);
  }
});

test('槓片按鈕整合相同重量，按每邊由重到輕顯示，未達目標標記近似', () => {
  const plates = [{ weight: 5, pairs: 1 }, { weight: 20, pairs: 2 }, { weight: 2.5, pairs: 1 }];
  assert.equal(plateButtonLabel(70, 20, plates), '每邊 20＋5');
  assert.equal(plateButtonLabel('110', 20, plates), '每邊 20×2＋5');
  assert.equal(plateButtonLabel(66, 20, plates), '≈ 每邊 20＋2.5');
  assert.equal(plateButtonLabel(20, 20, plates), '空槓');
  assert.equal(plateButtonLabel(21, 20, plates), '≈ 空槓');
  assert.equal(plateButtonLabel(19, 20, plates), '槓片');
});

test('目標重量未填或無效時顯示「槓片」，零重量與空白可區別', () => {
  for (const target of [null, undefined, '', ' ', NaN]) {
    assert.equal(plateButtonLabel(target, 0, []), '槓片');
  }
  assert.equal(plateButtonLabel('0', 0, []), '空槓');
});

test('102.5 kg 每邊 25＋15＋1.25，同總重先少片、再選較重片', () => {
  const { barWeight, plates } = defaultProfileSettings();
  assert.deepEqual(calculatePlates(102.5, barWeight, plates), {
    total: 102.5, exact: true,
    perSide: [{ weight: 25, count: 1 }, { weight: 15, count: 1 }, { weight: 1.25, count: 1 }],
  });
});

test('25 kg 一對、15 kg 兩對，目標 80 kg 時每邊兩片 15 kg', () => {
  const plates = [{ weight: 25, pairs: 1 }, { weight: 15, pairs: 2 }];
  assert.deepEqual(calculatePlates(80, 20, plates), {
    total: 80, exact: true, perSide: [{ weight: 15, count: 2 }],
  });
});

test('只有 5 kg 槓片，目標 43 kg 配到 40，每邊 5 kg 兩片', () => {
  const plates = [{ weight: 5, pairs: 4 }];
  assert.deepEqual(calculatePlates(43, 20, plates), {
    total: 40, exact: false, perSide: [{ weight: 5, count: 2 }],
  });
});

test('目標低於空槓無解；目標等於槓重或沒有可用片，皆可列空槓', () => {
  assert.deepEqual(calculatePlates(18, 20, []), { total: null, exact: false, perSide: [] });
  assert.deepEqual(calculatePlates(20, 20, []), { total: 20, exact: true, perSide: [] });
  assert.deepEqual(calculatePlates(33, 20, [{ weight: 5, pairs: 0 }]), { total: 20, exact: false, perSide: [] });
});

test('十進位小片可配出 20.6，略低的目標不會被向上取整', () => {
  const plates = [{ weight: 0.1, pairs: 1 }, { weight: 0.2, pairs: 1 }];
  assert.deepEqual(calculatePlates(20.6, 20, plates), {
    total: 20.6, exact: true, perSide: [{ weight: 0.2, count: 1 }, { weight: 0.1, count: 1 }],
  });
  assert.deepEqual(calculatePlates(20.59, 20, plates), {
    total: 20.4, exact: false, perSide: [{ weight: 0.2, count: 1 }],
  });
});

// 小型庫存列出每一種選法，依三條規則直接排序，獨立比對計算機。
function enumerate(plates, bar) {
  let choices = [[]];
  for (const { weight, pairs } of plates) {
    const next = [];
    for (const previous of choices) {
      for (let count = 0; count <= pairs; count++) next.push([...previous, ...Array(count).fill(weight)]);
    }
    choices = next;
  }
  const loaded = choices.map(perSide => ({
    perSide: perSide.sort((a, b) => b - a), total: bar + 2 * perSide.reduce((sum, value) => sum + value, 0),
  }));
  return loaded.sort((a, b) => {
    if (a.total !== b.total) return b.total - a.total;
    if (a.perSide.length !== b.perSide.length) return a.perSide.length - b.perSide.length;
    for (let i = 0; i < a.perSide.length; i++) {
      if (a.perSide[i] !== b.perSide[i]) return b.perSide[i] - a.perSide[i];
    }
    return 0;
  });
}

test('枚舉核對對稱、未超過目標的最佳重量、庫存、少片與較重片優先；輸入設定不變', () => {
  const bar = 12.5;
  for (const plates of [
    [{ weight: 2.5, pairs: 3 }, { weight: 7.5, pairs: 2 }, { weight: 5, pairs: 3 }, { weight: 1.25, pairs: 1 }],
    [{ weight: 6, pairs: 1 }, { weight: 3, pairs: 3 }, { weight: 4, pairs: 2 }, { weight: 2, pairs: 0 }],
  ]) {
    const original = structuredClone(plates);
    const options = enumerate(plates, bar);
    for (let target = bar; target <= options[0].total + 1; target += 0.5) {
      const expected = options.find(choice => choice.total <= target);
      const result = calculatePlates(target, bar, plates);
      const perSide = result.perSide.flatMap(({ weight, count }) => Array(count).fill(weight));
      assert.deepEqual(perSide, expected.perSide, `目標 ${target} kg`);
      assert.equal(result.total, expected.total);
      assert.equal(result.exact, result.total === target);
      assert.equal(result.total, bar + 2 * perSide.reduce((sum, weight) => sum + weight, 0));
      for (const { weight, pairs } of plates) assert.ok(perSide.filter(value => value === weight).length <= pairs);
    }
    assert.deepEqual(plates, original);
  }
});
