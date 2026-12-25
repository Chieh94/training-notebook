import { esc, t, getLanguage } from './i18n.mjs';
import { dumbbellWeights, kettlebellWeights, plateInventory, zoneLabels } from './plates.mjs';
import { SPECIAL_BAR_LABELS } from './plan-equipment.mjs';
import { DEFAULT_REST_SOUND, REST_SOUND_IDS } from './rest-bell.mjs';

export const settingTitles = {
  cloud: '登入與雲端同步', ai: '本週訓練報告',
  exercises: '動作清單', equipment: '器材與重量', shortcut: '休息計時與提醒', backups: '備份與還原', language: '語言',
  author: '作者資訊', personal: '個人資料',
};

const languages = { 'zh-Hant': '繁體中文', en: 'English', ja: '日本語' };
const restSoundNames = { boxing: '拳擊鈴', beeps: '電子嗶聲', 'two-tone': '雙音提示' };

export function languageSettings() {
  return `<div class="settings-group">${Object.entries(languages).map(([lang, label]) =>
    `<button type="button" class="setting-row" data-action="set-language" data-lang="${lang}" aria-pressed="${lang === getLanguage()}">
      <span lang="${lang}">${lang === 'zh-Hant' ? t('繁體中文（預設）') : label}</span>
      <span aria-hidden="true">${lang === getLanguage() ? '✓' : ''}</span></button>`).join('')}</div>`;
}

export function authorInfo() {
  return `<article class="settings-group author-info" lang="${getLanguage()}">
    <p><strong>${t('哈囉，你好！')}</strong></p>
    <p>${t('這是我利用空閒時間做的健身筆記 App。')}</p>
    <p>${t('它除了幫你記下每次訓練的數據，還可以：')}</p>
    <ul>
      <li>${t('組間休息自動計時，不用另外開計時器')}</li>
      <li>${t('訓練中直接告訴你，單邊要放哪幾片槓片')}</li>
      <li>${t('編輯下週課表時，自動建議該加重還是減重')}</li>
      <li>${t('一鍵複製紀錄或課表，方便討論訓練安排')}</li>
    </ul>
    <p>${t('我自己覺得蠻好用的，拿出來跟親朋好友們分享，希望你們會喜歡。')}</p>
    <dl>
      <dt>${t('作者')}</dt><dd>${t('姚捷')}</dd>
      <dt>${t('聯絡信箱')}</dt><dd><a href="mailto:jay199094@gmail.com">jay199094@gmail.com</a></dd>
    </dl>
  </article>`;
}

function settingRow(page, detail = '', note = '') {
  return `<button type="button" class="setting-row" data-action="open-setting" data-section="${page}">
    <span>${t(settingTitles[page])}</span>
    <span class="setting-detail">${note || esc(detail)}</span><span aria-hidden="true">›</span></button>`;
}

export function settingsList(profile, cloudNote, pushEnabled = false, checking = false, keepAwake, dark = false) {
  const awake = keepAwake?.supported
    ? `<button type="button" class="setting-row switch-row" data-action="keep-awake" role="switch" aria-checked="${keepAwake.enabled()}"><span>${t('訓練中螢幕不關')}</span><span class="switch" aria-hidden="true"></span></button>`
    : `<button type="button" class="setting-row switch-row" disabled><span>${t('訓練中螢幕不關')}</span><span class="setting-detail">${t('這台裝置不支援')}</span></button>`;
  const theme = `<button type="button" class="setting-row switch-row" data-action="toggle-theme" role="switch" aria-checked="${dark}"><span>${t('黑色背景')}</span><span class="switch" aria-hidden="true"></span></button>`;
  const progression = `<button type="button" class="setting-row" data-action="progression-defaults" aria-haspopup="dialog">
    <span>${t('全域升降重規則')}</span><span class="setting-detail"></span><span aria-hidden="true">›</span></button>`;
  const personal = `<button type="button" class="setting-row" data-action="personal-info"><span>${t('個人資料')}</span><span aria-hidden="true">›</span></button>`;
  const update = `<button type="button" class="setting-row update-check" data-action="check-update" ${checking ? 'disabled' : ''}><span>${t('App 版本')}</span><span class="setting-detail">${t(checking ? '檢查中…' : '檢查更新')}</span><span aria-hidden="true">›</span></button>`;
  const groups = [
    ['系統設定', settingRow('cloud', '', cloudNote) + update + settingRow('language', languages[getLanguage()]) + theme + settingRow('backups') + settingRow('author')],
    ['訓練',personal + settingRow('exercises') + progression
      + settingRow('equipment', t('槓鈴、槓片、啞鈴、壺鈴'))
      + settingRow('shortcut', t(profile.shortcutEnabled && !pushEnabled ? '已設定' : '推播、鈴聲與捷徑')) + awake],  ];
  return `<div class="settings-list">${groups.map(([title,html])=>`<section><h2>${t(title)}</h2><div class="settings-group">${html}</div></section>`).join('')}</div>`;
}

