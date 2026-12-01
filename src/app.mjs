import * as core from './core.mjs';
import { createRestTimer, firstEffectiveConfirmation, shortcutURL } from './rest.mjs';
import { calculatePlates } from './plates.mjs';
import { historyCharts } from './history.mjs';
import { openStore, exportJSON } from './storage.mjs';
import { createSupabaseClient } from './supabase.mjs';
import { createSyncController } from './sync.mjs';
import { createCloudUI } from './cloud-ui.mjs';

const MUSCLES = core.MUSCLES;
const MODES = { reps: '重量×次數', steps: '重量×步數', seconds: '重量×秒數', distance: '重量×距離', time: '只記秒數' };
const UNITS = { reps: '次數', steps: '步數', seconds: '秒數', distance: '公尺', time: '秒數' };
const BASES = core.WEIGHT_BASES;
// 填入使用者分享的 iCloud 捷徑網址後，「我的資料」才會顯示加入按鈕。
const SHORTCUT_SHARE_URL = 'https://www.icloud.com/shortcuts/08bafa786bb14c8c85b5349d7381dba2';
const STATUSES = { 'not-done': '未完成', met: '達標', unmet: '未達標', 'no-target': '無目標', 'unknown-weight': '重量未填，無法判定' };
const main = document.querySelector('#main');
const dialog = document.querySelector('#exercise-dialog');
const summaryDialog = document.querySelector('#session-summary');
const plateDialog = document.querySelector('#plate-calculator');
const restBar = document.querySelector('#rest-bar');
let soundContext, restRefresh;
let timerStorage;
try { timerStorage = window.sessionStorage; } catch { /* 私密模式可保留頁面內倒數。 */ }
const restTimer = createRestTimer({ storage: timerStorage, onElapsed: playRestTone });

function prepareRestTone() {
  try {
    const AudioContext = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContext) return;
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    soundContext ??= new AudioContext();
    if (soundContext.state === 'suspended') soundContext.resume().catch(() => {});
  } catch { /* 音效不可用時仍顯示到時狀態。 */ }
}
function playRestTone() {
  if (soundContext?.state !== 'running' || document.hidden) return;
  const oscillator = soundContext.createOscillator();
  const gain = soundContext.createGain();
  const at = soundContext.currentTime;
  oscillator.frequency.value = 740;
  gain.gain.setValueAtTime(0.075, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + 0.16);
  oscillator.connect(gain); gain.connect(soundContext.destination);
  oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  oscillator.start(at); oscillator.stop(at + 0.17);
}
function refreshRest() {
  clearTimeout(restRefresh);
  const timer = restTimer.read();
  restBar.hidden = !timer;
  if (!timer) { delete restBar.dataset.endsAt; return; }
  restBar.dataset.endsAt = String(timer.endsAt);
  restBar.classList.toggle('finished', timer.finished);
  restBar.querySelector('#rest-label').textContent = timer.finished ? '休息結束' : '休息';
  restBar.querySelector('#rest-time').textContent = `${Math.floor(timer.remaining / 60)}:${String(timer.remaining % 60).padStart(2, '0')}`;
  if (!document.hidden) restRefresh = setTimeout(refreshRest, 250);
}
function startRestAfterSave(row) {
  const seconds = row.exercise.restSeconds;
  restTimer.start(seconds, Date.parse(row.confirmedAt));
  refreshRest();
  if (state.profile.shortcutEnabled && /iPhone|iPod|iPad/.test(navigator.userAgent)) {
    const link = document.querySelector('#rest-shortcut');
    link.href = shortcutURL(state.profile.shortcutName, seconds);
    link.click();
  }
}
function positionRestControls() {
  const root = document.documentElement;
  const viewport = window.visualViewport;
  const bottom = viewport ? Math.max(0, root.clientHeight - viewport.height - viewport.offsetTop) : 0;
  root.style.setProperty('--viewport-bottom', `${bottom}px`);
  root.style.setProperty('--viewport-top', `${viewport?.offsetTop ?? 0}px`);
  root.style.setProperty('--nav-height', `${document.querySelector('.bottom-nav').offsetHeight}px`);
  root.style.setProperty('--rest-height', `${restBar.offsetHeight}px`);
}
const dockObserver = new ResizeObserver(positionRestControls);
dockObserver.observe(document.querySelector('.bottom-nav')); dockObserver.observe(restBar);
window.visualViewport?.addEventListener('resize', positionRestControls);
window.visualViewport?.addEventListener('scroll', positionRestControls);
window.addEventListener('pageshow', refreshRest);
let state, store, activeSession = null, planDraft = null, selectedPlanDay = 1, modalContext = null;
// state 在寫入完成前就可能更新；捷徑操作以最後一次成功保存的設定為準。
let savedProfile;
let tab = 'training', exerciseList = false, noticeTimer, backups = [], weekDate = localDate();
let saveQueue = Promise.resolve();
let exerciseSearch = '';
const openMuscles = new Set();
const weightColumns = new Map();
let localEditVersion = 0;
let displayedCharts = [];
let savedPlan = null;
const saveFeedback = new WeakMap();
let syncController;
const cloudUI = createCloudUI({
  getController: () => syncController,
  beforeAction: () => saveQueue,
  onError: message => notify(message, true),
});

