import { t, getLanguage } from './i18n.mjs';
import { dumbbellWeights, plateInventory, zoneLabels } from './plates.mjs';
import { DEFAULT_REST_SOUND, REST_SOUND_IDS } from './rest-bell.mjs';

const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g,
  char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

export const settingTitles = {
  cloud: '雲端同步', body: '身體資料', background: '訓練背景', question: '匯出結尾提問',
  preferences: '訓練偏好', equipment: '器材', shortcut: '休息計時與捷徑', backups: '備份與還原', language: '語言',
};

const languages = { 'zh-Hant': '繁體中文', en: 'English', ja: '日本語' };
const restSoundNames = { boxing: '拳擊鈴', beeps: '電子嗶聲', 'two-tone': '雙音提示' };

export function languageSettings() {
  return `<div class="settings-group">${Object.entries(languages).map(([lang, label]) =>
    `<button type="button" class="setting-row" data-action="set-language" data-lang="${lang}" aria-pressed="${lang === getLanguage()}">
      <span lang="${lang}">${lang === 'zh-Hant' ? t('繁體中文（預設）') : label}</span>
      <span aria-hidden="true">${lang === getLanguage() ? '✓' : ''}</span></button>`).join('')}</div>`;
}

function settingRow(page, detail = '', note = '') {
  return `<button type="button" class="setting-row" data-action="open-setting" data-section="${page}">
    <span>${t(settingTitles[page])}${note}</span>
    <span class="setting-detail">${escapeHTML(detail)}</span><span aria-hidden="true">›</span></button>`;
}

export function settingsList(profile, latestWeight, cloudNote, pushEnabled = false) {
  const body = [latestWeight == null ? '' : `${latestWeight} kg`, profile.height == null ? '' : `${profile.height} cm`].filter(Boolean).join(' · ');
  const groups = [
    settingRow('cloud', '', cloudNote),
    settingRow('body', body || t('未填')) + settingRow('background', '', `<small>${t('匯出時帶上')}</small>`) + settingRow('question'),
    settingRow('preferences') + settingRow('equipment', t('槓 {weight} kg', { weight: profile.barWeight })) + settingRow('shortcut', t(pushEnabled ? '鎖屏推播提醒' : profile.shortcutEnabled ? '已設定' : '未開啟')),
    settingRow('language', languages[getLanguage()]) + settingRow('backups') + `<button type="button" class="setting-row update-check" data-action="check-update"><span>${t('App 版本')}</span><span class="setting-detail">${t('檢查更新')}</span><span aria-hidden="true">›</span></button>`,
  ];
  return `<div class="settings-list">${groups.map(html => `<div class="settings-group">${html}</div>`).join('')}</div>`;
}

function numberSetting(label, name, value, limits, unit = '') {
  return `<label class="setting-field"><span>${t(label)}</span><span class="setting-value"><input type="number" name="${name}" value="${escapeHTML(value)}" inputmode="${name === 'birthYear' ? 'numeric' : 'decimal'}" ${limits}>${unit}</span></label>`;
}

export function plateFields(plate, zones) {
  return `<div class="plate-line" data-plate>
    <input aria-label="${t('槓片重量 kg')}" type="number" name="plateWeight" inputmode="decimal" min="0" step="any" value="${escapeHTML(plate.weight)}" required>
    <input aria-label="${t('庫存對數')}" type="number" name="platePairs" inputmode="numeric" min="0" step="1" value="${escapeHTML(plate.pairs)}" required>
    ${['squat', 'bench'].map(zone => `<label class="rack-membership"><input type="checkbox" name="${zone}"
      aria-label="${t(zoneLabels[zone])}" ${!zones || zones[zone].includes(plate.weight) ? 'checked' : ''}></label>`).join('')}
    <button type="button" class="quiet" data-action="remove-plate" aria-label="${t('移除此種槓片')}">✕</button></div>`;
}