function numberSetting(label, name, value, limits, unit = '') {
  return `<label class="setting-field"><span>${t(label)}</span><span class="setting-value"><input type="number" name="${name}" value="${esc(value)}" inputmode="${name === 'birthYear' ? 'numeric' : 'decimal'}" ${limits}>${unit}</span></label>`;
}

export function plateFields(plate, zones) {
  return `<div class="plate-line" data-plate>
    <input aria-label="${t('槓片重量 kg')}" type="number" name="plateWeight" inputmode="decimal" min="0" step="any" value="${esc(plate.weight)}" required>
    <input aria-label="${t('庫存對數')}" type="number" name="platePairs" inputmode="numeric" min="0" step="1" value="${esc(plate.pairs)}" required>
    ${['squat', 'bench'].map(zone => `<label class="rack-membership"><input type="checkbox" name="${zone}"
      aria-label="${t(zoneLabels[zone])}" ${!zones || zones[zone].includes(plate.weight) ? 'checked' : ''}></label>`).join('')}
    <button type="button" class="quiet" data-action="remove-plate" aria-label="${t('移除此種槓片')}">✕</button></div>`;
}

export function profileZones(profile) {
  return {
    squat: plateInventory(profile, 'squat').map(plate => plate.weight),
    bench: plateInventory(profile, 'bench').map(plate => plate.weight),
    lb: dumbbellWeights(profile, 'lb'), kg: dumbbellWeights(profile, 'kg'),
  };
}

function stockChip(weight, unit, kind) {
  return `<button type="button" data-action="remove-${kind}" data-weight="${weight}"
    aria-label="${t('移除 {weight} {unit}', { weight, unit })}">${weight} <span aria-hidden="true">×</span></button>`;
}

function stockFields(weights, unit, kind) {
  const name = kind === 'kettlebell' ? 'newKettlebell' : 'newDumbbell';
  return `<section data-${kind}-zone="${unit}" data-stock-kind="${kind}" data-unit="${unit}"><h3>${unit}</h3>
    <div class="dumbbell-stock">${weights.map(weight => stockChip(weight, unit, kind)).join('')}</div>
    <div class="row"><label class="setting-field"><span>${t('新增重量')}</span>
      <span class="setting-value"><input type="number" name="${name}" inputmode="decimal" min="0" step="any"> ${unit}</span></label>
      <button type="button" class="quiet" data-action="add-${kind}">${t('加入')}</button></div></section>`;
}

export function addStockInput(section) {
  const input = section.querySelector('input');
  const weight = input.valueAsNumber;
  if (!Number.isFinite(weight) || weight <= 0 || section.querySelector(`[data-weight="${weight}"]`)) {
    input.focus();
    throw new Error(t('分區重量必須是相異的正數'));
  }
  const chips = section.querySelector('.dumbbell-stock');
  const next = [...chips.children].find(chip => Number(chip.dataset.weight) > weight);
  const chip = stockChip(weight, section.dataset.unit, section.dataset.stockKind);
  if (next) next.insertAdjacentHTML('beforebegin', chip);
  else chips.insertAdjacentHTML('beforeend', chip);
  input.value = '';
}

function equipmentFields(profile) {
  const zones = profileZones(profile);
  const specialBars = Object.entries(SPECIAL_BAR_LABELS).map(([key, label]) =>
    numberSetting(label, 'bar-' + key, profile.specialBarWeights?.[key], 'min="0" step="any"', 'kg')).join('');
  return `<section class="card"><h2>${t('空槓')}</h2>${numberSetting('槓重', 'barWeight', profile.barWeight, 'min="0" step="any" required', 'kg')}</section>
    <section class="card"><h2>${t('槓片')}</h2><div class="plate-line plate-labels"><span>kg</span><span>${t('對數')}</span><span>${t(zoneLabels.squat)}</span><span>${t(zoneLabels.bench)}</span></div>
    <div id="plate-inventory">${profile.plates.map(plate => plateFields(plate, zones)).join('')}</div>
    <button type="button" class="quiet" data-action="add-plate">${t('＋ 加一種槓片')}</button></section>
    <section class="card"><h2>${t('特殊槓空槓重')}</h2>${specialBars}
    <p class="hint">${t('特殊槓可留白。填入實際空槓重量後，對應動作會在新訓練自動配片。')}</p></section>
    <section class="card"><h2>${t('啞鈴（單顆）')}</h2>
      ${stockFields(zones.lb, 'lb', 'dumbbell')}${stockFields(zones.kg, 'kg', 'dumbbell')}</section>
    <section class="card"><h2>${t('壺鈴庫存（單顆）')}</h2>
      <p class="hint">${t('排課、訓練與臨時加做都從對應單位的壺鈴庫存選重。')}</p>
      ${['kg', 'lb'].map(unit => stockFields(kettlebellWeights(profile, unit), unit, 'kettlebell')).join('')}</section>`;
}

