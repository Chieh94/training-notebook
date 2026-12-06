import { t } from './i18n.mjs';
import { progressionDefaults, validateItemProgression, validateProgressionDefaults } from './progression.mjs';

const roles = { main: '主項', accessory: '輔助動作' };

// 只摘要引擎實際提供的處方。load 使用器材原單位，帶負號的舊額外負重表示輔助量。
export function planSuggestion(item, result, choices) {
  if (!choices.length) return null;
  const { action, baseWeight, unit, maxRpe } = result;
  const { equipment, rule } = item.progression;
  const assistance = equipment.kind === 'assisted' || (equipment.kind === 'added' && baseWeight < 0);
  const weightText = load => `${assistance ? Math.abs(load) : load} ${unit}`;
  let title, detail;
  if (action === 'deload') {
    const loads = choices.filter(choice => choice.load != null);
    const fewerSets = choices.find(choice => choice.sets.length < item.sets.length);
    if (fewerSets && loads.length) {
      title = t(assistance ? '建議增加輔助量或減一組' : '建議降重或減一組');
    } else if (fewerSets) {
      const count = fewerSets.sets.filter(set => !set.warmup).length;
      title = t('建議從 {from} 組減為 {to} 組', { from: count + 1, to: count });
    } else if (loads.length === 1) {
      title = t(assistance ? '建議增加輔助量至 {weight}' : '建議降重至 {weight}', { weight: weightText(loads[0].load) });
    } else {
      title = t('建議降重（{count} 個可用重量）', { count: loads.length });
    }
    detail = t('連續 {count} 次未完成', { count: result.failures });
  } else if (action === 'reps') {
    const reps = choices[0].sets.filter(set => !set.warmup).map(set => set.value).join('／');
    title = baseWeight == null ? t('建議各組目標 {reps} 下', { reps })
      : t(assistance ? '建議維持輔助量 {weight}，各組 {reps} 下' : '建議維持 {weight}，各組 {reps} 下', { weight: weightText(baseWeight), reps });
    detail = t('次數上限 {limit} 下 · 最高 RPE {rpe}', { limit: rule.maxReps, rpe: maxRpe });
  } else {
    title = t(assistance ? '建議減少輔助量至 {weight}' : '建議加重至 {weight}', { weight: weightText(choices[0].load) });
    detail = t('連續 {count} 次達標 · 最高 RPE {rpe}', { count: result.successes, rpe: maxRpe });
  }
  return { title, detail, reduction: action === 'deload' };
}

const fields = {
  easyRpe: ['直接加重 RPE 上限', 6, 10, 0.5],
  repeatRpe: ['連續達標 RPE 上限', 6, 10, 0.5],
  holdRpe: ['維持重量 RPE 上限', 6, 10, 0.5],
  minReps: ['次數下限', 1, null, 1],
  maxReps: ['次數上限', 1, null, 1],
  topRpe: ['增加負荷 RPE 上限', 6, 10, 0.5],
  successCount: ['加重所需連續達標次數', 1, null, 1],
  failCount: ['降重所需連續未完成次數', 1, null, 1],
  increment: ['加重幅度（器材單位）', 0, null, 'any'],
  step: ['器材每格重量（器材單位）', 0, null, 'any'],
  deloadMin: ['降重比例下限（%）', 0, 100, 'any'],
  deloadMax: ['降重比例上限（%）', 0, 100, 'any'],
};

function ruleFields(role, base, overrides, hidden) {
  const local = overrides !== null;
  const inputs = Object.keys(fields).filter(key => Object.hasOwn(base, key)).map(key => {
    const [label, min, max, step] = fields[key];
    const value = local ? overrides[key] ?? '' : base[key];
    const inherited = !local ? 'required' : base[key] == null ? `placeholder="${t('級距未設定')}"`
      : `placeholder="${base[key]}" aria-description="${t('繼承值 {value}', { value: base[key] })}"`;
    return `<label class="field"><span>${t(label)}</span><input type="number" name="${role}.${key}" data-rule-field="${key}"
      inputmode="${step === 1 ? 'numeric' : 'decimal'}" min="${min}" ${max == null ? '' : `max="${max}"`} step="${step}" value="${value}" ${inherited}></label>`;
  });
  return `<fieldset class="progression-fields" data-rule-role="${role}" ${hidden ? 'hidden disabled' : ''}>
    <legend>${t(roles[role])}</legend><div class="form-grid">${inputs.join('')}</div></fieldset>`;
}