export function presetRow({ sets, reps }) {
  return `<div class="preset-row" data-sets="${sets}" data-reps="${reps}">
    <span>${sets} × ${reps}</span><button type="button" class="quiet" data-action="remove-preset"
      aria-label="${t('移除 {sets}×{reps}', { sets, reps })}">${t('移除')}</button></div>`;
}
export function profileZones(profile) {
  return {
    squat: plateInventory(profile, 'squat').map(plate => plate.weight),
    bench: plateInventory(profile, 'bench').map(plate => plate.weight),
    lb: dumbbellWeights(profile, 'lb'), kg: dumbbellWeights(profile, 'kg'),
  };
}

function dumbbellChip(weight, zone) {
  return `<button type="button" data-action="remove-dumbbell" data-weight="${weight}"
    aria-label="${t('移除 {weight} {unit}', { weight, unit: zone })}">${weight} <span aria-hidden="true">×</span></button>`;
}

function dumbbellZoneFields(weights, zone) {
  return `<section class="card" data-dumbbell-zone="${zone}"><h2>${t(zoneLabels[zone])}</h2>
    <div class="dumbbell-stock">${weights.map(weight => dumbbellChip(weight, zone)).join('')}</div>
    <div class="row"><label class="setting-field"><span>${t('新增重量')}</span>
      <span class="setting-value"><input type="number" name="newDumbbell" inputmode="decimal" min="0" step="any"> ${zone}</span></label>
      <button type="button" class="quiet" data-action="add-dumbbell">${t('加入')}</button></div></section>`;
}

export function addDumbbellInput(section) {
  const input = section.querySelector('[name=newDumbbell]');
  const weight = input.valueAsNumber;
  if (!Number.isFinite(weight) || weight <= 0 || section.querySelector(`[data-weight="${weight}"]`)) {
    input.focus();
    throw new Error(t('分區重量必須是相異的正數'));
  }
  const chips = section.querySelector('.dumbbell-stock');
  const next = [...chips.children].find(chip => Number(chip.dataset.weight) > weight);
  if (next) next.insertAdjacentHTML('beforebegin', dumbbellChip(weight, section.dataset.dumbbellZone));
  else chips.insertAdjacentHTML('beforeend', dumbbellChip(weight, section.dataset.dumbbellZone));
  input.value = '';
}

function equipmentFields(profile) {
  const zones = profileZones(profile);
  return `<section class="card">${numberSetting('槓重', 'barWeight', profile.barWeight, 'min="0" step="any" required', 'kg')}</section>
    <section class="card"><h2>${t('可用槓片')}</h2><div class="plate-line plate-labels"><span>kg</span><span>${t('對數')}</span><span>${t(zoneLabels.squat)}</span><span>${t(zoneLabels.bench)}</span></div>
    <div id="plate-inventory">${profile.plates.map(plate => plateFields(plate, zones)).join('')}</div>
    <button type="button" class="quiet" data-action="add-plate">${t('＋ 加一種槓片')}</button></section>
    ${dumbbellZoneFields(zones.lb, 'lb')}${dumbbellZoneFields(zones.kg, 'kg')}`;
}

function bodyFields(profile) {
  const choices = [['', '未填'], ['male', '男'], ['female', '女'], ['other', '其他']];
  return `<section class="card body-fields">${numberSetting('身高', 'height', profile.height, 'min="50" max="250" step="0.1"', 'cm')}
    <label class="setting-field"><span>${t('性別')}</span><select name="sex">${choices.map(([value, label]) => `<option value="${value}" ${value === (profile.sex ?? '') ? 'selected' : ''}>${t(label)}</option>`).join('')}</select></label>
    ${numberSetting('出生年', 'birthYear', profile.birthYear, `min="1900" max="${new Date().getFullYear()}" step="1"`)}
    ${numberSetting('體脂（選填）', 'bodyFat', profile.bodyFat, 'min="1" max="70" step="0.1"', '%')}</section>`;
}