function bodyFields(profile) {
  const choices = [['', '未填'], ['male', '男'], ['female', '女'], ['other', '其他']];
  return `<section class="body-fields"><h2>${t('身體資料')}</h2>${numberSetting('身高', 'height', profile.height, 'min="50" max="250" step="0.1"', 'cm')}
    <label class="setting-field"><span>${t('性別')}</span><select name="sex">${choices.map(([value, label]) => `<option value="${value}" ${value === (profile.sex ?? '') ? 'selected' : ''}>${t(label)}</option>`).join('')}</select></label>
    ${numberSetting('出生年', 'birthYear', profile.birthYear, `min="1900" max="${new Date().getFullYear()}" step="1"`)}
    ${numberSetting('體脂（選填）', 'bodyFat', profile.bodyFat, 'min="1" max="70" step="0.1"', '%')}</section>`;
}

export function exportPreview(kind, markdown, onlyIfCopyFails = false) {
  const week = kind === 'week';
  const label = week ? '預覽週報' : '課表匯出內容';
  return `<details id="${week ? 'week-export' : 'plan-export'}" class="disclosure"${onlyIfCopyFails ? ' hidden' : ''}>
    <summary>${t(label)}</summary><textarea id="${week ? 'weekly-markdown' : 'plan-markdown'}" class="export"
    aria-label="${t(week ? '可選取的匯出文字' : label)}" readonly spellcheck="false">${esc(markdown)}</textarea></details>`;
}

function personalText(name, label, example, value) {
  return `<div class="field"><label for="profile-${name}">${t(label)}</label>
    <textarea id="profile-${name}" name="${name}" rows="2" placeholder="${esc(t(example))}">
${esc(value)}</textarea></div>`;
}

function personalForm(profile) {
  return `<form id="profile-form" data-section="personal">
      ${personalText('trainingGoal', '訓練目標', '例：提升臥推重量，增加上胸肌量。', profile.trainingGoal)}
      ${personalText('background', '訓練習慣', '例：重訓三年，每週四次，每次約九十分鐘。', profile.background)}
      ${personalText('question', '希望得到的回饋', '例：上斜啞鈴臥推什麼時候適合加重？', profile.question)}
      ${bodyFields(profile)}
      <button type="submit" class="primary">${t('儲存個人資料')}</button>
    </form>`;
}

export function personalSettings(profile) {
  return `<section class="card" id="report-profile">${personalForm(profile)}</section>`;
}

export function renderAiSettings({ weekPicker, profile, hasPlanEdits, weeklyMarkdown, planMarkdown, planReply }) {
  return `<section class="card week-card">
    <div class="row between"><h2 class="no-margin">${t('週報')}</h2>${weekPicker}</div>
    <button type="button" class="primary" data-action="copy-week">${t('複製週報')}</button>
    ${exportPreview('week', weeklyMarkdown)}</section>
    <section class="card plan-reply-card"><h2 class="no-margin">${t('貼回課表修改')}</h2>
    <textarea id="plan-reply" rows="5" aria-label="${t('貼回課表修改')}" placeholder="${t('貼上 AI 回覆的「【課表修改】」那一段')}" spellcheck="false">
${esc(planReply)}</textarea>
    <button type="button" class="primary" data-action="show-plan-reply">${t('查看修改')}</button></section>
    <details class="card disclosure" id="report-profile"><summary>${t('個人資料')}</summary>
    ${personalForm(profile)}
    </details>
    <section class="card ai-exports"><button type="button" data-action="copy-plan">${t('複製目前課表')}</button>
    ${hasPlanEdits ? `<p class="hint">${t('課表頁有未儲存的修改，這裡複製已儲存版本')}</p>` : ''}
    ${exportPreview('plan', planMarkdown)}</section>`;
}