function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function esc(value) { return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])); }
function number(value) { return value === '' || value == null ? null : Number(value); }
function clone(value) { return structuredClone(value); }
function uid(prefix) { return `${prefix}-${crypto.randomUUID()}`; }
function program() { return core.currentProgram(state); }
function exercise(id) { return state.exercises.find(item => item.id === id); }
function field(label, name, value, options = '') { return `<label class="field"><span>${esc(label)}</span><input name="${esc(name)}" value="${esc(value)}" ${options}></label>`; }
function numeric(label, name, value, options = '') { return field(label, name, value, `type="number" inputmode="decimal" min="0" step="any" ${options}`); }
function weightField(label, value, move, attributes) {
  return field(label, 'weight', value, `type="number" ${move.weightBasis === 'added' && move.mode !== 'time' ? 'inputmode="text"' : 'inputmode="decimal" min="0"'} step="any" ${attributes}`);
}
function rpeField(name, value, options = '') { return field('RPE', name, value, `type="number" inputmode="decimal" min="6" max="10" step="0.5" placeholder="可留白" ${options}`); }
function options(entries, selected) { return Object.entries(entries).map(([value, label]) => `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(label)}</option>`).join(''); }
function setSaveStatus(message, failed = false) {
  const status = document.querySelector('#save-status');
  status.textContent = message;
  status.classList.toggle('error', failed);
  status.dataset.saved = String(message === '本機已存');
}
function notify(message, error = false) {
  clearTimeout(noticeTimer);
  const element = document.querySelector('#notice');
  element.hidden = false; element.textContent = message; element.classList.toggle('error', error);
  if (!error) noticeTimer = setTimeout(() => { element.hidden = true; }, 6500);
}
function showSaved(button) {
  if (!button) return;
  const previous = saveFeedback.get(button);
  clearTimeout(previous?.timer);
  const label = previous?.label ?? button.textContent;
  button.textContent = '已儲存 ✓';
  const timer = setTimeout(() => { button.textContent = label; saveFeedback.delete(button); }, 2000);
  saveFeedback.set(button, { label, timer });
}
function updatePlanSaveNote() {
  const note = main.querySelector('.unsaved-note');
  if (!note) return;
  const validInputs = !main.querySelector('.set-editor input:invalid, #day-count:invalid');
  const sameDayCount = Number(main.querySelector('#day-count').value) === planDraft.length;
  note.textContent = validInputs && sameDayCount && JSON.stringify(planDraft) === savedPlan ? '已儲存' : '編輯後請儲存課表';
}
function valid(element, selector = 'input:invalid, textarea:invalid, select:invalid') {
  const invalid = element.querySelector(selector);
  if (invalid) { invalid.reportValidity(); return false; }
  return true;
}
function validPlan() {
  const invalid = main.querySelector('.set-editor input:invalid, #day-count:invalid');
  if (invalid) { invalid.reportValidity(); return false; }
  return true;
}
function persist(next) {
  const editVersion = ++localEditVersion;
  state = { ...next, meta: { ...next.meta, updatedAt: new Date().toISOString() } };
  const snapshot = clone(state);
  setSaveStatus('正在保存…');
  saveQueue = saveQueue.catch(() => {}).then(async () => {
    const saved = await store.save(snapshot);
    savedProfile = saved.profile;
    const shortcutActions = main.querySelector('#shortcut-actions');
    if (shortcutActions) shortcutActions.innerHTML = renderShortcutActions(savedProfile);
    syncController?.saved().catch(error => notify(error.message, true));
    if (editVersion === localEditVersion) {
      setSaveStatus('本機已存');
    }
  }).catch(error => {
    setSaveStatus('保存失敗', true);
    notify(`本機保存失敗，輸入仍保留在畫面。請先匯出 JSON 備份：${error.message}`, true);
    throw error;
  });
  return saveQueue;
}
function ensureDraft() { if (!planDraft) planDraft = clone(program().days); }
function renderPageHeader() {
  const header = document.querySelector('.app-header');
  header.hidden = tab === 'training' && Boolean(activeSession);
  const inList = tab === 'plan' && exerciseList;
  const pageNames = { training: '訓練', plan: '課表', history: '歷史', profile: '設定' };
  document.querySelector('#page-title').textContent = inList ? '動作清單' : pageNames[tab];
  const action = document.querySelector('#page-action');
  action.hidden = tab !== 'plan';
  if (tab === 'plan') {
    action.dataset.action = inList ? 'close-exercises' : 'exercise-list';
    action.textContent = inList ? '回課表' : '動作清單';
  } else {
    delete action.dataset.action;
  }
}
function render() {
  renderPageHeader();
  document.querySelectorAll('[data-tab]').forEach(button => {
    const selected = button.dataset.tab === tab;
    button.classList.toggle('active', selected); button.setAttribute('aria-current', selected ? 'page' : 'false');
  });
  const views = { training: renderTraining, plan: renderPlan, history: renderHistory, profile: renderProfile };
  main.innerHTML = cloudUI.renderConflict() + views[tab]();
  updatePlanSaveNote();
}
function rpeGuide() { return `<details class="rpe-guide"><summary>RPE 對照說明</summary><p>10：無法再做　9：還能做 1 下　8：還能做 2 下　7：還能做 3 下　6：還能做 4 下。可用 0.5 表達兩級之間的感受；也可留白。步數、秒數與距離型動作，填寫主觀吃力程度。</p></details>`; }
function actualText(row) {
  const actual = row.actual;
  const weight = row.exercise.mode === 'time' || row.exercise.weightBasis === 'bodyweight' ? '徒手' : actual.weight == null ? (row.exercise.weightBasis === 'added' ? '徒手' : '重量未填') : `${actual.weight} kg`;
  return `${weight} × ${actual.value ?? '—'} ${UNITS[row.exercise.mode]}＠${actual.rpe ?? ''}`;
}
function recentText(exerciseId, excludedId = null) {
  const session = [...state.sessions].filter(item => item.id !== excludedId && item.rows.some(row => row.exercise.id === exerciseId && core.rowStatus(row).done)).sort((a, b) => b.date.localeCompare(a.date) || state.sessions.indexOf(b) - state.sessions.indexOf(a))[0];
  if (!session) return '尚無記錄';
  const rows = session.rows.filter(row => row.exercise.id === exerciseId && core.rowStatus(row).done);
  return `${session.date}｜${rows.map(row => `${row.side ? `${row.side === 'left' ? '左' : '右'} ` : ''}${actualText(row)}`).join('；')}`;
}
function renderExerciseNote(move) {
  return move.note ? `<p class="hint exercise-note">${esc(move.note)}</p>` : '';
}
function shortDate(date) {
  const [year, month, day] = date.split('-').map(Number);
  return year === new Date().getFullYear() ? `${month}/${day}` : `${year}/${month}/${day}`;
}
function datePill(label, caption, date, attributes) {
  return `<label class="picker-pill"><span class="pill-face" aria-hidden="true"><span class="pill-caption">${esc(caption)}</span></span>
    <input type="date" aria-label="${esc(label)}" value="${esc(date)}" ${attributes} required></label>`;
}
function trainingDateCaption(date) {
  if (!date) return '選擇日期';
  return date === localDate() ? `今天 ${shortDate(date)}` : shortDate(date);
}
function dayExercises(day) {
  return day.items.map(item => exercise(item.exerciseId).name).join(' · ') || '先在課表加入動作';
}
function otherTrainingDays(days, selectedDay) {
  const lastDates = new Map();
  for (const session of state.sessions) {
    if (session.counted && session.date > (lastDates.get(session.day) || '')) lastDates.set(session.day, session.date);
  }
  const ordered = [...days.slice(selectedDay), ...days.slice(0, selectedDay - 1)];
  return ordered.map(day => {
    const lastDate = lastDates.get(day.day);
    return `<button type="button" class="card day-card" data-action="start-day" data-day="${day.day}">
      <strong>${core.trainingDayLabel(day.day)}</strong><span>${lastDate ? `上次 ${shortDate(lastDate)}` : '還沒做過'}</span>
      <small>${esc(dayExercises(day))}</small></button>`;
  }).join('');
}
function renderTraining() {
  if (activeSession) return renderSession();
  const days = program().days;
  const next = core.nextDay(state);
  const today = localDate();
  const unfinished = state.sessions.filter(session => !session.ended).reverse().sort((a, b) => b.date.localeCompare(a.date));
  return `<section class="card hero home-hero"><h2>${core.trainingDayLabel(next)}</h2>
    <p class="muted home-exercises">${esc(dayExercises(days[next - 1]))}</p>
    <form id="start-form"><div class="home-choices">
      <label class="picker-pill"><span class="pill-face" aria-hidden="true"><span class="pill-caption">${core.trainingDayLabel(next)}</span></span>
        <select name="day" aria-label="這次做哪一天">${days.map(day => `<option value="${day.day}" ${day.day === next ? 'selected' : ''}>${core.trainingDayLabel(day.day)}</option>`).join('')}</select></label>
      ${datePill('訓練日期', trainingDateCaption(today), today, 'name="date"')}
      <button type="button" class="edit-day-pill" data-action="go-plan"><span>編輯課表</span></button></div>
      <button class="primary start-training" type="submit">開始訓練</button></form></section>
    ${days.length > 1 ? `<section class="other-days"><h2>其他訓練日</h2><div id="other-training-days">${otherTrainingDays(days, next)}</div></section>` : ''}
    ${unfinished.length ? `<section class="unfinished-sessions"><h2>尚未結束的訓練</h2>${unfinished.map(session => {
      const { actual, planned } = core.sessionSummary(session);
      return `<button type="button" class="card day-card resume-card" data-action="open-session" data-id="${esc(session.id)}">
        <strong>${shortDate(session.date)} · ${core.trainingDayLabel(session.day)}</strong><small>已記 ${actual}／${planned} 組</small><span aria-hidden="true">›</span></button>`;
    }).join('')}</section>` : ''}`;
}
const sessionUnits = { reps: '次', steps: '步', seconds: '秒', time: '秒', distance: '公尺' };
const invalidSessionFields = '[data-actual]:invalid, [data-session-field]:invalid';
const sessionWeightLabels = { barbell: '槓鈴 kg', dumbbell: '單顆 kg', machine: '器械 kg', added: '額外 kg' };
function addedWeightVisible(itemId, move, previous) {
  if (!weightColumns.has(itemId)) {
    const hasLoad = weight => weight != null && weight !== 0;
    const visible = previous?.rows.some(row => hasLoad(row.actual.weight)) || activeSession.rows.some(row =>
      row.exercise.id === move.id && row.exercise.mode === move.mode && row.exercise.weightBasis === 'added' &&
      (hasLoad(row.target.weight) || hasLoad(row.actual.weight)));
    weightColumns.set(itemId, visible);
  }
  return weightColumns.get(itemId);
}
function previousSetText(row) {
  const { weight, value, rpe } = row.actual;
  const showWeight = row.exercise.mode !== 'time' && row.exercise.weightBasis !== 'bodyweight';
  const load = weight ?? (row.exercise.weightBasis === 'added' ? '徒手' : '重量未填');
  return `${showWeight ? `${load}×` : ''}${value}${rpe == null ? '' : `＠${rpe}`}`;
}
const prBadge = '<small class="pr-badge" aria-label="個人紀錄">PR</small>';
function renderSession() {
  const records = core.personalRecords(state.sessions).get(activeSession.id);
  const groups = new Map((activeSession.plannedItems || []).map(item => [item.id, []]));
  for (const row of activeSession.rows) {
    if (!groups.has(row.itemId)) groups.set(row.itemId, []);
    groups.get(row.itemId).push(row);
  }
  const content = [...groups].map(([itemId, rows]) => {
    const move = rows[0]?.exercise ?? activeSession.plannedItems.find(item => item.id === itemId).exercise;
    const previous = core.previousExercise(state.sessions, activeSession, move);
    const adjustable = move.mode !== 'time' && move.weightBasis === 'added';
    const showWeight = move.mode !== 'time' && (!adjustable || addedWeightVisible(itemId, move, previous));
    const weightLabel = showWeight ? sessionWeightLabels[move.weightBasis] : '';
    const formal = rows.filter(row => !row.warmup);
    const setIds = [...new Set(formal.map(row => row.setId))];
    const headers = `<div class="set-grid set-columns" aria-hidden="true">
      <span class="col-set">組</span><span class="col-previous">上次</span>
      ${weightLabel ? `<span class="col-weight">${weightLabel}</span>` : ''}
      <span class="col-value">${sessionUnits[move.mode]}</span><span class="col-rpe">RPE</span><span class="col-confirm">✓</span>
    </div>`;
    return `<section class="card session-heading ${weightLabel ? 'with-weight' : 'no-weight'}" data-item-id="${esc(itemId)}">
      <div class="session-title"><h2>${esc(move.name)}</h2><div class="session-tools">
        ${move.weightBasis === 'barbell' && weightLabel ? `<button type="button" class="plate-toggle" data-action="open-plates" data-id="${esc(itemId)}" aria-haspopup="dialog">槓片</button>` : ''}
        ${adjustable ? `<button type="button" data-action="toggle-weight" data-id="${esc(itemId)}" aria-expanded="${Boolean(weightLabel)}">＋負重／輔助</button>` : ''}
        <button type="button" class="quiet options" data-action="session-options" data-id="${esc(itemId)}" aria-label="${esc(move.name)}動作選項">⋯</button></div></div>
      ${renderExerciseNote(move)}${formal.length ? headers : ''}
      ${rows.map(row => row.warmup
        ? (row.confirmed ? `<p class="hint">熱身 · ${esc(core.formatRow(row))}</p>` : '')
        : renderSessionRow(row, setIds.indexOf(row.setId) + 1, weightLabel, previous?.byRowId.get(row.id), records?.has(row.id))).join('')}
      <button type="button" class="add-session-set" data-action="add-session-set" data-id="${esc(itemId)}">＋ 加一組</button></section>`;
  }).join('');
  return `<header class="session-toolbar">
    <button type="button" class="quiet" data-action="leave-session">‹ 返回</button>
    <div class="session-progress"><h1>${core.trainingDayLabel(activeSession.day)}</h1>
      <div id="session-totals">${renderSessionTotals()}</div></div>
    <button type="button" class="primary" data-action="end-session">結束</button>
  </header><div class="session-card">${content || '<p class="empty">這天還沒有計畫組。</p>'}
    <section class="card session-details"><h3>臨時加做</h3><form id="extra-form" class="row"><label class="field grow"><span>動作名稱</span><input name="exerciseName" list="exercise-names" placeholder="輸入或選擇動作" required autocomplete="off"></label><button type="submit">加一組</button></form>
    <datalist id="exercise-names">${state.exercises.map(item => `<option value="${esc(item.name)}"></option>`).join('')}</datalist>
    <div class="soft-divider"></div>
    <div class="form-grid">${numeric('本次體重（kg）', 'bodyweight', activeSession.bodyweight, 'data-session-field="bodyweight"')}
      ${numeric('手動時長（分）', 'manualDuration', activeSession.manualDuration, 'data-session-field="manualDuration" placeholder="自動計算"')}
      <label class="field wide"><span>本次備註</span><textarea name="notes" data-session-field="notes" placeholder="記下今天的感受">${esc(activeSession.notes)}</textarea></label></div>
    ${rpeGuide()}</section></div>`;
}
function renderSessionTotals() {
  const summary = core.sessionSummary(activeSession);
  const duration = core.sessionDuration(activeSession);
  const minutes = Math.round(duration);
  const clock = duration == null ? '—' : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
  return `<span aria-label="時長 ${clock}">${clock}</span>・<span>完成 ${summary.planned - summary.incomplete}／${summary.planned}</span>`;
}
function refreshSessionTotals() {
  const totals = main.querySelector('#session-totals');
  if (activeSession && totals) totals.innerHTML = renderSessionTotals();
}
function renderSessionRow(row, setIndex, weightLabel, previous, isRecord) {
  const result = core.rowStatus(row);
  const setLabel = `${setIndex}${row.side ? (row.side === 'left' ? '左' : '右') : ''}`;
  const id = esc(row.id);
  const previousCell = previous
    ? `<button type="button" data-action="use-previous" data-id="${id}" aria-label="第 ${setLabel} 組帶入上次 ${esc(previousSetText(previous))}">${esc(previousSetText(previous))}</button>`
    : '—';
  const weight = weightLabel ? `<div class="col-weight">${weightField(weightLabel, row.actual.weight, row.exercise,
    `data-actual="weight" placeholder="${row.exercise.weightBasis === 'added' ? '徒手' : '重量未填'}"`)}</div>` : '';
  return `<div class="set-grid session-row ${result.done ? 'done' : ''}" data-row="${id}">
    <button type="button" class="col-set set-number" aria-pressed="${row.failed}" aria-label="第 ${setLabel} 組失敗" aria-describedby="set-marks-${id}" data-action="toggle-failed" data-id="${id}"><span class="set-index">${setLabel}</span><span class="set-marks" id="set-marks-${id}">${isRecord ? prBadge : ''}${row.failed ? '<small class="failed-badge">✗失敗</small>' : ''}${row.added ? '<small class="extra-badge">加做</small>' : ''}</span></button>
    <div class="col-previous">${previousCell}</div>${weight}
    <div class="col-value">${numeric(sessionUnits[row.exercise.mode], 'value', row.actual.value, 'data-actual="value"')}</div>
    <div class="col-rpe">${field('RPE', 'rpe', row.actual.rpe, `type="number" inputmode="decimal" min="6" max="10" step="0.5" placeholder="${esc(row.target.rpe)}" data-actual="rpe"`)}</div>
    <div class="col-confirm"><button type="button" class="confirm" aria-label="第 ${setLabel} 組${result.done ? '更新' : '確認'}" data-action="confirm-row" data-id="${id}">${result.done ? '✓' : ''}</button></div>
    <small class="row-status">${result.done ? STATUSES[result.status] : ''}</small>
  </div>`;
}
function renderPlan() {
  if (exerciseList) return renderExercises();
  ensureDraft();
  const day = planDraft.find(item => item.day === selectedPlanDay) || planDraft[0]; selectedPlanDay = day.day;
  return `<section class="card"><div class="row between"><label class="field short"><span>一週幾練</span><input type="number" name="dayCount" min="1" max="7" step="1" value="${planDraft.length}" inputmode="numeric" id="day-count"></label><button type="button" data-action="resize-plan">調整天數</button></div></section><div class="day-tabs" aria-label="選擇課表天數">${planDraft.map(item => `<button type="button" data-action="select-plan-day" data-day="${item.day}" class="${item.day === day.day ? 'selected' : ''}">${core.trainingDayLabel(item.day)}</button>`).join('')}</div><section class="card">${day.items.map((item, index) => renderPlanItem(item, index)).join('') || '<p class="empty">加入這一天的第一個動作。</p>'}<div class="soft-divider"></div><form id="add-plan-form" class="row"><label class="field grow"><span>新增動作</span><input name="exerciseName" list="exercise-names" placeholder="打字輸入或選擇曾用動作" autocomplete="off" required></label><button type="submit">加入課表</button></form><datalist id="exercise-names">${state.exercises.map(item => `<option value="${esc(item.name)}"></option>`).join('')}</datalist>${rpeGuide()}</section><div class="plan-save"><span class="unsaved-note">編輯後請儲存課表</span><button type="button" class="primary" data-action="save-plan">儲存課表</button></div>`;
}
function renderPlanItem(item, index) {
  const move = exercise(item.exerciseId);
  return `<section class="plan-item" data-item="${esc(item.id)}"><div class="row between plan-item-heading"><div><h3>${index + 1}. ${esc(move.name)}</h3><p class="hint">${esc(MODES[move.mode])} · ${esc(BASES[move.weightBasis])}${move.unilateral ? ' · 左右分開記錄' : ''}</p></div><div class="row compact"><button type="button" class="small quiet" data-action="move-item" data-direction="-1" data-id="${esc(item.id)}" aria-label="將${esc(move.name)}往上移">↑</button><button type="button" class="small quiet" data-action="move-item" data-direction="1" data-id="${esc(item.id)}" aria-label="將${esc(move.name)}往下移">↓</button><button type="button" class="small quiet" data-action="remove-item" data-id="${esc(item.id)}">移除</button></div></div>${(move.mode === 'time' || move.weightBasis === 'bodyweight') && item.sets.some(set => set.weight != null) ? '<p class="hint">這個動作目前記為徒手或只記秒數；仍保留原重量目標，可在下方自行清空。</p>' : ''}${item.sets.map((set, setIndex) => set.warmup ? `<p class="hint">原有熱身組（不計入合計）：${esc(core.formatRow({ exercise: move, target: set }, true))}</p>` : `<div class="set-editor" data-set="${esc(set.id)}"><div class="set-top"><span class="set-name">第 ${setIndex + 1} 組${move.unilateral ? '（左右各一筆）' : ''}</span><button type="button" class="small quiet" data-action="remove-set" data-item-id="${esc(item.id)}" data-id="${esc(set.id)}" aria-label="移除${esc(move.name)}第${setIndex + 1}組">移除此組</button></div><div class="set-fields">${numeric(`目標${UNITS[move.mode]}`, 'value', set.value, 'data-plan-field="value"')}${(move.mode === 'time' || move.weightBasis === 'bodyweight') && set.weight == null ? '' : weightField('目標重量 kg', set.weight, move, 'data-plan-field="weight"')}${rpeField('rpe', set.rpe, 'data-plan-field="rpe"')}</div></div>`).join('') || '<p class="hint">尚未設定組數；次數、重量與目標 RPE 可自行填寫。</p>'}<button type="button" class="small" data-action="add-set" data-id="${esc(item.id)}">＋ 新增一組</button>${move.mode === 'reps' ? `<div class="quick-buttons"><span class="hint">快速新增：</span>${[[3,5],[4,4],[5,3]].map(([count,value]) => `<button type="button" data-action="quick-sets" data-id="${esc(item.id)}" data-count="${count}" data-value="${value}">${count}×${value}</button>`).join('')}</div>` : ''}</section>`;
}
function exerciseGroups() {
  const query = exerciseSearch.trim().toLowerCase();
  const groups = MUSCLES.map(muscle => {
    const moves = state.exercises.filter(move => move.muscle === muscle && move.name.toLowerCase().includes(query));
    if (!moves.length) return '';
    const buttons = moves.map(move => `<button type="button" class="exercise-button" data-action="edit-exercise" data-id="${esc(move.id)}"><span><strong>${esc(move.name)}</strong><small>${esc(MODES[move.mode])} · ${esc(BASES[move.weightBasis])}${move.unilateral ? ' · 單側' : ''}</small><small>最近：${esc(recentText(move.id))}</small></span><span aria-hidden="true">›</span></button>`).join('');
    return `<details class="exercise-group" data-muscle="${esc(muscle)}" ${query || openMuscles.has(muscle) ? 'open' : ''}>
      <summary>${esc(muscle)} <small>${moves.length} 個動作</small></summary>${buttons}</details>`;
  }).join('');
  return groups || `<p class="empty">${query ? '找不到符合的動作。' : '動作清單目前是空的。'}</p>`;
}
function renderExercises() {
  return `<label class="field exercise-search"><span>搜尋動作</span><input id="exercise-search" type="search" value="${esc(exerciseSearch)}" placeholder="輸入動作名稱" autocomplete="off"></label><div id="exercise-groups">${exerciseGroups()}</div>`;
}
function renderHistory() {
  const sessions = [...state.sessions].sort((a, b) => b.date.localeCompare(a.date) || state.sessions.indexOf(b) - state.sessions.indexOf(a));
  displayedCharts = historyCharts(state.sessions);
  return renderWeek() + `<div class="history-charts">${displayedCharts.map(renderHistoryChart).join('') || '<section class="card"><p class="empty">有可比較的正式組記錄後，這裡會顯示各動作的變化。</p></section>'}</div><details id="history-list" class="card disclosure"><summary>過去的訓練 · ${sessions.length} 次</summary><div class="disclosure-content">${sessions.map(session => {
    const sets = session.rows.filter(row => !row.warmup && core.rowStatus(row).done).reduce((total, row) => total + (row.side ? .5 : 1), 0);
    return `<button type="button" class="history-button" data-action="open-session" data-id="${esc(session.id)}"><span><strong>${esc(session.date)} · ${core.trainingDayLabel(session.day)}</strong><small>${sets} 組 · ${session.ended ? '已結束' : '進行中'}${session.bodyweight == null ? '' : ` · 體重 ${session.bodyweight} kg`}</small><small>${esc([...new Set([...(session.plannedItems || []).map(item => item.exercise.name), ...session.rows.map(row => row.exercise.name)])].join('、'))}</small></span><span aria-hidden="true">›</span></button>`;
  }).join('') || '<p class="empty">第一筆有效確認後，訓練會出現在這裡。</p>'}</div></details>`;
}

