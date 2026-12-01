const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g,
  char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

export const settingTitles = {
  cloud: '雲端同步', body: '身體資料', background: '訓練背景', question: '匯出結尾提問',
  equipment: '槓鈴與槓片', shortcut: '休息計時與捷徑', backups: '備份與還原',
};

function settingRow(page, detail = '', note = '') {
  return `<button type="button" class="setting-row" data-action="open-setting" data-section="${page}">
    <span>${settingTitles[page]}${note}</span>
    <span class="setting-detail">${escapeHTML(detail)}</span><span aria-hidden="true">›</span></button>`;
}

export function settingsList(profile, latestWeight, cloudNote) {
  const body = [latestWeight == null ? '' : `${latestWeight} kg`, profile.height == null ? '' : `${profile.height} cm`].filter(Boolean).join(' · ');
  const groups = [
    settingRow('cloud', '', cloudNote),
    settingRow('body', body || '未填') + settingRow('background', '', '<small>匯出時帶上</small>') + settingRow('question'),
    settingRow('equipment', `槓 ${profile.barWeight} kg`) + settingRow('shortcut', profile.shortcutEnabled ? '已設定' : '未開啟'),
    settingRow('backups') + '<button type="button" class="setting-row update-check" data-action="check-update"><span>App 版本</span><span class="setting-detail">檢查更新</span><span aria-hidden="true">›</span></button>',
  ];
  return `<div class="settings-list">${groups.map(html => `<div class="settings-group">${html}</div>`).join('')}</div>`;
}

function numberSetting(label, name, value, limits, unit = '') {
  return `<label class="setting-field"><span>${label}</span><span class="setting-value"><input type="number" name="${name}" value="${escapeHTML(value)}" inputmode="${name === 'birthYear' ? 'numeric' : 'decimal'}" ${limits}>${unit}</span></label>`;
}

export function plateFields(plate) {
  return `<div class="plate-line" data-plate>
    <input aria-label="槓片重量 kg" type="number" name="plateWeight" inputmode="decimal" min="0" step="any" value="${escapeHTML(plate.weight)}" required>
    <input aria-label="庫存對數" type="number" name="platePairs" inputmode="numeric" min="0" step="1" value="${escapeHTML(plate.pairs)}" required>
    <button type="button" class="quiet" data-action="remove-plate" aria-label="移除此種槓片">✕</button></div>`;
}

function equipmentFields(profile) {
  return `<section class="card">${numberSetting('槓重', 'barWeight', profile.barWeight, 'min="0" step="any" required', 'kg')}</section>
    <section class="card"><h2>可用槓片</h2><div class="plate-line plate-labels"><span>kg</span><span>對數</span></div>
    <div id="plate-inventory">${profile.plates.map(plateFields).join('')}</div>
    <button type="button" class="quiet" data-action="add-plate">＋ 加一種槓片</button></section>`;
}

function bodyFields(profile) {
  const choices = [['', '未填'], ['male', '男'], ['female', '女'], ['other', '其他']];
  return `<section class="card body-fields">${numberSetting('身高', 'height', profile.height, 'min="50" max="250" step="0.1"', 'cm')}
    <label class="setting-field"><span>性別</span><select name="sex">${choices.map(([value, label]) => `<option value="${value}" ${value === (profile.sex ?? '') ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
    ${numberSetting('出生年', 'birthYear', profile.birthYear, `min="1900" max="${new Date().getFullYear()}" step="1"`)}
    ${numberSetting('體脂（選填）', 'bodyFat', profile.bodyFat, 'min="1" max="70" step="0.1"', '%')}</section>`;
}

export function renderSettingForm(page, profile, extra = '') {
  let fields;
  if (page === 'equipment') fields = equipmentFields(profile);
  else if (page === 'body') fields = bodyFields(profile) + extra;
  else if (page === 'shortcut') {
    fields = `<section class="card"><div id="shortcut-actions" class="row">${extra}</div>
      <label class="check"><input type="checkbox" name="shortcutEnabled" ${profile.shortcutEnabled ? 'checked' : ''}>確認一組後同時開 iPhone 計時器</label>
      <label class="field"><span>捷徑名稱</span><input name="shortcutName" value="${escapeHTML(profile.shortcutName)}" required></label></section>`;
  } else {
    const label = page === 'background' ? '每週匯出會帶上這段背景' : settingTitles[page];
    fields = `<section class="card"><textarea aria-label="${label}" name="${page}" rows="${page === 'question' ? 4 : 8}">${escapeHTML(profile[page])}</textarea></section>`;
  }
  return `<form id="profile-form" data-section="${page}">${fields}
    <div class="setting-save"><button type="submit" class="primary">儲存</button></div></form>`;
}

export function readProfilePatch(form) {
  const inputs = form.elements;
  const num = input => input.value === '' ? null : Number(input.value);
  switch (form.dataset.section) {
    case 'body':
      return { height: num(inputs.height), sex: inputs.sex.value || null, birthYear: num(inputs.birthYear), bodyFat: num(inputs.bodyFat) };
    case 'equipment':
      return { barWeight: num(inputs.barWeight), plates: [...form.querySelectorAll('[data-plate]')].map(row => ({
        weight: num(row.querySelector('[name=plateWeight]')), pairs: num(row.querySelector('[name=platePairs]')),
      })) };
    case 'shortcut':
      return { shortcutEnabled: inputs.shortcutEnabled.checked, shortcutName: inputs.shortcutName.value };
    case 'background': return { background: inputs.background.value };
    case 'question': return { question: inputs.question.value };
    default: throw new Error('找不到這一頁的設定。');
  }
}