export function renderSettingForm(page, profile, extra = '') {
  let fields;
  if (page === 'equipment') fields = equipmentFields(profile);
  else if (page === 'shortcut') {
    fields = `<section class="card"><label class="field"><span>${t('App 內休息提示音')}</span>
        <select name="restSound">${REST_SOUND_IDS.map(id => `<option value="${id}" ${id === (profile.restSound ?? DEFAULT_REST_SOUND) ? 'selected' : ''}>${t(restSoundNames[id])}</option>`).join('')}</select></label>
      <button type="button" data-action="preview-rest-sound">${t('試聽')}</button></section>
      <section class="card rest-reminder-info"><h2>${t('組間休息結束時')}</h2>
      <p><span aria-hidden="true">🔊</span> ${t('App 開著時響鈴')}</p>
      <p><span aria-hidden="true">🔔</span> ${t('切到背景或螢幕鎖定時發通知')}</p>
      <p id="rest-push-hint" class="hint" role="status"></p></section>
      <details class="card disclosure" id="shortcut-settings" open><summary>${t('iPhone 捷徑')}</summary><div id="shortcut-actions" class="row">${extra}</div>
      <label class="check"><input type="checkbox" name="shortcutEnabled" ${profile.shortcutEnabled ? 'checked' : ''}>${t('確認一組後同時開 iPhone 計時器')}</label>
      <p class="hint">${t('想在螢幕鎖定時用內建鈴聲，可在「時鐘 → 計時器 → 當計時結束」選音，再用捷徑測試 5 秒。')}</p>
      <label class="field"><span>${t('捷徑名稱')}</span><input name="shortcutName" value="${esc(profile.shortcutName)}" required></label></details>`;
  } else throw new Error(t('找不到這一頁的設定。'));
  return `<form id="profile-form" data-section="${page}">${fields}
    <div class="setting-save"><button type="submit" class="primary">${t('儲存')}</button></div></form>`;
}

export function readProfilePatch(form, savedProfile) {
  const inputs = form.elements;
  const num = input => input.value === '' ? null : Number(input.value);
  // Textareas normalize line endings. Keep imported free text verbatim when another field is saved.
  const text = name => {
    const original = savedProfile[name] ?? '';
    return inputs[name].value === original.replace(/\r\n?/g, '\n') ? original : inputs[name].value;
  };
  switch (form.dataset.section) {
    case 'personal':
      return { trainingGoal: text('trainingGoal'), background: text('background'), question: text('question'),
        height: num(inputs.height), sex: inputs.sex.value || null, birthYear: num(inputs.birthYear), bodyFat: num(inputs.bodyFat) };
    case 'equipment': {
      const rows = [...form.querySelectorAll('[data-plate]')];
      const plates = rows.map(row => ({ weight: num(row.querySelector('[name=plateWeight]')), pairs: num(row.querySelector('[name=platePairs]')) }));
      const equipmentZones = {};
      for (const zone of ['squat', 'bench']) {
        equipmentZones[zone] = plates.filter((_, i) => rows[i].querySelector(`[name=${zone}]`).checked).map(plate => plate.weight);
      }
      const bellStock = {};
      for (const section of form.querySelectorAll('[data-stock-kind]')) {
        const list = [...section.querySelectorAll('[data-weight]')].map(chip => Number(chip.dataset.weight));
        const pending = num(section.querySelector('input'));
        if (pending !== null) list.push(pending);
        const stock = section.dataset.stockKind === 'kettlebell' ? bellStock : equipmentZones;
        stock[section.dataset.unit] = list.sort((a, b) => a - b);
      }
      const specialBarWeights = {};
      for (const key of Object.keys(SPECIAL_BAR_LABELS)) {
        const kg = num(inputs['bar-' + key]);
        if (kg != null) specialBarWeights[key] = kg;
      }
      const patch = { barWeight: num(inputs.barWeight), plates, equipmentZones };
      if (['kg', 'lb'].some(unit => JSON.stringify(bellStock[unit]) !== JSON.stringify(kettlebellWeights(savedProfile, unit)))) {
        patch.kettlebellWeights = bellStock;
      }
      if (Object.keys(SPECIAL_BAR_LABELS).some(key => specialBarWeights[key] !== savedProfile.specialBarWeights?.[key])) {
        patch.specialBarWeights = specialBarWeights;
      }
      return patch;
    }
    case 'shortcut':
      return { restSound: inputs.restSound.value, shortcutEnabled: inputs.shortcutEnabled.disabled ? savedProfile.shortcutEnabled : inputs.shortcutEnabled.checked, shortcutName: inputs.shortcutName.value };
    default: throw new Error(t('找不到這一頁的設定。'));
  }
}