function chartPointText(chart, point) {
  return chart.kind === 'bodyweight' ? `${point.value} kg` : core.formatRow(point.row);
}
function renderPlateResult() {
  const input = plateDialog.querySelector('[name=plateTarget]');
  const output = plateDialog.querySelector('#plate-result');
  if (!input.validity.valid || !input.value) {
    output.textContent = input.validity.valid ? '請填試算總重。' : '試算總重須為非負數。';
    return;
  }
  const { barWeight, plates } = state.profile;
  const { total, exact, perSide } = calculatePlates(Number(input.value), barWeight, plates);
  if (total === null) {
    output.textContent = `低於空槓 ${barWeight} kg，沒有可配重量。`;
    return;
  }
  const portions = perSide.map(({ weight, count }) => count === 1 ? String(weight) : `${weight} × ${count}`);
  const load = portions.join(' ＋ ') || '不用加片';
  const text = exact ? `每邊：${load}（槓 ${barWeight} kg）` : `可配 ${total} kg，每邊 ${load}（槓 ${barWeight} kg）`;
  const diagram = perSide.map(({ weight, count }) => `<span class="plate-block" data-weight="${weight}">${weight}${count > 1 ? ` × ${count}` : ''}</span>`).join('');
  output.innerHTML = `<p>${esc(text)}</p>${diagram ? `<div class="plate-diagram" aria-hidden="true">${diagram}</div>` : ''}`;
}
function renderHistoryChart(chart, chartIndex) {
  // 相同方式與口徑共用比例；左右分列，避免重合點遮住另一側。
  const panels = new Map();
  chart.series.forEach((series, index) => {
    const key = JSON.stringify([series.mode, series.weightBasis, series.loadKind]);
    if (!panels.has(key)) panels.set(key, []);
    panels.get(key).push({ series, index });
  });
  const content = [...panels.values()].map(entries => {
    const sample = entries[0].series;
    const sessions = new Map();
    for (const { series } of entries) for (const point of series.points) sessions.set(point.sessionId, point.date);
    const dates = [...sessions].sort((a, b) => a[1].localeCompare(b[1]) || state.sessions.findIndex(session => session.id === a[0]) - state.sessions.findIndex(session => session.id === b[0]));
    const width = Math.max(300, dates.length * 72), height = entries.length * 190 + 30;
    const min = Math.min(...entries.map(({ series }) => series.min));
    const max = Math.max(...entries.map(({ series }) => series.max));
    const x = id => dates.length === 1 ? width / 2 : 40 + dates.findIndex(([key]) => key === id) / (dates.length - 1) * (width - 80);
    const lines = entries.map(({ series, index }, lane) => {
      const top = lane * 190;
      const y = value => top + (max === min ? 91 : 45 + (max - value) / (max - min) * 82);
      const extrema = [...new Set([series.max, series.min])];
      const label = `${series.side === 'left' ? '左側 · ' : series.side === 'right' ? '右側 · ' : ''}${series.unit}`;
      return `<g class="chart-series ${series.side === 'right' ? 'chart-right' : ''}" data-unit="${esc(series.unit)}">
        <text class="chart-unit" x="10" y="${top + 17}">${esc(label)}</text>
        <line class="chart-axis" x1="25" x2="${width - 25}" y1="${top + 160}" y2="${top + 160}" />
        <polyline class="chart-line" points="${series.points.map(point => `${x(point.sessionId)},${y(point.value)}`).join(' ')}" />
        ${extrema.map(value => {
          const point = series.points.find(point => point.value === value);
          return `<text class="chart-extreme" data-value="${value}" x="${x(point.sessionId)}" y="${y(value) + (value === series.max ? -17 : 24)}" text-anchor="middle">${value}</text>`;
        }).join('')}
        ${series.points.map((point, pointIndex) => {
          const cx = x(point.sessionId), cy = y(point.value);
          const marker = point.isPR
            ? `<path class="pr-star" transform="translate(${cx} ${cy})" d="M0 -9 2.6 -3 9 -2.8 4 1.6 5.6 8 0 4.5 -5.6 8 -4 1.6 -9 -2.8 -2.6 -3Z"/>`
            : `<circle class="chart-dot" cx="${cx}" cy="${cy}" r="5"/>`;
          const detail = `${point.date} ${chart.name} ${label} ${chartPointText(chart, point)}${point.isPR ? ' PR' : ''}`;
          return `<g class="chart-point" data-action="chart-point" data-chart="${chartIndex}" data-series="${index}" data-point="${pointIndex}" role="button" tabindex="0" aria-haspopup="dialog" aria-label="${esc(detail)}"><circle class="chart-hit" cx="${cx}" cy="${cy}" r="18"/>${marker}</g>`;
        }).join('')}
        ${dates.map(([id, date]) => `<text class="chart-date" x="${x(id)}" y="${top + 180}" text-anchor="middle">${esc(date.slice(5))}</text>`).join('')}
      </g>`;
    }).join('');
    const caption = chart.kind === 'bodyweight' ? '' : `<p class="hint">${esc(MODES[sample.mode])} · ${esc(BASES[sample.weightBasis])}</p>`;
    return `<section class="chart-panel">${caption}<div class="chart-scroll" tabindex="0" role="region" aria-label="${esc(chart.name)}訓練日期圖表"><svg viewBox="0 0 ${width} ${height}" style="min-width:${width}px" aria-label="${esc(chart.name)}歷史折線圖">${lines}</svg></div><p class="chart-period">${esc(dates[0][1])}${dates.length > 1 ? ` — ${esc(dates.at(-1)[1])}` : ''}</p></section>`;
  }).join('');
  return `<article class="card history-chart"${chart.kind === 'bodyweight' ? ' id="bodyweight-chart"' : ''}><h2>${esc(chart.name)}</h2>${content}</article>`;
}