export function ruleEditor(defaults, item, escapedName = '', move = null, fromSettings = false) {
  const base = defaults ?? progressionDefaults();
  const selected = item?.progression?.role || 'off';
  const machineStep = ['machine', 'assisted'].includes(move?.weightBasis) ? move.machineStep : null;
  const sections = Object.keys(roles).map(role => {
    const roleDefaults = machineStep != null || move?.machineUnit === 'lb' ? { ...base[role], step: machineStep } : base[role];
    const values = selected === role ? item.progression.overrides ?? {} : {};
    return ruleFields(role, roleDefaults, item ? values : null, Boolean(item && selected !== role));
  });
  return `<h2 id="exercise-dialog-title">${item ? escapedName + ' · ' + t('升降重規則') : t('全域升降重規則')}</h2>
    <form id="progression-form" class="stack">
    ${item ? `<label class="field"><span>${t('此課表項目的角色')}</span><select name="progressionRole">
    ${Object.entries({off:'停用', ...roles}).map(([key,label]) => `<option value="${key}" ${selected === key ? 'selected' : ''}>${t(label)}</option>`).join('')}</select></label>
    <p class="hint" data-rule-help ${selected === 'off' ? 'hidden' : ''}>${t('留白沿用欄位顯示的預設值。輸入數值即可覆寫。')}</p>` : `
    <label class="progression-switch">
      <strong id="progression-switch-label">${t('啟用升降重建議')}</strong>
      <span aria-hidden="true"><span class="when-on">${t('已開啟')}</span><span class="when-off">${t('已關閉')}</span></span>
      <input type="checkbox" role="switch" name="progressionEnabled" aria-labelledby="progression-switch-label" aria-describedby="progression-switch-hint" ${base.enabled === false ? '' : 'checked'}>
      <small id="progression-switch-hint"><span class="when-on">${t('動作清單中的所有卡預設啟用。只評估已排入練習課表的動作。')}</span><span class="when-off">${t('暫停課表動作的升降評估，保留各卡設定。')}</span></small>
    </label>`}
    ${machineStep ? `<p class="hint">${t('此器材的共用級距為 {step} {unit}，可在本項覆寫。', { step: machineStep, unit: move.machineUnit ?? 'kg' })}</p>` : ''}
    ${sections.join('')}
    ${item ? `<button type="button" data-action="inherit-progression" ${selected === 'off' ? 'hidden' : ''}>${t('恢復全域預設')}</button>` : ''}
    <p role="alert" class="error" data-dialog-error hidden></p>
    <div class="actions end"><button type="button" data-action="close-dialog">${t('取消')}</button>
    <button class="primary" type="submit">${t(fromSettings ? '前往課表儲存' : '更新課表草稿')}</button></div></form>`;
}

export function changeRuleRole(form) {
  const selected = form.elements.progressionRole.value;
  for (const group of form.querySelectorAll('[data-rule-role]')) {
    group.hidden = group.disabled = group.dataset.ruleRole !== selected;
  }
  form.querySelector('[data-rule-help]').hidden = selected === 'off';
  form.querySelector('[data-action=inherit-progression]').hidden = selected === 'off';
  form.querySelector('[data-dialog-error]').hidden = true;
}

function readFields(form, role) {
  const fields = form.querySelector(`[data-rule-role="${role}"]`).querySelectorAll('[data-rule-field]');
  const values = {};
  for (const input of fields) {
    if (input.value !== '') values[input.dataset.ruleField] = input.valueAsNumber;
  }
  return values;
}

export function readRuleEditor(form, defaults, days) {
  if (!form.elements.progressionRole) {
    const result = { main: readFields(form, 'main'), accessory: readFields(form, 'accessory') };
    if (!form.elements.progressionEnabled.checked) result.enabled = false;
    validateProgressionDefaults(result);
    for (const day of days) for (const item of day.items) {
      if (item.progression) validateItemProgression(item.progression, result);
    }
    return result;
  }
  const role = form.elements.progressionRole.value;
  if (role === 'off') return null;
  const result = { role, overrides: readFields(form, role) };
  validateItemProgression(result, defaults ?? progressionDefaults());
  return result;
}
