import { t } from './i18n.mjs';
import { needsCardEquipment } from './plan-equipment.mjs';
import { assistanceTargets, bodyweightOptions, currentAssistanceChanges, validateBodyweightCard } from './bodyweight.mjs';
import { snapshotWeightUnit } from './plates.mjs';
import { progressionDefaults, validateItemProgression, validateProgressionDefaults, stepFields, MAX_PROGRESSION_STEPS } from './progression.mjs';

const roles = { main: '主項', accessory: '輔助動作' };

// 只摘要引擎實際提供的處方。load 使用器材原單位，帶負號的舊額外負重表示輔助量。
export function planSuggestion(item, result, choices, catalog) {
  if (result?.action === 'bodyweight' && choices.length) {
    const lower = choices.some(c => c.kind === 'lowerRack' && c.nextHole != null);
    const load = choices.some(c => ['externalLoad','rackLoadStep'].includes(c.kind));
    const rack = choices.some(c => c.hole != null);
    if (rack && !lower && !load) return null;
    const title = lower ? t(load ? '建議降一孔或加負重' : '建議降一孔') :
      rack ? t('建議同孔加負重') : t(bodyweightOptions(item.exercise, {}, catalog).pull ? '建議轉負重引體' : '建議轉為外加負重');
    return { title, detail: result.reason, reduction: false };
  }
  if (!choices.length && result?.bodyweightNotice) return { title: result.bodyweightNotice, detail: '', reduction: false };
  if (!choices.length) return result?.showReason
    ? { title: t('維持目前處方'), detail: result.reason, reduction: false } : null;
  const { action, baseWeight, unit, maxRpe } = result;
  const { equipment, rule } = item.progression;
  const assistance = equipment.kind === 'assisted' || (equipment.kind === 'added' && baseWeight < 0);
  const weightText = load => `${assistance ? Math.abs(load) : load} ${unit}`;
  if (choices.some(choice => choice.repScheme)) {
    const first = choices[0];
    const title = first.repScheme || first.manual ? t('可維持 {weight} 調整組次', { weight: weightText(baseWeight) })
      : t('建議加至 {weight}，或同重調整組次', { weight: weightText(first.load) });
    return { title, detail: result.reason, reduction: false };
  }
  let title, detail;
  if (action === 'deload') {
    const transition = choices.find(choice => choice.kind);
    if (transition) {
      if (transition.kind === 'raiseRack') title = t('建議升高一孔');
      else if (transition.kind === 'unload') title = t('建議卸重回徒手');
      else title = t('建議轉為機台輔助');
      return { title, detail: result.reason, reduction: true };
    }
    const first = choices[0];
    if (first.fewerReps || first.manual) {
      const title = first.manual ? t('維持目前處方') : first.label;
      const detail = first.manual ? first.label : result.reason;
      return { title, detail, reduction: true };
    }
    const loads = choices.filter(choice => choice.load != null && !choice.manual);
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
  } else if (result.unassistedNext) {
    title = t('建議下次試徒手，輔助 0 {unit}', { unit });
    detail = result.reason;
  } else if (action === 'reps') {
    const reps = choices[0].sets.filter(set => !set.warmup).map(set => set.value).join('／');
    title = baseWeight == null ? t('建議各組目標 {reps} 下', { reps })
      : t(assistance ? '建議維持輔助量 {weight}，各組 {reps} 下' : '建議維持 {weight}，各組 {reps} 下', { weight: weightText(baseWeight), reps });
    detail = item.exercise.unilateral && item.progression.version === 2 ? result.reason
      : t('次數上限 {limit} 下 · 最高 RPE {rpe}', { limit: rule.maxReps, rpe: maxRpe });
  } else if (action === 'matchActual') {
    const assistedLoad = equipment.kind === 'assisted' || (equipment.kind === 'added' && choices[0].load < 0);
    title = t(assistedLoad ? '課表可更新為實做的輔助量 {weight}' : '課表可更新為實做的 {weight}', { weight: weightText(choices[0].load) });
    detail = t('所有正式組均已用此負荷完成');
  } else if (choices[0].oversized) {
    const first = choices[0];
    title = first.manual ? t('下一個重量 {weight}（+{percent}%）', { weight: weightText(first.load), percent: first.percent })
      : t('建議加重至 {weight}', { weight: weightText(first.load) });
    detail = result.reason;
  } else if (choices[0].lowerBodyIncrease && !choices[0].steps) {
    title = t('建議加重至 {weight}', { weight: weightText(choices[0].load) });
    detail = result.reason;
  } else if (choices.length > 1) {
    const first = choices[0];
    title = first.steps > 1 ? t('建議升 {steps} 階至 {weight}', { steps: first.steps, weight: weightText(first.load) })
      : t('加重可選 {from}～{to}', { from: weightText(first.load), to: weightText(choices.at(-1).load) });
    detail = t('優先 {weight}（+{percent}%） · 最高 RPE {rpe}', { weight: weightText(first.load), percent: first.percent, rpe: maxRpe });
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
  multiStepRpe: ['多階加重 RPE 上限', 6, 10, 0.5],
  maxSteps: ['最多加重階數', 1, MAX_PROGRESSION_STEPS, 1],
  preferredIncreasePct: ['優先建議的總增幅上限（%）', 0, null, 'any'],
  maxIncreasePct: ['可選的總增幅上限（%）', 0, null, 'any'],
};

function ruleFields(role, base, overrides, hidden) {
  const local = overrides !== null;
  function inputFor(key) {
    const [label, min, max, step] = fields[key];
    const value = local ? overrides[key] ?? '' : base[key];
    const inherited = !local ? 'required' : base[key] == null ? `placeholder="${t('級距未設定')}"`
      : `placeholder="${base[key]}" aria-description="${t('繼承值 {value}', { value: base[key] })}"`;
    return `<label class="field"><span>${t(label)}</span><input type="number" name="${role}.${key}" data-rule-field="${key}"
      inputmode="${step === 1 ? 'numeric' : 'decimal'}" min="${min}" ${max == null ? '' : `max="${max}"`} step="${step}" value="${value}" ${inherited}></label>`;
  }
  const inputs = Object.keys(fields).filter(key => Object.hasOwn(base, key) && !stepFields.includes(key)).map(inputFor);
  return `<fieldset class="progression-fields" data-rule-role="${role}" ${hidden ? 'hidden disabled' : ''}>
    <legend>${t(roles[role])}</legend><div class="form-grid">${inputs.join('')}</div>
    <details class="progression-steps"><summary>${t('加重階數與增幅')}</summary>
      <p class="hint">${t('加重至少達本卡設定幅度的一半。多階按器材逐階計算，預選優先範圍內最高一階。')}</p>
      <p class="hint">${t(role === 'main'
        ? '主項超過可選增幅時須手選。深蹲與硬舉沿用 2.5 kg 且可配 +5 kg 時，一次達標優先 +5，連續達標優先一般加幅。'
        : '輔助動作全組達上限後，只有大格時會預選一格並回到次數下限。超過單卡明訂上限的重量須手選。輔助機依級距減少輔助量。')}</p>
      <div class="form-grid">${stepFields.map(inputFor).join('')}</div></details></fieldset>`;
}

export function ruleEditor(defaults, item, escapedName = '', move = null, fromSettings = false, catalog) {
  const base = defaults ?? progressionDefaults();
  const selected = item?.progression?.role || 'off';
  const machineStep = ['machine', 'assisted'].includes(move?.weightBasis) ? move.machineStep : null;
  const pendingEquipment = move && needsCardEquipment(move, catalog);
  const sections = Object.keys(roles).map(role => {
    const roleDefaults = { ...base[role] };
    if (move?.loadEquipment || (pendingEquipment && !item?.progression?.overrides?.step)) delete roleDefaults.step;
    else if (machineStep != null || move?.machineUnit === 'lb') roleDefaults.step = machineStep;
    const values = selected === role ? item.progression.overrides ?? {} : {};
    return ruleFields(role, roleDefaults, item ? values : null, Boolean(item && selected !== role));
  });
  const heading = item ? `<h2 id="exercise-dialog-title">${escapedName} · ${t('升降重規則')}</h2>`
    : `<header class="progression-dialog-heading">
        <button type="button" class="quiet" data-action="close-dialog" aria-label="${t('關閉')}"><span aria-hidden="true">×</span></button>
        <h2 id="exercise-dialog-title">${t('全域升降重規則')}</h2>
      </header>`;
  return `${heading}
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
    ${move?.loadEquipment ? `<p class="hint">${t(machineStep == null ? '本卡目前使用 {unit}。' : '本卡目前使用 {unit}，每格 {step} {unit}。', {unit: move.loadEquipment.unit, step: machineStep})}</p>`
      : pendingEquipment ? `<p class="hint">${t('請在課表卡確認器材單位與級距後再升降重。')}</p>`
      : machineStep ? `<p class="hint">${t('此器材的共用級距為 {step} {unit}，可在本項覆寫。', { step: machineStep, unit: move.machineUnit ?? 'kg' })}</p>` : ''}
    ${item && move && bodyweightOptions(move, item, catalog).eligible ? bodyweightEditor(move, item, selected, catalog) : ''}
    ${sections.join('')}
    ${item ? `<button type="button" data-action="inherit-progression" ${selected === 'off' ? 'hidden' : ''}>${t('恢復全域預設')}</button>` : ''}
    <p role="alert" class="error" data-dialog-error hidden></p>
    <div class="actions end"><button type="button" data-action="close-dialog">${t('取消')}</button>
    <button class="primary" type="submit">${t(fromSettings ? '前往課表儲存' : '更新課表草稿')}</button></div></form>`;
}

function currentAssistanceEditor(move, item) {
  const unit = snapshotWeightUnit(move);
  const step = item.progression?.overrides?.step ?? move.machineStep;
  const targets = assistanceTargets(item.sets, unit);
  return `<p class="hint">${t(step == null ? '本卡目前使用 {unit}。' : '本卡目前使用 {unit}，每格 {step} {unit}。', { unit, step })}</p>
    <label class="check"><input type="checkbox" name="applyAssistanceToCard" data-current-unit="${unit}">${t('也將單位與級距套用到目前這張卡')}</label>
    <fieldset data-assistance-loads hidden disabled><legend>${t('新機台的實際輔助量')} (<span data-assistance-unit></span>)</legend>
      ${targets.map(target => `<label class="field"><span>${target == null ? t('原本未填輔助量的組') : t('原輔助 {weight} {unit} 的組', { weight: target, unit })}</span>
        <input type="number" data-new-assistance min="0" step="any" inputmode="decimal" ${target !== null || targets.length === 1 ? 'required' : ''}></label>`).join('')}
      ${targets.length ? '' : `<p class="hint">${t('請先新增一組，再更換輔助機單位。')}</p>`}
    </fieldset>`;
}

function bodyweightEditor(move, item, role, catalog) {
  const options = bodyweightOptions(move, item, catalog);
  const fixedRack = bodyweightOptions(move, {}, catalog).rack;
  const machine = item.availableAssistance;
  return `<fieldset data-bodyweight-options ${role === 'accessory' ? '' : 'hidden disabled'}><legend>${t('徒手進階')}</legend>
    <label class="check"><input type="checkbox" name="loadPrompt" data-initial="${options.load}" ${options.load ? 'checked' : ''}>${t('這張卡提示轉負重')}</label>
    ${options.configurableAssistance ? `<label class="check"><input type="checkbox" name="hasAssistanceEquipment" ${machine ? 'checked' : ''}>${t('這張卡可使用有重量刻度的輔助器材')}</label>
      <fieldset data-assistance-equipment ${machine ? '' : 'hidden disabled'}><legend>${t('輔助器材設定')}</legend>
        <div class="form-grid"><label class="field"><span>${t('輔助機重量單位')}</span><select name="equipmentAssistUnit">
          <option value="">${t('首次使用時確認')}</option>${['kg','lb'].map(unit => `<option ${machine?.unit === unit ? 'selected' : ''}>${unit}</option>`).join('')}</select></label>
        <label class="field"><span>${t('輔助機每格重量（選填）')}</span><input type="number" name="equipmentAssistStep" min="0" step="any" inputmode="decimal" value="${machine?.step ?? ''}" ${machine?.unit ? '' : 'disabled'}></label></div>
        <p class="hint">${t('下次從徒手轉用輔助機時，會使用這組設定。')}</p>
        ${move.weightBasis === 'assisted' ? currentAssistanceEditor(move, item) : ''}</fieldset>` : ''}
    ${fixedRack ? '' : `<label class="check"><input type="checkbox" name="rackProgression" ${options.rack ? 'checked' : ''}>${t('使用可調槓位進階')}</label>`}
    <label class="field" data-hole-order ${options.rack ? '' : 'hidden'}><span>${t('可用孔位（由高到低）')}</span>
      <input name="rackOrder" value="${(item.rackOrder ?? []).join(', ')}" placeholder="10, 8, 6, 4"></label></fieldset>`;
}

export function updateAssistanceEditor(form, changed) {
  const fields = form.elements;
  if (!fields.hasAssistanceEquipment) return;
  const equipment = form.querySelector('[data-assistance-equipment]');
  equipment.hidden = equipment.disabled = !fields.hasAssistanceEquipment.checked;
  const unit = fields.equipmentAssistUnit.value;
  if (changed === fields.equipmentAssistUnit) fields.equipmentAssistStep.value = '';
  fields.equipmentAssistStep.disabled = !unit;

  const apply = fields.applyAssistanceToCard;
  if (!apply) return;
  const applying = apply.matches(':enabled') && apply.checked;
  fields.equipmentAssistUnit.required = applying;
  const stepOverride = fields['accessory.step'];
  stepOverride.closest('label').hidden = stepOverride.disabled = applying;
  const loads = form.querySelector('[data-assistance-loads]');
  loads.hidden = loads.disabled = !applying || !unit || unit === apply.dataset.currentUnit;
  loads.querySelector('[data-assistance-unit]').textContent = unit;
  if (changed === fields.equipmentAssistUnit || !applying) {
    for (const input of loads.querySelectorAll('input')) input.value = '';
  }
}

export function bodyweightEditorChanges(form, item) {
  const group = form.querySelector('[data-bodyweight-options]');
  if (!group || group.disabled) return {};
  const fields = form.elements, changes = {};
  if (fields.hasAssistanceEquipment) {
    const previous = item.availableAssistance;
    if (fields.hasAssistanceEquipment.checked) {
      const machine = {};
      if (fields.equipmentAssistUnit.value) machine.unit = fields.equipmentAssistUnit.value;
      if (machine.unit && fields.equipmentAssistStep.value !== '') machine.step = fields.equipmentAssistStep.valueAsNumber;
      if (!previous || previous.unit !== machine.unit || previous.step !== machine.step) changes.availableAssistance = machine;
      if (fields.applyAssistanceToCard?.checked) {
        const loads = Array.from(form.querySelectorAll('[data-new-assistance]'), input => input.value === '' ? null : input.valueAsNumber);
        Object.assign(changes, currentAssistanceChanges(item.sets, fields.applyAssistanceToCard.dataset.currentUnit, machine, loads));
      }
    } else if (previous) changes.availableAssistance = undefined;
  }
  if (fields.loadPrompt.checked !== (fields.loadPrompt.dataset.initial === 'true')) changes.loadPrompt = fields.loadPrompt.checked;
  if (fields.rackProgression && fields.rackProgression.checked !== Boolean(item.rackProgression)) changes.rackProgression = fields.rackProgression.checked;
  const text = fields.rackOrder.value.trim();
  if (text && !fields.rackOrder.closest('label').hidden) {
    const order = text.split(/[,、，\s]+/).map(s => /^\d+$/.test(s) ? Number(s) : NaN);
    if (JSON.stringify(order) !== JSON.stringify(item.rackOrder)) changes.rackOrder = order;
  } else if (item.rackOrder) changes.rackOrder = undefined;
  validateBodyweightCard(Object.fromEntries(Object.entries(changes).filter(([,v]) => v !== undefined)));
  return changes;
}

export function changeRuleRole(form) {
  const selected = form.elements.progressionRole.value;
  for (const group of form.querySelectorAll('[data-rule-role]')) {
    group.hidden = group.disabled = group.dataset.ruleRole !== selected;
  }
  form.querySelector('[data-rule-help]').hidden = selected === 'off';
  const paths = form.querySelector('[data-bodyweight-options]');
  if (paths) paths.hidden = paths.disabled = selected !== 'accessory';
  updateAssistanceEditor(form);
  form.querySelector('[data-action=inherit-progression]').hidden = selected === 'off';
  form.querySelector('[data-dialog-error]').hidden = true;
}

function readFields(form, role) {
  const fields = form.querySelector(`[data-rule-role="${role}"]`).querySelectorAll('[data-rule-field]');
  const values = {};
  for (const input of fields) {
    if (!input.disabled && input.value !== '') values[input.dataset.ruleField] = input.valueAsNumber;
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