function showChartPoint(element) {
  const chart = displayedCharts[Number(element.dataset.chart)];
  const series = chart.series[Number(element.dataset.series)];
  const point = series.points[Number(element.dataset.point)];
  const popup = document.querySelector('#chart-point-dialog');
  const detail = chart.kind === 'bodyweight' ? '' : `<p>${esc(MODES[series.mode])} · ${esc(BASES[series.weightBasis])}${point.isPR ? ' · PR' : ''}</p>`;
  popup.innerHTML = `<h2 id="chart-point-title">${esc(point.row?.exercise.name ?? chart.name)}</h2><p class="muted">${esc(point.date)}${series.side ? ` · ${series.side === 'left' ? '左側' : '右側'}` : ''}</p>${detail}<p class="chart-result">${esc(chartPointText(chart, point))}</p><div class="actions end"><button type="button" data-action="close-chart">關閉</button></div>`;
  popup.showModal();
}
function displayNumber(value) { return value == null ? '—' : Number(value.toFixed(2)); }
function rpeText(rpe) { return `${displayNumber(rpe.average)}（${rpe.count} 筆）`; }
function renderWeek() {
  const summary = core.weeklySummary(state, weekDate, localDate()), stats = summary.stats;
  const markdown = core.exportWeekly(state, weekDate, localDate());
  const metrics = [['計畫組數', summary.planned], ['實際組數', summary.actual], ['未完成組數', summary.incomplete], ['未達標組數', summary.unmet], ['加做組數', summary.added], ['平均 RPE', displayNumber(stats.rpe.average)]];
  const sideGroups = new Map();
  stats.sides.forEach(side => { const key = [side.exerciseId, side.mode, side.weightBasis].join('|'); if (!sideGroups.has(key)) sideGroups.set(key, { name: side.name, mode: side.mode, weightBasis: side.weightBasis }); sideGroups.get(key)[side.side] = side; });
  return `<section class="card"><div class="row between"><div><p class="eyebrow">${esc(summary.start)} — ${esc(summary.end)}</p><h2 class="no-bottom">實際 ${summary.actualCount}／${summary.expectedCount} 次</h2></div>${datePill('選擇週內任一天', `${shortDate(summary.start)}–${shortDate(summary.end)}`, weekDate, 'id="week-date"')}</div><p class="hint">${esc(summary.missingLabel)}：${summary.missingDays.length ? summary.missingDays.map(day => `${core.trainingDayLabel(day)}`).join('、') : '無'} · 下一個預設${core.trainingDayLabel(summary.nextDay)}</p><div class="metric-grid space-top">${metrics.map(([label, value]) => `<div class="metric"><strong>${value}</strong><span>${label}${label === '平均 RPE' ? ` · ${stats.rpe.count} 筆` : ''}</span></div>`).join('')}</div><p class="hint">組數採折算組：雙側一組＝1；單側各一側＝0.5。RPE 左右各算一筆。</p></section><div class="columns"><div><section class="card"><h2>肌群 · 計畫與實際</h2>${stats.muscles.length ? `<div class="data-table-wrap"><table class="data-table"><thead><tr><th>主要肌群</th><th>計畫組數</th><th>實際組數</th><th>平均 RPE（筆數）</th></tr></thead><tbody>${stats.muscles.map(item => `<tr><td>${esc(item.muscle)}</td><td>${item.planned}</td><td>${item.sets}</td><td>${rpeText(item.rpe)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">本週還沒有正式組計畫或記錄。</p>'}</section><section class="card"><h2>每次訓練</h2>${summary.sessions.length ? summary.sessions.map(session => { const count = core.sessionSummary(session); return `<button type="button" class="history-button" data-action="open-session" data-id="${esc(session.id)}"><span><strong>${esc(session.date)} · ${core.trainingDayLabel(session.day)}${session.day > summary.expectedCount ? '（已從課表移除）' : ''}</strong><small>計畫 ${count.planned}／實際 ${count.actual} 組 · 未完成 ${count.incomplete} 組</small></span><span aria-hidden="true">›</span></button>`; }).join('') : '<p class="muted">這週沒有已計次的訓練。</p>'}</section><section class="card"><h2>同肌群相隔天數</h2>${summary.intervals.length ? `<div class="data-table-wrap"><table class="data-table"><thead><tr><th>日期</th><th>肌群</th><th>距前一次</th></tr></thead><tbody>${summary.intervals.map(item => `<tr><td>${esc(item.date)}</td><td>${esc(item.muscle)}</td><td>${item.days == null ? '資料不足' : `${item.days} 天`}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">有正式組記錄後，會按本地日期列出間隔；可跨週查前一次。</p>'}</section></div><div>${sideGroups.size ? `<section class="card"><h2>單側 · 左右對照</h2>${[...sideGroups.values()].map(group => `<h3>${esc(group.name)}</h3><p class="hint">${esc(MODES[group.mode])} · ${esc(BASES[group.weightBasis])}</p><table class="data-table"><thead><tr><th></th><th>左側</th><th>右側</th></tr></thead><tbody><tr><td>左組數／右組數</td><td>${group.left?.sets ?? 0}</td><td>${group.right?.sets ?? 0}</td></tr><tr><td>平均 RPE</td><td>${rpeText(group.left?.rpe || { average: null, count: 0 })}</td><td>${rpeText(group.right?.rpe || { average: null, count: 0 })}</td></tr></tbody></table>`).join('<div class="soft-divider"></div>')}</section>` : ''}<section class="card"><h2>本週最佳結果</h2>${stats.best.length ? stats.best.map(best => `<div class="backup-item"><div><p><strong>${esc(best.name)}${best.side ? ` · ${best.side === 'left' ? '左側' : '右側'}` : ''}</strong></p><small>${esc(MODES[best.mode])} · ${esc(BASES[best.weightBasis])} · ${best.row.actual.weight < 0 ? '輔助' : best.loadKind === 'bodyweight' ? '徒手' : '負重'}</small><p>${esc(core.formatRow(best.row))}</p></div></div>`).join('') : '<p class="muted">本週沒有可比較的正式組結果。</p>'}</section></div></div><section class="card"><div class="row between"><div><h2 class="near-bottom">每週 Markdown</h2><p class="hint">帶上訓練背景、逐組記錄與統計，貼到你的討論中。</p></div><button type="button" class="primary" data-action="copy-week">一鍵複製</button></div><label class="field space-top"><span>可選取的匯出文字</span><textarea id="weekly-markdown" class="export" readonly spellcheck="false">${esc(markdown)}</textarea></label></section>`;
}
function plateFields(plate) {
  return `<div class="row" data-plate>${numeric('槓片重量 kg', 'plateWeight', plate.weight, 'required')}${field('庫存對數', 'platePairs', plate.pairs, 'type="number" inputmode="numeric" min="0" step="1" required')}<button type="button" class="small" data-action="remove-plate" aria-label="移除此種槓片">移除</button></div>`;
}
function renderShortcutActions(profile) {
  const shareLabel = profile.shortcutEnabled ? '✓ 已設定捷徑' : '加入「健身休息」捷徑';
  const share = SHORTCUT_SHARE_URL
    ? `<a class="shortcut-share${profile.shortcutEnabled ? ' configured' : ''}" href="${esc(SHORTCUT_SHARE_URL)}" target="_blank" rel="noopener">${shareLabel}</a>`
    : '';
  const test = profile.shortcutEnabled
    ? `<a class="shortcut-test" href="${esc(shortcutURL(profile.shortcutName, 5))}">測試</a>`
    : '';
  return share + test;
}
function profileEquipment(profile) {
  return `<div class="soft-divider"></div><h2>槓鈴與槓片</h2>${numeric('槓重 kg', 'barWeight', profile.barWeight, 'required')}
    <h3 class="space-top">可用槓片</h3><div class="stack" id="plate-inventory">${profile.plates.map(plateFields).join('')}</div>
    <button type="button" class="small space-top" data-action="add-plate">新增槓片重量</button>
    <div class="soft-divider"></div><h2>休息計時</h2>
    <div id="shortcut-actions" class="row">${renderShortcutActions(savedProfile)}</div>
    <label class="check"><input type="checkbox" name="shortcutEnabled" ${profile.shortcutEnabled ? 'checked' : ''}>確認一組後同時開 iPhone 計時器</label>
    ${field('捷徑名稱', 'shortcutName', profile.shortcutName, 'required')}`;
}
function readProfileForm(form) {
  const inputs = form.elements;
  return { ...state.profile, background: inputs.background.value, question: inputs.question.value,
    barWeight: number(inputs.barWeight.value), shortcutEnabled: inputs.shortcutEnabled.checked, shortcutName: inputs.shortcutName.value,
    plates: [...form.querySelectorAll('[data-plate]')].map(row => ({
      weight: number(row.querySelector('[name=plateWeight]').value), pairs: number(row.querySelector('[name=platePairs]').value),
    })) };
}
function profileHasEdits() {
  const form = document.querySelector('#profile-form');
  return form && (form.querySelector(':invalid') || JSON.stringify(readProfileForm(form)) !== JSON.stringify(state.profile));
}
function renderProfile() {
return cloudUI.render() + `<section class="card"><h2>訓練背景</h2><form id="profile-form"><label class="field"><span>每週匯出會帶上這段背景</span><textarea name="background" rows="7">${esc(state.profile.background)}</textarea></label><p class="hint">重量單位：kg</p><label class="field space-top"><span>每週匯出結尾提問</span><textarea name="question" rows="3">${esc(state.profile.question)}</textarea></label>${profileEquipment(state.profile)}<div class="actions"><button type="submit" class="primary">儲存我的資料</button></div></form></section><details id="backup-restore" class="card disclosure"><summary>備份與還原</summary><div class="disclosure-content"><p class="muted">完整保存課表版本、排程進度與歷史。Markdown 週報不等於資料備份。</p><button type="button" data-action="export-json">匯出整份 JSON</button><div class="soft-divider"></div><form id="import-form"><label class="field"><span>選擇 JSON 備份檔</span><input class="file-input" type="file" name="backup" accept="application/json,.json" required></label><p class="hint">匯入會整份取代目前資料；取代前自動備份目前資料，可在下方找回。格式錯誤不會改動現有資料。</p><div class="actions"><button type="submit">匯入並取代（先自動備份）</button></div></form><div class="soft-divider"></div><div class="row between"><h3 class="no-margin">找回被取代的資料</h3><button type="button" class="small" data-action="refresh-backups">重新整理</button></div><div id="backup-list">${renderBackups()}</div></div></details><button class="card update-check" type="button" data-action="check-update"><strong>App 版本</strong><span>檢查更新</span></button>`;
}
function renderBackups() { return backups.length ? backups.map(backup => `<div class="backup-item"><div><p>${esc(backup.createdAt)}</p><small>${backup.state.sessions.length} 次訓練 · ${backup.state.programs.length} 個課表版本</small></div><button type="button" class="small" data-action="restore-backup" data-id="${esc(backup.id)}">還原這份</button></div>`).join('') : '<p class="hint">目前沒有取代前的自動備份。</p>'; }
function showExerciseDialog(move, context) {
  modalContext = context;
  dialog.innerHTML = `<button type="button" class="quiet close" data-action="close-dialog" aria-label="關閉動作設定">✕</button><h2 id="exercise-dialog-title">${move.id ? '編輯動作' : '第一次使用這個動作'}</h2><form id="exercise-form"><div class="form-grid"><div class="wide">${field('動作名稱', 'name', move.name, 'required')}</div><label class="field"><span>主要肌群</span><select name="muscle">${MUSCLES.map(value => `<option ${move.muscle === value ? 'selected' : ''}>${esc(value)}</option>`).join('')}</select></label><label class="field"><span>記錄方式</span><select name="mode">${options(MODES, move.mode)}</select></label><label class="field"><span>重量口徑</span><select name="weightBasis">${options(BASES, move.weightBasis)}</select></label><div class="wide">${field('動作備註', 'note', move.note)}</div>${field('休息秒數', 'restSeconds', move.restSeconds ?? core.DEFAULT_REST_SECONDS, 'type="number" inputmode="numeric" min="0" step="1" required')}<label class="check"><input type="checkbox" name="unilateral" ${move.unilateral ? 'checked' : ''}>單側，左右各一筆</label></div><p class="hint">額外負重留白代表徒手；槓鈴、啞鈴與器械留白代表重量未填。器械填機器或滑輪顯示的公斤數。修改設定只影響之後的新訓練。</p>${move.id ? `<p class="hint">最近：${esc(recentText(move.id))}</p>` : ''}<div class="actions end"><button type="button" data-action="close-dialog">取消</button><button type="submit" class="primary">${move.id ? '儲存動作' : '建立並加入'}</button></div></form>`;
  if (context.type === 'edit') {
    const inUse = core.exerciseInUse(state, move.id, { planDraft, activeSession });
    dialog.insertAdjacentHTML('beforeend', `<div class="actions">
      <button type="button" class="danger" data-action="delete-exercise" data-id="${esc(move.id)}"
        ${inUse ? 'disabled aria-describedby="exercise-in-use"' : ''}>刪除這個動作</button>
      ${inUse ? '<small id="exercise-in-use">已用於課表或紀錄</small>' : ''}</div>`);
  }
  dialog.showModal();
}
function showSessionOptions(itemId) {
  const move = activeSession.plannedItems.find(item => item.id === itemId)?.exercise
    ?? activeSession.rows.find(row => row.itemId === itemId)?.exercise;
  if (!move) return;
  modalContext = { type: 'session-options', id: move.id };
  const previous = core.previousExercise(state.sessions, activeSession, move);
  let details = '<p class="muted">尚無記錄</p>';
  if (previous) {
    const numbers = new Map();
    const lines = previous.formalRows.map(row => {
      const key = JSON.stringify([row.itemId, row.setId]);
      if (!numbers.has(key)) numbers.set(key, numbers.size + 1);
      const side = row.side === 'left' ? '左' : row.side === 'right' ? '右' : '';
      const value = core.rowStatus(row).done ? actualText(row) + (row.failed ? '（失敗）' : '') : '未完成';
      return `<li>第 ${numbers.get(key)} 組${side} · ${esc(value)}</li>`;
    });
    details = `<p>${esc(previous.date)}</p><ul>${lines.join('')}</ul>`;
  }
  dialog.innerHTML = `<button type="button" class="quiet close" data-action="close-dialog" aria-label="關閉動作設定">✕</button>
    <h2 id="exercise-dialog-title">${esc(move.name)}</h2>
    <p>${esc(move.muscle)} · ${esc(MODES[move.mode])} · ${esc(BASES[move.weightBasis])}</p>
    ${move.weightBasis === 'added' && move.mode !== 'time' ? '<p>額外 kg 留白代表徒手，輔助填負數。收起重量欄會保留已填的值。</p>' : ''}
    <p>加做另計，不抵銷計畫中的未完成組。</p>
    <section id="previous-exercise-detail"><h3>上次明細</h3>${details}</section>
    <form id="session-options-form" class="stack">${field('動作備註', 'note', move.note)}
      ${field('休息秒數', 'restSeconds', move.restSeconds, 'type="number" inputmode="numeric" min="0" step="1" required')}
      <div class="actions end"><button type="button" data-action="close-dialog">取消</button><button type="submit" class="primary">儲存</button></div></form>`;
  dialog.showModal();
}
function addPlanItem(move) { ensureDraft(); planDraft.find(day => day.day === selectedPlanDay).items.push({ id: uid('item'), exerciseId: move.id, sets: [] }); render(); }
async function addExtra(move) { await applySessionEdit(core.addExtraRows(activeSession, move)); render(); }
async function addByName(name, context) {
  const clean = name.trim(); if (!clean) return;
  const found = state.exercises.find(move => move.name.trim() === clean);
  if (found) { if (context.type === 'plan') addPlanItem(found); else await addExtra(found); return; }
  showExerciseDialog({ name: clean, muscle: '胸', mode: 'reps', weightBasis: 'barbell', unilateral: false }, context);
}
async function saveActive() {
  if (!activeSession) return;
  const snapshot = clone(activeSession);
  const next = core.saveSession(state, snapshot);
  const saved = next.sessions.find(item => item.id === snapshot.id);
  if (saved) { activeSession = clone(saved); await persist(next); }
}
async function applySessionEdit(next) {
  const previousState = state, previousSession = activeSession;
  activeSession = next;
  const saving = saveActive(), version = localEditVersion;
  try { await saving; }
  catch (error) {
    // 若仍是同一次操作，回到寫入前的資料，讓加組或確認都能安全重試。
    if (version === localEditVersion && activeSession?.id === previousSession.id) {
      state = previousState;
      activeSession = previousSession;
    }
    throw error;
  }
}
function durationText(minutes) { return minutes == null ? '—' : `${minutes} 分`; }
function showSessionSummary(summary) {
  const records = summary.prRows.map(row =>
    `<li>${esc(core.recordSetLabel(activeSession, row))} · ${esc(core.formatRow(row))}</li>`);
  summaryDialog.innerHTML = `<h2 id="summary-title">${core.trainingDayLabel(activeSession.day)} · 結束摘要</h2>
    <p>時長 <strong id="summary-duration">${durationText(summary.duration)}</strong></p>
    ${numeric('手動時長（分）', 'manualDuration', activeSession.manualDuration, 'placeholder="自動"')}
    <div class="soft-divider"></div><p>完成 <strong>${summary.completed}／${summary.planned}</strong></p>
    <p>未完成 ${summary.incomplete} 組　未達標 ${summary.unmet} 組　加做 ${summary.added} 組</p>
    <h3>本次 PR</h3>${records.length ? `<ul>${records.join('')}</ul>` : '<p>無</p>'}
    ${summary.bodyweight == null ? '' : `<p>體重 ${summary.bodyweight} kg</p>`}
    <div class="actions end"><button type="button" class="primary" data-action="close-summary">好</button></div>`;
  if (!summaryDialog.open) summaryDialog.showModal();
}
summaryDialog.addEventListener('cancel', event => {
  event.preventDefault();
  summaryDialog.querySelector('[data-action=close-summary]').click();
});
function readRowActual(element, row) {
  const result = { ...row.actual };
  element.querySelectorAll('[data-actual]').forEach(input => { result[input.dataset.actual] = number(input.value); });
  return result;
}
async function saveActualInput(input) {
  if (!activeSession || !input.validity.valid) return;
  const sessionId = activeSession.id, element = input.closest('[data-row]');
  if (element.querySelector('input:invalid')) return;
  const row = activeSession.rows.find(item => item.id === element.dataset.row);
  const updated = core.updateRow(row, readRowActual(element, row), row.confirmed);
  activeSession.rows = activeSession.rows.map(item => item.id === row.id ? updated : item);
  await saveActive();
  if (activeSession?.id !== sessionId || !element.isConnected) return;
  const latest = activeSession.rows.find(item => item.id === row.id), status = core.rowStatus(latest);
  element.classList.toggle('done', status.done);
  element.querySelector('.row-status').textContent = status.done ? STATUSES[status.status] : '';
  const button = element.querySelector('.confirm');
  button.textContent = status.done ? '✓' : '';
  button.setAttribute('aria-label', status.done ? '更新這組' : '確認這組');
  if (row.confirmed && input.dataset.actual !== 'rpe') {
    const records = core.personalRecords(state.sessions).get(sessionId);
    for (const visible of main.querySelectorAll('[data-row]')) {
      const badge = visible.querySelector('.pr-badge');
      if (records?.has(visible.dataset.row)) {
        if (!badge) visible.querySelector('.set-marks').insertAdjacentHTML('afterbegin', prBadge);
      } else {
        badge?.remove();
      }
    }
  }
  refreshSessionTotals();
}
function download(text, filename, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function resetViewAfterImport(next) { state = next; savedProfile = next.profile; activeSession = null; planDraft = null; savedPlan = null; selectedPlanDay = 1; setSaveStatus('本機已存'); }

document.addEventListener('click', async event => {
  const button = event.target.closest('button, [data-action="chart-point"]'); if (!button || !state) return;
  try {
    if (button.dataset.action?.startsWith('cloud-')) { await cloudUI.handleClick(button); return; }
    if (button.dataset.tab) { tab = button.dataset.tab; exerciseList = false; if (tab === 'profile') backups = await store.listBackups(); render(); return; }
    const action = button.dataset.action, id = button.dataset.id;
    if (action === 'start-day') {
      const form = document.querySelector('#start-form');
      if (form.reportValidity()) {
        form.elements.day.value = button.dataset.day;
        form.requestSubmit();
      }
      return;
    }
    if (action === 'extend-rest') { restTimer.add30(); refreshRest(); return; }
    if (action === 'skip-rest') { restTimer.skip(); refreshRest(); return; }
    if (action === 'open-plates') {
      const rows = activeSession.rows.filter(row => row.itemId === id && !row.warmup);
      const row = rows.find(row => !row.confirmed) ?? rows.at(-1);
      plateDialog.querySelector('[name=plateTarget]').value = row?.actual.weight ?? '';
      renderPlateResult(); plateDialog.showModal(); return;
    }
    if (action === 'toggle-weight') {
      if (!valid(main, invalidSessionFields)) return;
      weightColumns.set(id, button.getAttribute('aria-expanded') !== 'true');
      render();
      main.querySelector(`[data-action="toggle-weight"][data-id="${CSS.escape(id)}"]`).focus({ preventScroll: true });
      return;
    }
    if (action === 'add-session-set') {
      if (!valid(main, invalidSessionFields)) return;
      await applySessionEdit(core.addSetToItem(activeSession, id));
      render(); return;
    }
    if (action === 'close-plates') { plateDialog.close(); return; }
    if (action === 'add-plate') {
      const inventory = main.querySelector('#plate-inventory');
      inventory.insertAdjacentHTML('beforeend', plateFields({ weight: null, pairs: 1 }));
      inventory.lastElementChild.querySelector('input').focus();
    }
    if (action === 'remove-plate') button.closest('[data-plate]').remove();
    if (action === 'chart-point') { showChartPoint(button); return; }
    if (action === 'close-chart') { document.querySelector('#chart-point-dialog').close(); return; }
    if (action === 'go-plan') { tab = 'plan'; render(); }
    if (action === 'exercise-list') { exerciseList = true; exerciseSearch = ''; openMuscles.clear(); render(); }
    if (action === 'close-exercises') { exerciseList = false; render(); }
    if (action === 'select-plan-day') { selectedPlanDay = Number(button.dataset.day); render(); }
    if (action === 'resize-plan') {
      const input = document.querySelector('#day-count'); if (!input.reportValidity()) return;
      const count = Number(input.value); if (!Number.isSafeInteger(count) || count < 1 || count > 7) return;
      const existing = planDraft; planDraft = Array.from({ length: count }, (_, index) => existing[index] || { day: index + 1, items: [] });
      selectedPlanDay = Math.min(selectedPlanDay, count); render();
    }
    if (action === 'add-set') { planDraft.find(day => day.day === selectedPlanDay).items.find(item => item.id === id).sets.push({ id: uid('set'), value: null, weight: null, rpe: null, warmup: false }); render(); }
    if (action === 'quick-sets') {
      const item = planDraft.find(day => day.day === selectedPlanDay).items.find(item => item.id === id);
      for (let index = 0; index < Number(button.dataset.count); index++) item.sets.push({ id: uid('set'), value: Number(button.dataset.value), weight: null, rpe: null, warmup: false });
      render();
    }
    if (action === 'remove-set') { const item = planDraft.find(day => day.day === selectedPlanDay).items.find(item => item.id === button.dataset.itemId); item.sets = item.sets.filter(set => set.id !== id); render(); }
    if (action === 'remove-item') { const day = planDraft.find(day => day.day === selectedPlanDay); day.items = day.items.filter(item => item.id !== id); render(); }
    if (action === 'move-item') { const items = planDraft.find(day => day.day === selectedPlanDay).items; const from = items.findIndex(item => item.id === id), to = from + Number(button.dataset.direction); if (to >= 0 && to < items.length) { [items[from], items[to]] = [items[to], items[from]]; render(); } }
    if (action === 'save-plan') { if (!validPlan()) return; await persist(core.reviseProgram(state, planDraft, localDate())); planDraft = clone(program().days); savedPlan = JSON.stringify(planDraft); notify('已儲存'); render(); showSaved(main.querySelector('[data-action="save-plan"]')); }
    if (action === 'edit-exercise') showExerciseDialog(exercise(id), { type: 'edit', id });
    if (action === 'delete-exercise') {
      const previous = state;
      const next = core.deleteExercise(state, id, { planDraft, activeSession });
      button.disabled = true;
      const saving = persist(next), version = localEditVersion;
      try { await saving; }
      catch (error) {
        if (version === localEditVersion) state = previous;
        button.disabled = false;
        throw error;
      }
      dialog.close(); render();
    }
    if (action === 'session-options') showSessionOptions(id);
    if (action === 'close-dialog') dialog.close();
    if (action === 'open-session') { weightColumns.clear(); activeSession = clone(state.sessions.find(session => session.id === id)); tab = 'training'; render(); window.scrollTo({ top: 0 }); }
    if (action === 'use-previous' || action === 'toggle-failed') {
      const index = activeSession.rows.findIndex(row => row.id === id);
      const row = activeSession.rows[index];
      if (action === 'use-previous') {
        const previous = core.previousExercise(state.sessions, activeSession, row.exercise)?.byRowId.get(id);
        if (!previous) return;
        activeSession.rows[index] = core.updateRow(row, previous.actual, false);
      } else {
        activeSession.rows[index] = { ...row, failed: !row.failed };
      }
      await saveActive();
      render();
    }
    if (action === 'confirm-row') {
      const element = button.closest('[data-row]'); if (!valid(element)) return;
      const row = activeSession.rows.find(item => item.id === id);
      const updated = core.updateRow(row, readRowActual(element, row), true);
      const beginRest = firstEffectiveConfirmation(row, updated);
      if (beginRest) prepareRestTone();
      await applySessionEdit({ ...activeSession, rows: activeSession.rows.map(item => item.id === id ? updated : item) });
      if (!core.rowStatus(updated).done) notify('主要數值尚未填寫，這組不算有做。');
      render();
      if (beginRest) startRestAfterSave(updated);
    }
    if (action === 'end-session' && activeSession) {
      if (!valid(main, invalidSessionFields)) return;
      const id = activeSession.id;
      activeSession.ended = true; await saveActive();
      if (activeSession?.id !== id) return;
      const summary = core.endSummary(state.sessions, activeSession);
      if (summary) { showSessionSummary(summary); return; }
      activeSession = null; render();
    }
    if (action === 'leave-session' || action === 'close-summary') {
      if (action === 'close-summary') {
        if (!valid(summaryDialog)) return;
        await saveQueue;
        summaryDialog.close();
      }
      activeSession = null; tab = 'training'; render(); window.scrollTo({ top: 0 });
    }
    if (action === 'copy-week') {
      const output = document.querySelector('#weekly-markdown');
      try { await navigator.clipboard.writeText(output.value); notify('本週 Markdown 已複製。'); }
      catch { output.focus(); output.select(); output.setSelectionRange(0, output.value.length); notify('無法自動複製，已選取下方純文字，請長按或使用複製快捷鍵。'); }
    }
    if (action === 'export-json') download(exportJSON(state), `健身紀錄備份-${localDate()}.json`, 'application/json');
    if (action === 'refresh-backups') { backups = await store.listBackups(); document.querySelector('#backup-list').innerHTML = renderBackups(); }
    if (action === 'restore-backup') { await saveQueue; const next = await store.restoreBackup(Number(id)); resetViewAfterImport(next); syncController?.saved().catch(error => notify(error.message, true)); backups = await store.listBackups(); notify('已還原這份資料；還原前的資料也已自動備份。'); render(); }
  } catch (error) { notify(error.message, true); }
});

document.addEventListener('keydown', event => {
  const point = event.target.closest('[data-action="chart-point"]');
  if (point && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault(); showChartPoint(point);
  }
});

document.addEventListener('submit', async event => {
  event.preventDefault(); const form = event.target; if (!valid(form)) return;
  try {
    if (form.id.startsWith('cloud-')) { await cloudUI.handleSubmit(form); return; }
    const values = new FormData(form);
    if (form.id === 'start-form') { weightColumns.clear(); activeSession = core.startSession(state, Number(values.get('day')), String(values.get('date'))); render(); }
    if (form.id === 'add-plan-form') await addByName(String(values.get('exerciseName')), { type: 'plan' });
    if (form.id === 'extra-form') await addByName(String(values.get('exerciseName')), { type: 'extra' });
    if (form.id === 'session-options-form') {
      const patch = { note: String(values.get('note')), restSeconds: number(values.get('restSeconds')) };
      const id = modalContext.id;
      const next = core.updateExercise(state, id, patch);
      const session = clone(activeSession);
      for (const item of [...session.plannedItems, ...session.rows]) {
        if (item.exercise.id === id) Object.assign(item.exercise, patch);
      }
      await persist(core.saveSession(next, session));
      activeSession = session;
      dialog.close(); render();
    }
    if (form.id === 'exercise-form') {
      const data = { name: String(values.get('name')).trim(), muscle: String(values.get('muscle')), mode: String(values.get('mode')), weightBasis: String(values.get('weightBasis')), unilateral: values.has('unilateral'),
        note: String(values.get('note')).trim(), restSeconds: Number(values.get('restSeconds')) };
      if (!data.name) return;
      if (state.exercises.some(move => move.name === data.name && move.id !== modalContext.id)) { notify('這個名稱已存在，請使用原有動作或選擇其他名稱。', true); return; }
      if (modalContext.type === 'edit') { await persist(core.updateExercise(state, modalContext.id, data)); dialog.close(); render(); }
      else { await persist(core.addExercise(state, data)); const added = state.exercises.find(move => move.name === data.name); dialog.close(); if (modalContext.type === 'plan') addPlanItem(added); else await addExtra(added); }
    }
    if (form.id === 'profile-form') {
      const profile = readProfileForm(form);
      if (!profile.shortcutName.trim()) throw new Error('請填捷徑名稱。');
      if (profile.plates.some(plate => !(plate.weight > 0) || !Number.isSafeInteger(plate.pairs))) throw new Error('槓片重量須大於零，庫存對數須為非負整數。');
      if (new Set(profile.plates.map(plate => plate.weight)).size !== profile.plates.length) throw new Error('同重量的槓片請合併填寫庫存對數。');
      await persist({ ...state, profile });
      showSaved(form.querySelector('[type="submit"]')); notify('我的資料已儲存。');
    }
    if (form.id === 'import-form') { const file = values.get('backup'); await saveQueue; const next = await store.importJSON(await file.text()); resetViewAfterImport(next); syncController?.saved().catch(error => notify(error.message, true)); backups = await store.listBackups(); notify('匯入完成；原本的資料可在自動備份中找回。'); render(); }
  } catch (error) { notify(error.message, true); }
});

main.addEventListener('toggle', event => {
  const group = event.target;
  if (!group.matches('details.exercise-group') || !group.isConnected || exerciseSearch.trim()) return;
  if (group.open) openMuscles.add(group.dataset.muscle);
  else openMuscles.delete(group.dataset.muscle);
}, true);

document.addEventListener('input', event => {
  const input = event.target;
  if (input.id === 'exercise-search') {
    exerciseSearch = input.value;
    document.querySelector('#exercise-groups').innerHTML = exerciseGroups();
    return;
  }
  if (input.name === 'plateTarget') { renderPlateResult(); return; }
  if (input.name === 'manualDuration' && summaryDialog.contains(input) && input.validity.valid && activeSession) {
    activeSession.manualDuration = number(input.value);
    summaryDialog.querySelector('#summary-duration').textContent = durationText(core.sessionDuration(activeSession));
    saveActive().catch(() => {});
  }
  if (input.id === 'day-count') updatePlanSaveNote();
  if (input.dataset.planField && input.type !== 'checkbox') {
    if (!input.validity.valid) { updatePlanSaveNote(); return; }
    const item = planDraft.find(day => day.day === selectedPlanDay).items.find(item => item.id === input.closest('[data-item]').dataset.item);
    item.sets.find(set => set.id === input.closest('[data-set]').dataset.set)[input.dataset.planField] = number(input.value);
    updatePlanSaveNote();
  }
  if (input.dataset.actual) saveActualInput(input).catch(error => notify(error.message, true));
  if (input.dataset.sessionField === 'notes' && activeSession) { activeSession.notes = input.value; saveActive().catch(() => {}); }
  if (input.dataset.sessionField === 'bodyweight' && activeSession && input.validity.valid) { activeSession.bodyweight = number(input.value); saveActive().catch(() => {}); }
  if (input.dataset.sessionField === 'manualDuration' && activeSession && input.validity.valid) {
    activeSession.manualDuration = number(input.value);
    refreshSessionTotals();
    saveActive().catch(() => {});
  }
});
document.addEventListener('change', async event => {
  const input = event.target;
  try {
    if (input.form?.id === 'start-form') {
      const caption = input.closest('.picker-pill')?.querySelector('.pill-caption');
      if (input.name === 'date') caption.textContent = trainingDateCaption(input.value);
      if (input.name === 'day') {
        const day = Number(input.value), days = program().days;
        caption.textContent = core.trainingDayLabel(day);
        main.querySelector('.home-hero h2').textContent = caption.textContent;
        main.querySelector('.home-exercises').textContent = dayExercises(days[day - 1]);
        const others = main.querySelector('#other-training-days');
        if (others) others.innerHTML = otherTrainingDays(days, day);
      }
    }
    if (input.id === 'week-date') { if (!input.reportValidity()) return; weekDate = input.value; render(); }
    if (input.dataset.actual && !input.validity.valid) input.reportValidity();
  } catch (error) { notify(error.message, true); }
});

async function initialize() {
  try {
    store = await openStore();
    ({ state } = await store.initialize(core.createState(localDate())));
    savedProfile = state.profile;
    syncController = createSyncController({
      store, api: createSupabaseClient(), createDefaultState: () => core.createState(localDate()),
      beforeReplace: async () => {
        await saveQueue;
        const message = pendingInputMessage();
        if (message) throw new Error(message);
        const version = localEditVersion;
        return () => version === localEditVersion && !pendingInputMessage();
      },
      onStatus: value => cloudUI.onStatus(value),
      onConflict: value => cloudUI.onConflict(value),
      onAccountSwitch: value => cloudUI.onAccountSwitch(value),
      onData: next => { resetViewAfterImport(next); backups = []; render(); },
    });
    setSaveStatus('本機已存'); render();
    syncController.start().catch(error => notify(error.message, true));
  } catch (error) { main.innerHTML = `<section class="card"><h1>暫時無法開啟本機資料</h1><p>${esc(error.message)}</p><p class="muted">請確認瀏覽器允許這個網站使用本機儲存空間，再重新整理。</p></section>`; setSaveStatus('讀取失敗', true); }
}
function pendingInputMessage() {
  if (summaryDialog.open) return '請先完成訓練摘要，再立即同步。';
  if (dialog.open) return '請先完成動作編輯，再立即同步。';
  if (main.querySelector('[data-actual]:invalid, [data-session-field]:invalid')) return '請先修正訓練中的輸入，再立即同步。';
  if (planDraft && JSON.stringify(planDraft) !== JSON.stringify(program().days)) return '請先儲存課表，再立即同步。';
  if (profileHasEdits()) return '請先儲存我的資料，再立即同步。';
  if (activeSession && !activeSession.counted) return '請先確認已做的組，或離開這次訓練，再立即同步。';
  return '';
}
document.querySelector('#sync-alert').addEventListener('click', async () => {
  if (!state) return;
  if (cloudUI.scrollToConflict()) return;
  tab = 'profile'; backups = await store.listBackups(); render();
});
window.addEventListener('online', () => syncController?.sync());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearTimeout(restRefresh);
  else refreshRest();
  // 背景只盡力嘗試一次，沒有背景服務或重試迴圈。
  if (!document.hidden) syncController?.sync();
  else saveQueue.then(async () => {
    if (!store) return;
    const bundle = await store.loadBundle();
    if (bundle.sync.editSeq > bundle.sync.syncedSeq) return syncController?.sync();
  }).catch(() => {});
});
export async function prepareForUpdate() {
  if (summaryDialog.open && !valid(summaryDialog)) return false;
  if (dialog.open && modalContext?.type === 'session-options') {
    notify('請先完成動作設定，再套用更新。'); return false;
  }
  if (planDraft && JSON.stringify(planDraft) !== JSON.stringify(program().days)) {
    notify('課表還有未儲存的變更，請先到課表頁儲存，再套用更新。'); return false;
  }
  if (activeSession && !activeSession.counted && (activeSession.rows.some(row => row.actual.value != null || row.actual.weight != null || row.actual.rpe != null) || activeSession.notes || activeSession.bodyweight != null)) {
    notify('這次訓練還沒計次，請先確認已做的組，或返回離開這次訓練，再套用更新。'); return false;
  }
  if (profileHasEdits()) {
    notify('我的資料還有未儲存的變更，請先儲存，再套用更新。'); return false;
  }
  try { await saveQueue; return true; }
  catch { notify('本機資料尚未成功保存，請先匯出 JSON 備份，再重試更新。', true); return false; }
}
initialize();