export function renderSettingForm(page, profile, extra = '') {
  let fields;
  if (page === 'preferences') {
    fields = `<section class="card"><h2>${t('快捷組數 × 次數')}</h2>
      <div id="set-presets">${profile.setPresets.map(presetRow).join('')}</div>
      <button type="button" class="preset-add" data-action="add-preset">${t('＋ 新增快捷')}</button></section>`;
  } else if (page === 'equipment') fields = equipmentFields(profile);
  else if (page === 'body') fields = bodyFields(profile) + extra;
  else if (page === 'shortcut') {
    fields = `<section class="card"><label class="field"><span>${t('App 內休息提示音')}</span>
        <select name="restSound">${REST_SOUND_IDS.map(id => `<option value="${id}" ${id === (profile.restSound ?? DEFAULT_REST_SOUND) ? 'selected' : ''}>${t(restSoundNames[id])}</option>`).join('')}</select></label>
      <button type="button" data-action="preview-rest-sound">${t('試聽')}</button></section>
      <section class="card"><label class="check"><input type="checkbox" id="rest-push-enabled" aria-describedby="rest-push-hint">${t('鎖屏推播提醒')}</label>
      <p class="hint">${t('鎖屏推播使用 iPhone 的系統提示聲。可在「設定 → 音效與觸覺回饋」調整音量，或在「預設提示」選音。這也會影響其他使用預設聲音的 App。')}</p>
      <p id="rest-push-hint" class="hint" role="status"></p></section>
      <section class="card"><div id="shortcut-actions" class="row">${extra}</div>
      <label class="check"><input type="checkbox" name="shortcutEnabled" ${profile.shortcutEnabled ? 'checked' : ''}>${t('確認一組後同時開 iPhone 計時器')}</label>
      <p class="hint">${t('想在鎖屏時用內建鈴聲，可在「時鐘 → 計時器 → 當計時結束」選音，再用捷徑測試 5 秒。')}</p>
      <label class="field"><span>${t('捷徑名稱')}</span><input name="shortcutName" value="${escapeHTML(profile.shortcutName)}" required></label></section>`;
  } else {
    const label = page === 'background' ? '每週匯出會帶上這段背景' : settingTitles[page];
    fields = `<section class="card"><textarea aria-label="${t(label)}" name="${page}" rows="${page === 'question' ? 4 : 8}">${escapeHTML(profile[page])}</textarea></section>`;
  }
  return `<form id="profile-form" data-section="${page}">${fields}
    <div class="setting-save"><button type="submit" class="primary">${t('儲存')}</button></div></form>`;
}

export function readProfilePatch(form) {
  const inputs = form.elements;
  const num = input => input.value === '' ? null : Number(input.value);
  switch (form.dataset.section) {
    case 'preferences':
      return { setPresets: [...form.querySelectorAll('.preset-row')].map(row => ({
        sets: Number(row.dataset.sets), reps: Number(row.dataset.reps),
      })) };
    case 'body':
      return { height: num(inputs.height), sex: inputs.sex.value || null, birthYear: num(inputs.birthYear), bodyFat: num(inputs.bodyFat) };
    case 'equipment': {
      const rows = [...form.querySelectorAll('[data-plate]')];
      const plates = rows.map(row => ({ weight: num(row.querySelector('[name=plateWeight]')), pairs: num(row.querySelector('[name=platePairs]')) }));
      const equipmentZones = {};
      for (const zone of ['squat', 'bench']) {
        equipmentZones[zone] = plates.filter((_, i) => rows[i].querySelector(`[name=${zone}]`).checked).map(plate => plate.weight);
      }
      for (const section of form.querySelectorAll('[data-dumbbell-zone]')) {
        const list = [...section.querySelectorAll('[data-weight]')].map(chip => Number(chip.dataset.weight));
        const pending = num(section.querySelector('[name=newDumbbell]'));
        if (pending !== null) list.push(pending);
        equipmentZones[section.dataset.dumbbellZone] = list.sort((a, b) => a - b);
      }
      return { barWeight: num(inputs.barWeight), plates, equipmentZones };
    }
    case 'shortcut':
      return { restSound: inputs.restSound.value, shortcutEnabled: inputs.shortcutEnabled.checked, shortcutName: inputs.shortcutName.value };
    case 'background': return { background: inputs.background.value };
    case 'question': return { question: inputs.question.value };
    default: throw new Error(t('找不到這一頁的設定。'));
  }
}
