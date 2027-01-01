import { displayExerciseName, hasCatalogueName, matchesExerciseName } from './library.mjs';
import { compareSessions, differenceList, sideDetails } from './differences.mjs';
import { esc, t, messageKey, getLanguage, setLanguage, dayName, dayTitle, formatDate } from './i18n.mjs';
import { DAY_NAME_LENGTH, copiedDay, dayNameIn, renamedDay, sessionDayName } from './plan-days.mjs';
import { convertedStep, inputWeightUnit, interpretedRow, isWalk, originalWeight, physicalStock, rowMode, selectableWeight, sessionMeasure, switchPlanWalk, switchSessionMeasure } from './card-measures.mjs';
import { archivedUnit, correctUnits, fixableUnit, unitFixSessions } from './unit-fix.mjs';
import { editSessionGroup, planSessionDrops, remainingDropSets, writebackDays, writebackChanges, writebackOptions } from './session-card-settings.mjs';
import * as core from './core.mjs';
import { localDate } from './core.mjs';
import { clearGroup, dropsByParent, dropsOf, effectiveRest, groupFields, groupMembership, insertBeforeGroup, isMainRow, isReplaced, isSwapped, latestDropParent, linkNext, moveGroupMember, nextRowLabel, removeGroupMember, restAfterRow, setNumber } from './training-groups.mjs';
import { BAR_AND_ORIGIN_VERSION, KETTLEBELL_VERSION, usesKettlebell, standardEquipmentId, libraryEquipmentId, needsCardEquipment, measureLabel, newCardEquipment, unknownBarWeight, validSpecialBarWeights, weightBasisLabel } from './plan-equipment.mjs';
import { createRestTimer, firstEffectiveConfirmation, restClock, shortcutURL } from './rest.mjs';
import { createHomeGuide } from './home-guide.mjs';
import { createRestAlarm, DEFAULT_REST_SOUND, playRestBell } from './rest-bell.mjs';
import { createRestPush } from './rest-push.mjs';
import { calculatePlates, plateButtonLabel, equipmentZone, snapshotWeightUnit, supportsMachineUnit, nativeWeightFields, plateInventory, dumbbellWeights, kettlebellWeights, dumbbellDisplayWeight, zoneLabels } from './plates.mjs';
import { enablePlanDrag } from './plan-drag.mjs';
import { ruleEditor, changeRuleRole, readRuleEditor, planSuggestion, suggestionKey, usesProgressionPaths, choicePath, progressionChoiceLabel, bodyweightEditorChanges, updateAssistanceEditor } from './progression-ui.mjs';
import { applyCardPrescription, confirmableBodyweightOrigins, resolveBodyweightChoice } from './bodyweight.mjs';
import { activeProgressionProgram, effectiveProgression } from './progression.mjs';
import { exerciseFigure } from './exercise-figures.mjs';
import { chartSince, featuredHistoryCharts, historyChartCandidates, metricSeries, STAGES, stagedLanes } from './history.mjs';
import { archivedRecordRows } from './archive.mjs';
import { activePlanId, hasPlans, planList, planName, planProgram, sessionPlans } from './plans.mjs';
import { TEMPLATES, addTemplatePlan, availableTemplates, createStartState, needsPlanChoice, startWithTemplate, templateDayCount, templateSetCount } from './plan-templates.mjs';
import { PLAN_NAME_LENGTH, copyPlan, planAfterRemoval, removePlan, renamePlan, switchPlan } from './plan-switch.mjs';
import { bestText, cardTargets, reachedTargets, removeTarget, repsOnly, setTarget, targetable, targetLines, targetStatus, targetsVersion, targetText } from './lift-targets.mjs';
import { strengthModel } from './strength.mjs';
import { achievementModel, completion, earnedBy, sessionGains } from './achievements.mjs';
import { achievementDialog, achievementTitle, achievementsPage, createClaims, finishScreen } from './achievements-ui.mjs';
import { bodyDialog, createGrowthMoments, finishGrowth, growthCards, liftsDialog, modeDialog, ranksDialog, unlockDialog } from './home-growth.mjs';
import { createHistoryChartEditor } from './history-editor.mjs';
import { openStore, exportJSON, storagePersistence } from './storage.mjs';
import { sameData } from './merge.mjs';
import { ATTEMPT_KEY, SESSION_KEY, createSupabaseClient, hasGoogleCallback } from './supabase.mjs';
import { createSyncController } from './sync.mjs';
import { createCloudUI, embeddedBrowser } from './cloud-ui.mjs';
import { createDrafts } from './drafts.mjs';
import { damagedFile, showRescue } from './rescue.mjs';
import { isDark, setDark } from './theme.mjs';
import { createKeepAwake } from './wake-lock.mjs';
import { planOverview } from './plan-overview.mjs';
import { adjustedDays, hasScalableWeight, validPercent } from './plan-adjust.mjs';
import { planDifferences, planVersions, restoredDays } from './plan-versions.mjs';
import { archiveBefore } from './retention.mjs';
import { recentSessions } from './recent-sessions.mjs';
import { clockText, hasSetTimes, setTimes } from './set-times.mjs';
import { LOAD_KEYS, parsePlanReply, planReplyChanges, saysNoChanges, setWeight, withReplyFormat } from './plan-import.mjs';
import { ESTIMATE_MAX_REPS } from './estimate.mjs';
import { REVIEW_WEEKS, longReview, reviewMarkdown, reviewStart } from './review.mjs';
import { createProgress, loginDiagnostics, progressDialog } from './progress.mjs';

import { settingTitles, settingsList, languageSettings, authorInfo, plateFields, profileZones, addStockInput, renderSettingForm, readProfilePatch, exportPreview } from './settings.mjs';

const MUSCLES = core.MUSCLES;
const MODES = core.MODES;
const UNITS = { reps: '次數', steps: '步數', seconds: '秒數', distance: '公尺', time: '秒數' };
const BASES = core.WEIGHT_BASES;
// 填入使用者分享的 iCloud 捷徑網址後，「設定 › 休息計時與捷徑」才會顯示加入按鈕。
const SHORTCUT_SHARE_URL = 'https://www.icloud.com/shortcuts/08bafa786bb14c8c85b5349d7381dba2';
const main = document.querySelector('#main');
const googleCallback = hasGoogleCallback(location.href);
const startup = window.googleReturn;
const loginReturn = googleCallback ? startup : null;
let starting = true, duplicateReturn = false;
const drawProgress = progressDialog(document.querySelector('#task-progress'), document.querySelector('.app-shell'));
const loginStages = { 60: 'cloudRead', 90: 'localWrite', 100: 'complete' };
export const progress = createProgress(view => {
  if (starting && view?.kind === 'login' && loginStages[view.value]) loginReturn?.mark(loginStages[view.value]);
  drawProgress(view);
});
// 只有這一塊會捲動，整份文件不捲。iOS 26 會讓固定在畫面上的元素跟著文件捲動跑掉（WebKit 297779）。
const scroller = document.querySelector('#scroller');
const dialog = document.querySelector('#exercise-dialog');
// 先收鍵盤再開彈窗；同一個彈窗換內容時也從頂端開始看。
// 第一個控制項是輸入格時改把焦點放在標題，不讓瀏覽器一開彈窗就叫出鍵盤。
function showDialog(box) {
  const field = document.activeElement;
  if (!box.open) {
    if (field?.matches('input, textarea') && !box.contains(field)) field.blur();
    const first = box.querySelector('button, input, select, textarea, summary, a[href]'), title = box.querySelector('h2');
    if (title && first?.matches('input, textarea')) { title.tabIndex = -1; title.autofocus = true; }
    box.showModal();
  }
  box.scrollTop = 0;
}
// 點彈窗外的空白處就關閉。走 cancel 事件，和按 Esc 一樣：存檔中、必須選一份的彈窗會擋下來。
// 正在打字且內容改過時，第一下只收鍵盤，避免想收鍵盤卻丟掉剛打的字。
function closeOnOutsideTap(box) {
  const outside = event => {
    if (event.target !== box) return false;
    const { left, right, top, bottom } = box.getBoundingClientRect();
    return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
  };
  let started = false, typing = null;
  box.addEventListener('pointerdown', event => {
    const field = document.activeElement;
    started = outside(event);
    typing = box.contains(field) && field.matches('input:not([type=checkbox], [type=radio]), textarea') && field.value !== field.defaultValue ? field : null;
  });
  box.addEventListener('click', event => {
    const tapped = started && outside(event);
    started = false;
    if (!tapped) return;
    if (typing) typing.blur();
    else if (box.dispatchEvent(new Event('cancel', { cancelable: true })) && box.open) box.close();
  });
}
document.querySelectorAll('dialog').forEach(closeOnOutsideTap);
const historyChartDialog = document.querySelector('#history-chart-dialog');
const historyEditor = createHistoryChartEditor(historyChartDialog, { escapeHtml: esc, save: saveHistoryChartIds });
const summaryDialog = document.querySelector('#session-summary');
const plateDialog = document.querySelector('#plate-calculator');
const dumbbellDialog = document.querySelector('#dumbbell-picker');
const restBar = document.querySelector('#rest-bar');
const bottomNav = document.querySelector('.bottom-nav');
const homeGuide = createHomeGuide(document.querySelector('#home-guide'));
const growthMoments = createGrowthMoments(document.querySelector('#rank-up'));
const claims = createClaims({ owner: () => store.accountOf(base), toast: document.querySelector('#achievement-toast') });
const achievements = () => achievementModel(state, localDate(), claims.pending(state.profile));
const keepAwake = createKeepAwake({ wakeLock: navigator.wakeLock, storage: (() => { try { return window.localStorage; } catch { return null; } })(),
  visible: () => !document.hidden, wanted: () => Boolean(activeSession && !activeSession.ended && tab === 'training') });
document.addEventListener('visibilitychange', () => void keepAwake.sync());
document.addEventListener('click', () => { if (!keepAwake.active) void keepAwake.sync(); });
const bellStartGraceMs = 1000;
let soundContext, lastSoundedDeadline, restRefresh, stopSoundPreview, pendingImmediateSound;
let timerStorage, timerSourceStorage;
try { timerStorage = window.sessionStorage; timerSourceStorage = window.localStorage; } catch { /* 私密模式可保留頁面內倒數。 */ }
const cloudApi = createSupabaseClient();
startup?.mark('modules');
async function exchangeGoogle() {
  loginReturn?.mark('exchangeStart');
  try {
    await cloudApi.completeGoogleSignIn({ deadline: loginReturn?.deadline, onDuplicate: () => { duplicateReturn = true; } });
    loginReturn?.mark(duplicateReturn ? 'duplicate' : 'authenticated');
    loginReturn?.checkStartup?.();
    return null;
  } catch (error) {
    loginReturn?.mark('authError');
    return error.messageKey || 'Google 登入沒有完成，請再試一次。';
  }
}
// 從首頁按的登入，回來時留在首頁；要選帳號資料時才帶到登入頁。
const LOGIN_FROM_HOME_KEY = 'training-notebook-login-from-home';
function rememberLoginPage(fromHome) {
  try { if (fromHome) sessionStorage.setItem(LOGIN_FROM_HOME_KEY, '1'); else sessionStorage.removeItem(LOGIN_FROM_HOME_KEY); } catch {}
}
function takeLoginFromHome() {
  try { const found = sessionStorage.getItem(LOGIN_FROM_HOME_KEY) === '1'; sessionStorage.removeItem(LOGIN_FROM_HOME_KEY); return found; } catch { return false; }
}
const googleExchange = googleCallback && !loginReturn?.failed ? exchangeGoogle() : null;
window.addEventListener('pagehide', event => {
  if (googleExchange && !event.persisted) cloudApi.finishGoogleSync('interrupted');
});
let bindingReady;
const googleBinding = googleExchange && new Promise(resolve => { bindingReady = resolve; });
const restPush = createRestPush({ api: cloudApi, onChange: refreshPushSettings });
const restAlarm = createRestAlarm();
const restTimer = createRestTimer({ storage: timerStorage, sourceStorage: timerSourceStorage, recoverStorage: timerSourceStorage, onElapsed: ringIfUnscheduled });

function armUpcomingRest() {
  const endsAt = restTimer.endsAt, now = Date.now();
  if (!document.hidden && endsAt > now && soundContext?.state === 'running') {
    restAlarm.arm(soundContext, savedProfile?.restSound, endsAt, now);
  }
}
function recordRestSound() {
  const endsAt = restAlarm.endsAt;
  if (document.hidden || !(endsAt <= Date.now()) || lastSoundedDeadline === endsAt || !restAlarm.hasStarted(endsAt)) return;
  lastSoundedDeadline = endsAt;
  void restPush.foregroundSounded(endsAt);
}
function discardExpiredSound() {
  if (!(restTimer.endsAt <= Date.now())) return;
  recordRestSound();
  restTimer.read({ notifyElapsed: false });
  restAlarm.cancel();
}
async function prepareRestTone(fromGesture = true) {
  if (document.hidden) return;
  if (fromGesture) pendingImmediateSound = undefined;
  // A gesture may resume a stalled audio clock. Remove expired voices first.
  discardExpiredSound();
  // Request mixing with music where supported. Audio can still work without it.
  try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch {}
  try {
    const AudioContext = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContext) return;
    if (!soundContext || soundContext.state === 'closed') {
      soundContext = new AudioContext();
      soundContext.addEventListener('statechange', event => {
        if (event.target !== soundContext) return;
        if (soundContext.state === 'running') armUpcomingRest();
        else {
          restAlarm.cancel();
          if (['suspended', 'interrupted'].includes(soundContext.state) && restTimer.endsAt > Date.now() && !document.hidden) {
            void prepareRestTone(false);
          }
        }
      });
    }
    const context = soundContext;
    if (context.state !== 'running') restAlarm.cancel();
    const resuming = context.state !== 'running' ? context.resume() : undefined;
    if (fromGesture) {
      // Start the output during the tap without adding an audible confirmation beep.
      const primer = context.createBufferSource();
      primer.buffer = context.createBuffer(1, 1, context.sampleRate);
      primer.connect(context.destination);
      primer.onended = () => primer.disconnect();
      primer.start();
    }
    await resuming;
    armUpcomingRest();
    return context;
  } catch { /* 音效不可用時仍顯示到時狀態。 */ }
}
function ringIfUnscheduled(endsAt) {
  // A zero-second rest can reach its deadline during the save itself.
  stopSoundPreview?.();
  if (!document.hidden && soundContext?.state === 'running' && restAlarm.endsAt !== endsAt && lastSoundedDeadline !== endsAt) {
    restAlarm.arm(soundContext, savedProfile?.restSound, endsAt, endsAt);
  }
}

// The push may arrive between two timer ticks. Only confirm sound for this
// installation and deadline, once the foreground audio has actually started.
navigator.serviceWorker?.addEventListener('message', async event => {
  const message = event.data;
  const reply = event.ports?.[0];
  if (message?.type !== 'rest-notification-sound' || !reply) return;
  const matches = () => document.visibilityState === 'visible' && document.hasFocus() &&
    restPush.matchesDelivery(message.deviceId, message.version, message.deadline);
  if (matches() && restTimer.endsAt === message.deadline && message.deadline <= Date.now()) {
    refreshRest();
    if (lastSoundedDeadline !== message.deadline && restAlarm.endsAt === message.deadline) {
      // The worker allows 250 ms. Give the first strike time to reach the output.
      await new Promise(resolve => setTimeout(resolve, 215));
      recordRestSound();
    }
    if (matches() && restAlarm.endsAt === message.deadline && lastSoundedDeadline !== message.deadline) restAlarm.cancel();
  }
  reply.postMessage(matches() && lastSoundedDeadline === message.deadline);
});
function refreshRestPushState() {
  const label = restBar.querySelector('#rest-push-state');
  const endsAt = restTimer.endsAt;
  const status = endsAt > Date.now() ? restPush.deliveryStatus(endsAt) : 'off';
  const messages = { pending: '螢幕鎖定提醒排程中', ready: '螢幕鎖定提醒已排程', fallback: '螢幕鎖定提醒未就緒' };
  label.hidden = status === 'off';
  label.textContent = label.hidden ? '' : t(messages[status]);
}
// 倒數開始後才改做別的動作或改回，原本記下的那一組就不做了，重新找下一組。
function upcomingRow(session) {
  if (!session || !restTimer.nextRowId) return null;
  const row = session.rows.find(entry => entry.id === restTimer.nextRowId);
  if (row && !isReplaced(row)) return row;
  const source = session.rows.find(entry => entry.id === restTimer.sourceRowId);
  const id = source && restAfterRow(session, source)?.nextRowId;
  return session.rows.find(entry => entry.id === id) ?? null;
}
function refreshRest(options) {
  clearTimeout(restRefresh);
  recordRestSound();
  // 看不到畫面或資料還沒讀好時，不開始計算「休息結束」的顯示時間。
  const timer = restTimer.read({ ...options, visible: !document.hidden && Boolean(state) });
  restBar.hidden = !timer;
  if (!timer) { restAlarm.cancel(); delete restBar.dataset.endsAt; return; }
  if (!timer.finished) armUpcomingRest();
  else if (lastSoundedDeadline !== timer.endsAt && Date.now() - timer.endsAt >= bellStartGraceMs) restAlarm.cancel();
  if (restBar.dataset.endsAt !== String(timer.endsAt) || restBar.classList.contains('finished') !== timer.finished) refreshRestPushState();
  restBar.dataset.endsAt = String(timer.endsAt);
  restBar.classList.toggle('finished', timer.finished);
  const titles = { side: '左右之間', transition: '換動作', round: '輪間休息' };
  restBar.querySelector('#rest-label').textContent = timer.finished ? t('休息結束') : t(titles[restTimer.kind] ?? '組間休息');
  const session = state?.sessions.find(entry => entry.id === restTimer.sessionId);
  const next = upcomingRow(session);
  const hint = restBar.querySelector('#rest-next');
  hint.hidden = !next || timer.finished;
  if (!hint.hidden) hint.textContent = t('下一個：{row}', { row: nextRowLabel(session, next) });
  restBar.querySelector('#rest-time').textContent = restClock(timer.remaining);
  if (!document.hidden) restRefresh = setTimeout(refreshRest, 250);
}
function startRestAfterSave(row, sessionId, position, soundReady, pushOwner) {
  if (position.preserveRest) return;
  const { seconds, kind } = position;
  if (kind === 'drop' || (seconds === 0 && kind !== 'set')) { skipRest(); return; }
  pendingImmediateSound = undefined;
  restAlarm.cancel();
  lastSoundedDeadline = undefined;
  const useShortcut = (kind === 'set' || kind === 'round') && state.profile.shortcutEnabled &&
    !restPush.status().enabled && !restPush.preparing && /iPhone|iPod|iPad/.test(navigator.userAgent);
  const timer = restTimer.start(seconds, Date.parse(row.confirmedAt), sessionId, position, useShortcut ? null : pushOwner ?? null);
  // On the first tap the database can finish before audio unlocks. Only this
  // confirmation may complete its zero-second cue, while it is still timely.
  if (seconds === 0 && timer?.finished && restAlarm.endsAt !== timer.endsAt) {
    pendingImmediateSound = soundReady;
    soundReady.then(context => {
      if (pendingImmediateSound !== soundReady) return;
      pendingImmediateSound = undefined;
      if (context?.state === 'running' && restTimer.endsAt === timer.endsAt && Date.now() - timer.endsAt < bellStartGraceMs) {
        ringIfUnscheduled(timer.endsAt);
      }
    });
  }
  if (timer && !timer.finished) {
    if (pushOwner && pushOwner === cloudApi.getSession()?.user.id && restPush.status().enabled) void restPush.schedule(timer.endsAt);
  } else void restPush.cancel();
  refreshRest();
  if (useShortcut) {
    const link = document.querySelector('#rest-shortcut');
    link.href = shortcutURL(state.profile.shortcutName, seconds);
    link.click();
  }
}
function stopRestIfSessionRemoved() {
  if (restTimer.sessionId) {
    const session = state.sessions.find(item => item.id === restTimer.sessionId);
    if (!session || session.ended) skipRest();
  }
}
function skipRest() {
  pendingImmediateSound = undefined;
  restAlarm.cancel();
  if (restTimer.endsAt !== undefined) void restPush.cancel(restTimer.endsAt);
  restTimer.skip();
  refreshRest();
}

function revealWorkoutRow(rowId) {
  if (!rowId) return;
  const element = main.querySelector(`[data-row="${CSS.escape(rowId)}"]`);
  if (!element) return;
  element.classList.add('next-workout-row');
  element.scrollIntoView({ block: 'center', behavior: 'instant' });
}
// 以可視高度辨識鍵盤，排除單純聚焦（實體鍵盤）與雙指縮放。
// iPhone 收起鍵盤後可能沒有回報新高度；離開輸入格一段時間就當作已收起，置底列才不會停在半空中。
const KEYBOARD_CLOSE_MS = 500;
let lastEditedAt = -Infinity;
function softKeyboardHeight() {
  const viewport = window.visualViewport;
  const height = viewport ? document.documentElement.clientHeight - viewport.height * viewport.scale : 0;
  const editing = document.activeElement?.matches('input, textarea, select') || performance.now() - lastEditedAt < KEYBOARD_CLOSE_MS;
  return height > 80 && editing ? height : 0;
}
// 可視範圍頂端在 getBoundingClientRect 座標裡的位置：Chrome 從版面頂端算起，iPhone 從可視範圍算起，用文件本身換算就都對。
function visibleTop() {
  return (window.visualViewport?.pageTop ?? 0) + document.documentElement.getBoundingClientRect().top;
}
function updateViewportOffsets() {
  const root = document.documentElement;
  const viewport = window.visualViewport;
  // 可視範圍頂端在整份文件的位置。iPhone 的 window.scrollY 已含 offsetTop，兩者相加會重複計算。
  // 收起鍵盤後 iPhone 可能一直回報舊數字；無論回報什麼，都留一塊看得到的高度給彈窗。
  const room = Math.min(240, root.clientHeight * .3), lowest = root.clientHeight - room;
  const pageTop = Math.min(viewport?.pageTop ?? 0, lowest);
  const covered = viewport ? Math.min(lowest - pageTop, Math.max(0, root.clientHeight - viewport.height - pageTop)) : 0;
  // 彈窗一律留在回報的可視範圍內；置底列只在鍵盤真的開著時才往上讓。
  root.style.setProperty('--covered-bottom', `${covered}px`);
  root.style.setProperty('--viewport-bottom', `${softKeyboardHeight() ? covered : 0}px`);
  root.style.setProperty('--viewport-top', `${viewport?.offsetTop ?? 0}px`);
  root.style.setProperty('--page-top', `${pageTop}px`);
}
const FLOATING_MENUS_OPEN = ':is(.plan-menu, .plan-tools)[open]';
let keyboardField = null;
let lastEditingViewportHeight = 0;
let userScrolledWhileEditing = false;
function positionRestControls(viewportResized = false) {
  updateViewportOffsets();
  const root = document.documentElement;
  const viewport = window.visualViewport;
  const input = document.activeElement;
  const keyboardHeight = softKeyboardHeight();
  const keyboardOpen = keyboardHeight > 0;
  const keyboardClosed = !keyboardOpen && root.classList.contains('soft-keyboard');
  root.classList.toggle('soft-keyboard', keyboardOpen);
  root.style.setProperty('--keyboard-height', `${keyboardHeight}px`);
  const field = keyboardOpen && input?.matches('.session-card :is(input, textarea)') ? input : null;
  // 鍵盤把整份文件往上推，收起後 iOS 不一定推回來。
  if (!keyboardOpen && (window.scrollY || viewport?.offsetTop)) window.scrollTo(0, 0);
  const newFocus = field !== keyboardField;
  keyboardField = field;
  if (newFocus) userScrolledWhileEditing = false;
  // 離開輸入格到鍵盤收完之間維持原位，倒數和導覽列不會先跳到畫面中間。
  const closing = keyboardOpen && root.classList.contains('training-keyboard')
    && Boolean(main.querySelector('.session-toolbar')) && !input?.matches('main :is(input, textarea)');
  root.classList.toggle('training-keyboard', closing || Boolean(field));
  root.style.setProperty('--nav-height', `${bottomNav.offsetHeight}px`);
  root.style.setProperty('--rest-height', `${restBar.offsetHeight}px`);
  if (keyboardClosed) {
    const menu = main.querySelector(FLOATING_MENUS_OPEN);
    if (menu) placeMenu(menu);
  }
  if (viewportResized && keyboardOpen && input?.closest('dialog')) input.scrollIntoView({ block: 'nearest' });
  if (!field) return;
  root.style.setProperty('--toolbar-height', `${main.querySelector('.session-toolbar').offsetHeight}px`);
  // 聚焦時讓出輸入空間。鍵盤繼續升高只照顧原本可見的格子，捲走後保留閱讀位置。
  const previousHeight = lastEditingViewportHeight;
  if (userScrolledWhileEditing || (!newFocus && !viewportResized)) return;
  lastEditingViewportHeight = viewport.height;
  if (!newFocus && viewport.height >= previousHeight) return;
  const { rect, top } = trainingFieldPlace(field);
  if (!newFocus && (rect.top < top || rect.bottom > visibleTop() + previousHeight - 5)) return;
  revealTrainingField(field);
}
function trainingFieldPlace(field) {
  return { rect: field.getBoundingClientRect(),
    top: main.querySelector('.session-toolbar').getBoundingClientRect().bottom + restBar.offsetHeight + 6,
    limit: visibleTop() + window.visualViewport.height - 6 };
}
function revealTrainingField(field) {
  const { rect, top, limit } = trainingFieldPlace(field);
  if (rect.top < top) scroller.scrollBy(0, rect.top - top);
  else if (rect.bottom > limit) scroller.scrollBy(0, rect.bottom - limit);
}
const dockObserver = new ResizeObserver(() => positionRestControls());
// Safari 分頁可忽略 viewport 的縮放限制，攔截 WebKit 的雙指手勢。
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, event => event.preventDefault(), { passive: false });
}
dockObserver.observe(bottomNav); dockObserver.observe(restBar);
window.visualViewport?.addEventListener('resize', () => positionRestControls(true));
window.visualViewport?.addEventListener('scroll', () => {
  updateViewportOffsets();
  // iPhone 叫出鍵盤後會再推一次畫面，正在改的那一格不能因此躲到倒數或鍵盤後面。
  if (keyboardField?.closest('.session-card') && keyboardField === document.activeElement && !userScrolledWhileEditing) revealTrainingField(keyboardField);
});
// 手勢開始捲頁後，鍵盤或瀏覽器工具列再改變高度也不拉回焦點。
for (const type of ['touchmove', 'wheel']) {
  window.addEventListener(type, () => { userScrolledWhileEditing = true; }, { capture: true, passive: true });
}
document.addEventListener('focusin', () => positionRestControls());
document.addEventListener('focusout', event => {
  if (event.target.matches('input, textarea, select')) {
    lastEditedAt = performance.now();
    setTimeout(positionRestControls, KEYBOARD_CLOSE_MS + 20);
  }
  requestAnimationFrame(() => positionRestControls());
});
restBar.addEventListener('pointerdown', event => {
  if (document.documentElement.classList.contains('training-keyboard')) event.preventDefault();
});
window.addEventListener('pageshow', refreshRest);
function pauseRestAudio() {
  pendingImmediateSound = undefined;
  restAlarm.cancel();
  stopSoundPreview?.();
}
window.addEventListener('pagehide', pauseRestAudio);
let state, store, activeSession = null, planDraft = null, selectedPlanDay = 1, modalContext = null;
// state 在寫入完成前就可能更新；捷徑操作以最後一次成功保存的設定為準。
let savedProfile, settingsPage = null;
let tab = 'training', exerciseList = null, noticeTimer, backups = [], damagedCopy = null;
let saveQueue = Promise.resolve();
// base 是這一頁所依據、最後一次和資料庫一致的資料；behind 表示其他分頁有更新但畫面還有未存輸入。
let base, behind = false, saveFailed = false, viewGeneration = 0, draftOutdated = false;
let persistence = null, persistenceAsked = false;
let exerciseSearch = '';
const openMuscles = new Set();
const weightColumns = new Map();
// 勾選後改過數字或失敗標記的組：下一次點 ✓ 是更新，不是取消。
const editedRows = new Set();
const repeatTapMs = 800;
let lastTick = null;
let localEditVersion = 0;
let displayedCharts = [];
let chartCandidates;
let savedPlan = null;
const expandedCards = new Set();
const machineDraft = new Map();
const chartMetrics = new Map();
const automaticDrafts = new WeakMap();
function draftExercise(id) { return { ...exercise(id), ...machineDraft.get(id) }; }
// 課表草稿：目前訓練日、其中一張卡、畫面元素所在的卡，以及那張卡實際用的動作設定。
const selectedDraftDay = () => planDraft.find(day => day.day === selectedPlanDay);
const draftItem = id => planItem(planDraft, selectedPlanDay, id);
const draftCard = element => draftItem(element.closest('[data-item]').dataset.item);
const draftMove = item => core.planExercise(draftExercise(item.exerciseId), item, state);
const inputSet = (item, input) => item.sets.find(set => set.id === input.closest('[data-set]').dataset.set);
let progressionDraft;
const saveFeedback = new WeakMap();
// A pound value stores kg to two decimals. Keep finer kg input while this draft set is being displayed in lb.

let syncController;
const cloudUI = createCloudUI({
  getController: () => syncController,
  beforeAction: () => saveQueue,
  onError: message => notify(message, true),
});

function number(value) { return value === '' || value == null ? null : Number(value); }
function clone(value) { return structuredClone(value); }
// 兩個分頁會各自新增，編號不能照順序取，否則不同的場次或動作會撞成同一筆。
function uid(prefix) { return `${prefix}-${crypto.randomUUID()}`; }
function program() { return activeProgressionProgram(core.currentProgram(state)); }
function exercise(id) { return state.exercises.find(item => item.id === id); }
function field(label, name, value, options = '') { return `<label class="field"><span>${esc(t(label))}</span><input name="${esc(name)}" value="${esc(value)}" ${options}></label>`; }
function numeric(label, name, value, options = '') { return field(label, name, value, `type="number" inputmode="decimal" min="0" ${options.includes('step=') ? '' : 'step="any"'} ${options}`); }
// 次數只收整數；舊資料若有小數仍可照常儲存。
const countStep = (mode, value) => mode === 'reps' && (value == null || Number.isInteger(value)) ? 'step="1"' : 'step="any"';
const closeButton = () => `<button type="button" class="quiet close" data-action="close-dialog" aria-label="${t('關閉')}">×</button>`;
const cancelButton = () => `<button type="button" data-action="close-dialog">${t('取消')}</button>`;
function weightField(label, value, move, attributes) {
  return field(label, 'weight', value, `type="number" ${move.weightBasis === 'added' && move.mode !== 'time' ? 'inputmode="text"' : 'inputmode="decimal" min="0"'} step="any" ${attributes}`);
}
function options(entries, selected) { return Object.entries(entries).map(([value, label]) => `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(t(label))}</option>`).join(''); }
function setSaveStatus(message, failed = false) {
  const status = document.querySelector('#save-status');
  status.dataset.label = message;
  status.textContent = t(message);
  status.classList.toggle('error', failed);
  status.dataset.saved = String(message === '本機已存');
}
let noticeMessage;
function notify(message, error = false, values) {
  noticeMessage = { key: messageKey(message), values };
  clearTimeout(noticeTimer);
  const element = document.querySelector('#notice');
  element.hidden = false; element.textContent = t(noticeMessage.key, values); element.classList.toggle('error', error);
  if (!error) noticeTimer = setTimeout(() => { element.hidden = true; }, 6500);
}
// S2：刪除後短時間內可以復原。restore 回傳 false 代表內容已再改過，不再套用。
const undoBar = document.querySelector('#undo-bar');
const UNDO_MS = 10_000;
let undoTimer, undoRemoval = null;
function offerUndo(message, restore, values) {
  clearTimeout(undoTimer);
  undoRemoval = restore;
  undoBar.querySelector('span').textContent = t(message, values);
  undoBar.hidden = false;
  undoTimer = setTimeout(closeUndo, UNDO_MS);
}
function closeUndo() { clearTimeout(undoTimer); undoRemoval = null; undoBar.hidden = true; }
// 刪除課表的組或動作：先記下這一天原本的內容，之後沒有再改時才放回去。
// 放回原本的物件（不是複本），自動帶入與拖曳前順序才對得上。
function removeFromPlan(message, remove) {
  const draft = planDraft, dayNumber = selectedPlanDay, day = draft.find(item => item.day === dayNumber);
  const orders = editableItemOrders();
  const before = orders.map(items => items.map(item => [item, { ...item }]));
  remove(orders);
  const after = JSON.stringify(orders);
  render();
  offerUndo(message, () => {
    if (planDraft !== draft || day.items !== orders[0] || JSON.stringify(orders) !== after) return false;
    before.forEach((entries, index) => orders[index].splice(0, orders[index].length, ...entries.map(([item, original]) => {
      for (const key of Object.keys(item)) delete item[key];
      return Object.assign(item, original);
    })));
    tab = 'plan'; exerciseList = null; settingsPage = null; selectedPlanDay = dayNumber;
    render();
  });
}
function showSaved(button) {
  if (!button) return;
  const previous = saveFeedback.get(button);
  clearTimeout(previous?.timer);
  const label = previous?.label ?? [...button.childNodes];
  button.textContent = t('已儲存 ✓');
  const timer = setTimeout(() => { button.replaceChildren(...label); saveFeedback.delete(button); }, 2000);
  saveFeedback.set(button, { label, timer });
}
function planHasEdits() {
  return Boolean(planDraft && (machineDraft.size || planFingerprint(planDraft, progressionDraft) !== savedPlan || main.querySelector('[data-plan-field]:invalid')));
}
function planFingerprint(days, defaults) {
  return JSON.stringify([days, defaults ?? null]);
}
const weeklyMarkdown = () => withReplyFormat(core.exportWeekly(state, currentReportDate(), localDate()));
const draftConflict = () => new Error(t('資料已變更，草稿仍保留。請先複製草稿，再從「課表工具」放棄修改，載入最新版課表。'));
function requireCurrentDraft() { if (draftOutdated) throw draftConflict(); }
function dropPlanDraft() { planDraft = null; progressionDraft = undefined; savedPlan = null; machineDraft.clear(); }
function visiblePlanMarkdown() {
  const invalid = main.querySelectorAll('[data-plan-field]:invalid');
  let days = planDraft;
  if (invalid.length) {
    // Invalid inputs stay on screen while the editor retains their last valid values.
    days = clone(planDraft);
    const day = days.find(day => day.day === selectedPlanDay);
    for (const input of invalid) {
      const item = day.items.find(item => item.id === input.closest('[data-item]').dataset.item);
      const set = inputSet(item, input);
      set[input.dataset.planField] = NaN;
    }
  }
  return withReplyFormat(core.exportPlan(state, { days, draft: planHasEdits() }));
}
function updatePlanSaveNote() {
  const note = main.querySelector('.unsaved-note');
  if (!note) return;
  // P307：沒有修改時整列隱藏，出現儲存鈕本身就代表有未儲存的修改。
  const dirty = planHasEdits();
  note.hidden = !dirty;
  note.closest('.plan-save').hidden = !dirty;
  const preview = main.querySelector('#plan-export[open] #plan-markdown');
  if (preview) preview.value = visiblePlanMarkdown();
}
function valid(element, selector = 'input:invalid, textarea:invalid, select:invalid') {
  const invalid = element.querySelector(selector);
  if (invalid) { invalid.reportValidity(); return false; }
  return true;
}
function validPlan() {
  const invalid = main.querySelector('.set-editor input:invalid, [data-load-step]:invalid, #day-count:invalid');
  if (invalid) { invalid.reportValidity(); return false; }
  return true;
}
const syncSaved = () => syncController?.saved().catch(error => notify(error.message, true));
function persist(next, { profilePatch, bodyweights, expectedState } = {}) {
  const editVersion = ++localEditVersion, generation = viewGeneration;
  const nextState = { ...next, meta: { ...next.meta, updatedAt: new Date().toISOString() } };
  if (!profilePatch && !expectedState) state = nextState;
  // state 只會整份換新，不會就地修改；儲存層檢查時會自己複製，這裡只換最外層。
  const snapshot = { ...nextState };
  setSaveStatus('正在保存…');
  const saving = saveQueue.catch(() => {}).then(async () => {
    if (generation !== viewGeneration) throw replacedByOtherTab();
    // 分頁只合併最後成功寫入的欄位，連續儲存也不會帶回被丟棄的草稿。
    snapshot.profile = profilePatch ? { ...savedProfile, ...profilePatch } : savedProfile;
    if (Object.hasOwn(snapshot.profile, 'specialBarWeights')) snapshot.schemaVersion = Math.max(snapshot.schemaVersion, BAR_AND_ORIGIN_VERSION);
    if (Object.hasOwn(snapshot.profile, 'kettlebellWeights')) snapshot.schemaVersion = Math.max(snapshot.schemaVersion, KETTLEBELL_VERSION);
    if (Object.hasOwn(snapshot.profile, 'liftTargets')) snapshot.schemaVersion = Math.max(snapshot.schemaVersion, targetsVersion(snapshot.profile.liftTargets));
    snapshot.bodyweights = bodyweights ?? state.bodyweights;
    const fresh = claims.noteState(snapshot);
    snapshot.profile = claims.withPending(snapshot.profile);
    const saved = await saveOverBase(snapshot, expectedState);
    base = saved; saveFailed = false;
    requestPersistence();
    if (expectedState) state = nextState;
    savedProfile = saved.profile;
    claims.settle(saved.profile); claims.announce(fresh);
    state = { ...state, schemaVersion: Math.max(state.schemaVersion, saved.schemaVersion), profile: saved.profile, bodyweights: saved.bodyweights,
      meta: editVersion === localEditVersion ? saved.meta : state.meta };
    const shortcutActions = main.querySelector('#shortcut-actions');
    if (shortcutActions) shortcutActions.innerHTML = renderShortcutActions(savedProfile);
    syncSaved();
    if (editVersion === localEditVersion && noteTimer === null) {
      setSaveStatus('本機已存');
    }
    if (store.isBehind(saved)) void readOtherTabs();
  }).catch(error => {
    if (error.code === 'TAB_REPLACED') { notify(error.message, true); throw error; }
    if (error.code === 'STALE_DOCUMENT') {
      setSaveStatus('本機資料已更新');
      throw error;
    }
    saveFailed = true;
    setSaveStatus('保存失敗', true);
    notify('本機保存失敗，輸入仍保留在畫面。請先匯出 JSON 備份：{error}', true, {error: error.message});
    throw error;
  });
  // 設定寫入失敗時，只有表單保留草稿。離開後可以直接使用已存資料。
  saveQueue = saving.catch(error => { if (!profilePatch && !expectedState && error.code !== 'TAB_REPLACED') throw error; });
  saveQueue.catch(() => {});
  return saving;
}
const replacedByOtherTab = () => Object.assign(new Error(t('已改用另一個分頁的資料。')), { code: 'TAB_REPLACED' });
// 其他分頁也改了同一筆時停下來讓使用者選；選之前兩邊的資料都不動。
async function saveOverBase(snapshot, expectedState) {
  let accepted;
  while (true) {
    try { return await store.save(snapshot, { expectedState, base, accepted }); }
    catch (error) {
      if (error.code !== 'TAB_CONFLICT') throw error;
      if (await askTabConflict(error.conflicts) === 'mine') { accepted = error.conflicts; continue; }
      // 這一頁排隊中的存檔都建立在被放棄的內容上，一起作廢。
      const latest = await store.load();
      localEditVersion++; viewGeneration++;
      showLatest(latest);
      throw replacedByOtherTab();
    }
  }
}
function askTabConflict(conflicts) {
  const box = document.querySelector('#tab-conflict');
  const session = conflicts.find(entry => entry.kind === 'session');
  const differences = session && compareSessions(...[session.mine, session.theirs].map(value => value ? [value] : []));
  const side = (value, summary) => value ? sideDetails(summary) : `<p>${t('已刪除')}</p>`;
  const kinds = { session: '訓練', program: '課表', exercise: '動作', bodyweight: '體重', profile: '設定', archive: '紀錄' };
  const known = session && (session.mine ?? session.theirs);
  box.innerHTML = `<h2 id="tab-conflict-title">${t(session ? '另一個分頁也改了這場訓練' : '另一個分頁也改了同一筆資料')}</h2>
    <p>${esc(session ? `${shortDate(known.date)} · ${sessionDayTitle(known)}` : [...new Set(conflicts.map(entry => t(kinds[entry.kind])))].join('、'))}</p>
    ${session ? `<div class="cloud-comparison"><div><h3>${t('這一頁')}</h3>${side(session.mine, differences.mine)}</div><div><h3>${t('另一個分頁')}</h3>${side(session.theirs, differences.theirs)}</div></div>${session.mine && session.theirs ? differenceList(differences, t('這一頁'), t('另一個分頁')) : ''}` : ''}
    <p class="hint">${t('請選一份保留。其他沒有衝突的資料，兩邊都會留下。')}</p>
    <div class="actions end"><button type="button" value="theirs">${t('用另一個分頁的')}</button><button type="button" value="mine">${t('用這一頁的')}</button></div>`;
  setSaveStatus('等你選擇');
  return new Promise(resolve => {
    box.oncancel = event => event.preventDefault();
    box.onclick = event => {
      const choice = event.target.closest('button')?.value;
      if (!choice) return;
      box.close();
      setSaveStatus('正在保存…');
      resolve(choice);
    };
    showDialog(box);
  });
}
function ensureDraft() {
  if (planDraft) return;
  draftOutdated = false;
  const active = program();
  planDraft = clone(active.days);
  progressionDraft = clone(active.progressionDefaults);
  savedPlan = planFingerprint(planDraft, progressionDraft);
}
// Keep a separate copy of the links for the pre-drag order. Other card edits survive leaving the page.
const orderBeforeDrag = new WeakMap();
function editableItemOrders() {
  const day = selectedDraftDay();
  const previous = orderBeforeDrag.get(day);
  return previous ? [day.items, previous] : [day.items];
}
function discardDragOrders() {
  for (const day of planDraft ?? []) {
    if (orderBeforeDrag.has(day)) {
      const current = new Map(day.items.map(item => [item.id, item]));
      day.items = orderBeforeDrag.get(day).filter(item => current.has(item.id)).map(original => {
        const item = current.get(original.id);
        clearGroup(item);
        return Object.assign(item, groupFields(original));
      });
      orderBeforeDrag.delete(day);
    }
  }
}
enablePlanDrag(main, (id, to) => {
  const day = selectedDraftDay();
  const from = day.items.findIndex(item => item.id === id);
  if (from === to || from < 0) return;
  if (!orderBeforeDrag.has(day)) orderBeforeDrag.set(day, day.items.map(item => ({ ...item })));
  moveGroupMember(day.items, from, to);
  render();
});
function renderPageHeader(detail) {
  const header = document.querySelector('.app-header');
  header.hidden = tab === 'training' && Boolean(activeSession);
  const inList = tab === 'plan' && exerciseList;
  const pageNames = { training: t('訓練'), plan: t('課表'), history: t('紀錄'), achievements: tab === 'achievements' ? achievementTitle(achievements()) : '', profile: t('設定') };
  document.querySelector('#page-title').textContent = detail ? displayExerciseName(detail) : (inList ? t('選擇動作') : pageNames[tab]);
  header.classList.toggle('exercise-detail-header', Boolean(detail));
  const inSettings = tab === 'profile' && Boolean(settingsPage) && !detail;
  header.classList.toggle('settings-header', inSettings);
  header.classList.toggle('compact-page-heading', !detail && !inList && !inSettings && !['achievements', 'profile'].includes(tab));
  document.querySelector('#settings-back').textContent = t('‹ 設定');
  document.querySelector('#settings-back').hidden = !inSettings;
  if (inSettings) document.querySelector('#page-title').textContent = t(settingTitles[settingsPage]);
  document.querySelector('#theme-choice').hidden = tab !== 'training';
  cloudUI.showHomeLogin(tab === 'training' && !activeSession, Boolean(cloudApi.getSession()));
  const action = document.querySelector('#page-action');
  action.hidden = !detail && !inList;
  if (detail) {
    action.dataset.action = 'back-to-exercises';
    action.textContent = t('回動作清單');
  } else if (inList) {
    action.dataset.action = 'close-exercises';
    action.textContent = t('取消');
  } else {
    delete action.dataset.action;
  }
}
const FOCUS_KEYS = ['id', 'name', 'type', 'data-action', 'data-id', 'data-item-id', 'data-day', 'data-direction', 'data-basis', 'data-key', 'data-measure', 'data-metric',
  'data-section', 'data-actual', 'data-bodyweight-reference', 'data-plan-field', 'data-session-field'];
const FOCUS_SCOPES = ['id', 'data-row', 'data-set', 'data-item', 'data-item-id'];
const attributeSelector = (element, names) => names.filter(name => element.hasAttribute(name)).map(name => `[${name}="${CSS.escape(element.getAttribute(name))}"]`).join('');
// 整頁重畫前記下焦點在哪個控制項，重畫後還給同一個。觸控時不還給輸入欄位，避免鍵盤彈出。
function rememberFocus() {
  const element = document.activeElement;
  const keyboard = document.documentElement.classList.contains('keyboard-focus');
  // 按鈕暫停使用時瀏覽器會先收走焦點，重畫後從頁面內容接續。
  if (keyboard && (!element || element === document.body)) return { keyboard };
  if (!element || element === main || !main.contains(element)) return null;
  if (!keyboard && element.matches('textarea, select, input:not([type=checkbox], [type=radio])')) return null;
  const scopes = [];
  for (let parent = element.parentElement; parent && parent !== main; parent = parent.parentElement) {
    const selector = attributeSelector(parent, FOCUS_SCOPES);
    if (selector) scopes.unshift(selector);
  }
  const selector = [...scopes, element.localName + attributeSelector(element, FOCUS_KEYS)].join(' ');
  const card = element.parentElement.closest('[data-item], [data-item-id]');
  return { keyboard, selector, index: [...main.querySelectorAll(selector)].indexOf(element), card: card && attributeSelector(card, FOCUS_SCOPES) };
}
function returnFocus(spot) {
  if (!spot) return;
  const focus = element => { element?.focus({ preventScroll: true }); return Boolean(element) && document.activeElement === element; };
  const target = spot.selector && main.querySelectorAll(spot.selector)[spot.index];
  if (focus(target) || !spot.keyboard) return;
  // 收合的選單裡不能放焦點，改放在選單按鈕；控制項已消失時放在同一張卡，卡也不在就放在頁面內容。
  if (focus(target?.closest('details:not([open])')?.querySelector('summary'))) return;
  if (spot.card && focus(main.querySelector(spot.card))) return;
  focus(main);
}
function render() {
  const focused = rememberFocus();
  if (settingsPage !== 'shortcut') stopSoundPreview?.();
  if (tab !== 'plan') discardDragOrders();
  const inExerciseLibrary = tab === 'plan' || (tab === 'profile' && settingsPage === 'exercises');
  const detail = inExerciseLibrary && exerciseList?.detailId ? exercise(exerciseList.detailId) : null;
  renderPageHeader(detail);
  document.querySelectorAll('[data-tab]').forEach(button => {
    const selected = button.dataset.tab === tab;
    button.classList.toggle('active', selected); button.setAttribute('aria-current', selected ? 'page' : 'false');
  });
  const views = { training: renderTraining, plan: renderPlan, history: renderHistory, achievements: () => achievementsPage(achievements()), profile: renderProfile };
  main.innerHTML = cloudUI.renderConflict() + (detail ? renderExerciseDetail(detail) : views[tab]());
  if (tab === 'plan') fitPlanSuggestionTitles(main);
  if (settingsPage === 'shortcut') refreshPushSettings();
  updatePlanSaveNote();
  scheduleDrafts();
  void keepAwake.sync();
  showLatestPoints();
  returnFocus(focused);
  showGrowthMoment();
}
// 剛升級或三關剛過時，回到首頁才提示；已開著其他彈窗就等下次。
function showGrowthMoment() {
  if (!state || tab !== 'training' || activeSession || starting || document.querySelector('dialog[open]')) return;
  if (growthMoments(strengthModel(state), store.accountOf(base), () => main.querySelector('.home-growth')) === 'unlock') showGrowthDialog('growth-unlock', unlockDialog());
}
function showGrowthDialog(type, content) {
  modalContext = { type };
  dialog.innerHTML = closeButton() + content;
  showDialog(dialog);
}
async function saveGrowth(options, keepOpen = false) {
  if (dialog.inert) return false;
  dialog.inert = true;
  try {
    await persist(state, { ...options, expectedState: state });
    if (!keepOpen) dialog.close();
    render();
    return true;
  } finally { dialog.inert = false; }
}
// 換段位名稱後彈窗留著，直接看到新的段位表。
async function saveRankStyle(select) {
  if (await saveGrowth({ profilePatch: { rankStyle: select.value } }, true).catch(error => { select.value = state.profile.rankStyle ?? 'standard'; throw error; })) {
    showGrowthDialog('growth-ranks', ranksDialog(strengthModel(state)));
    dialog.querySelector('#rank-style').focus({ preventScroll: true });
  }
}
function saveGrowthBody(form) {
  const sex = form.elements.sex.value, value = Number(form.elements.weight.value), date = localDate();
  // 體重沒改就不多記一筆；同一天再改時取代當天那筆。
  const bodyweights = strengthModel(state).bodyweight === value ? state.bodyweights
    : [...state.bodyweights.filter(entry => entry.date !== date), { id: uid('bodyweight'), date, value, createdAt: new Date().toISOString() }];
  return saveGrowth({ profilePatch: { sex }, bodyweights });
}
function actualText(row) {
  // 上次明細會在成績後另標失敗；成績本身只列重量、主要值與 RPE。
  if (core.usesBodyweightReference(row) || row.actual.walkMode || ['added','assisted', 'weighted'].includes(row.exercise.weightBasis)) return core.formatRow({ ...row, failed: false }, false, t);
  const actual = row.actual;
  const weight = row.exercise.mode === 'time' || row.exercise.weightBasis === 'bodyweight' ? t('徒手') : actual.weight == null ? blankWeight(row.exercise) : core.formatWeight(row.exercise, actual.weight, actual.weightLb, actual.weightUnit);
  return `${weight} × ${actual.value ?? '—'} ${t(UNITS[row.exercise.mode])}＠${actual.rpe ?? ''}`;
}
function recentText(exerciseId, excludedId = null) {
  const move = exercise(exerciseId);
  const matches = row => isMainRow(row) && row.exercise.id === exerciseId && row.exercise.mode === move.mode &&
    row.exercise.weightBasis === move.weightBasis && core.rowStatus(row).done;
  const session = historyOrder().find(item => item.id !== excludedId && item.rows.some(matches));
  if (!session) return t('尚無記錄');
  const rows = session.rows.filter(matches);
  return `${formatDate(session.date)}｜${rows.map(row => `${row.side ? `${row.side === 'left' ? t('左') : t('右')} ` : ''}${actualText(row)}`).join('；')}`;
}
const blankWeight = move => move.weightBasis === 'added' ? t('徒手') : t('重量未填');
const moveNoteLabel = () => activeSession.date === localDate() ? '今天的備註' : '當天的備註';
function renderMoveNote(itemId) {
  const note = activeSession.moveNotes?.[itemId];
  return note ? `<p class="move-note">${esc(note)}</p>` : '';
}
function renderExerciseNote(move) {
  return move.note ? `<p class="hint exercise-note">${esc(move.note)}</p>` : '';
}
function shortDate(date) {
  const year = Number(date.slice(0, 4)) !== new Date().getFullYear();
  return formatDate(date, { short: true, year });
}
function datePill(label, caption, date, attributes) {
  return `<label class="picker-pill"><span class="pill-face" aria-hidden="true"><span class="pill-caption">${esc(caption)}</span></span>
    <input type="date" aria-label="${esc(label)}" value="${esc(date)}" ${attributes} required></label>`;
}
function trainingDateCaption(date) {
  if (!date) return t('選擇日期');
  const caption = `${shortDate(date)} (${new Intl.DateTimeFormat(getLanguage(), { weekday: getLanguage() === 'en' ? 'short' : 'narrow' }).format(new Date(`${date}T12:00:00`))})`;
  return date === localDate() ? t('今天 {date}', { date: caption }) : caption;
}
function dayExercises(day) {
  return day.items.map(item => displayExerciseName(exercise(item.exerciseId))).join(' · ') || t('先在課表加入動作');
}
function homeOverview(day) {
  if (!day.items.length) return esc(dayExercises(day));
  const names = day.items.slice(0,2).map(item => displayExerciseName(exercise(item.exerciseId)));
  return esc(t('{names} 等 {count} 個動作',{ names:names.join('、'), count:day.items.length }));
}
function sessionExercises(session) {
  const items = new Map((session.plannedItems || []).map(item => [item.id, item.exercise]));
  for (const row of session.rows) if (!items.has(row.itemId)) items.set(row.itemId, row.exercise);
  // 整張都改做別的動作時，只列實際改做的動作。
  for (const id of new Set(session.rows.filter(isReplaced).map(row => row.itemId))) {
    if (session.rows.every(row => row.itemId !== id || isReplaced(row))) items.delete(id);
  }
  return items;
}
function loggedSets(session) {
  return t('已記 {actual}／{planned} 組', core.sessionSummary(session));
}
function resumeHeading(session) {
  return `${shortDate(session.date)} · ${sessionPlanLabel(session)}${sessionDayTitle(session)}`;
}
function resumeHero(session) {
  const names = Array.from(sessionExercises(session).values(), move => displayExerciseName(move));
  return `<p class="eyebrow">${t('尚未結束')}</p><h2>${esc(resumeHeading(session))}</h2>
    <p class="muted resume-description">${esc([loggedSets(session), ...names].join(' · '))}</p>
    <button type="button" class="primary start-training" data-action="open-session" data-id="${esc(session.id)}">${t('繼續訓練')}</button>`;
}
function renderTraining() {
  if (activeSession) return renderSession();
  const days = program().days;
  const next = core.nextDay(state);
  const today = localDate();
  const [latest, ...older] = state.sessions.filter(session => !session.ended).reverse().sort((a, b) => b.date.localeCompare(a.date));
  const homeDay = days[next - 1];
  const planName = planList(state).length > 1 ? `<p class="eyebrow plan-name">${esc(planLabel())}</p>` : '';
  const start = `<form id="start-form"><div class="home-when">${datePill(t('訓練日期'), trainingDateCaption(today), today, `name="date" max="${today}"`)}${planName}</div>
    <div class="home-choices"><h2>${esc(dayTitle(next, homeDay.name))}</h2><label class="picker-pill change-training"><span class="pill-face">⇄ ${t('換訓練日')}</span>
      <select name="day" aria-label="${t('換訓練日')}">${days.map(day => `<option value="${day.day}" ${day.day === next ? 'selected' : ''}>${esc(dayTitle(day.day, day.name))}</option>`).join('')}</select></label></div>
    <details class="home-preview"><summary>${homeOverview(homeDay)}</summary><p class="muted home-exercises">${esc(dayExercises(homeDay))}</p></details>
    <button class="primary start-training" type="submit"><span aria-hidden="true">▷</span> ${t('開始訓練')}</button></form>`;
  const growth = growthCards(strengthModel(state), today), guide = homeGuide.entry();
  return `<section class="card hero home-hero">${latest ? resumeHero(latest) : start}</section>
    ${latest ? `<details class="new-training"><summary>${t('改開新的訓練（{day}）', {day:esc(dayTitle(next, homeDay.name))})}</summary><div class="card hero">${start}</div></details>` : ''}
    <div class="home-edit">${growth && guide}<button type="button" data-action="go-plan">✎ ${t('編輯這天課表')}</button></div>
    ${older.length ? `<section class="unfinished-sessions"><h2>${t('尚未結束的訓練')}</h2>${older.map(session =>
      `<button type="button" class="card day-card resume-card" data-action="open-session" data-id="${esc(session.id)}">
        <strong>${esc(resumeHeading(session))}</strong><small>${loggedSets(session)}</small><span aria-hidden="true">›</span></button>`
    ).join('')}</section>` : ''}
    ${growth}
    ${growth ? '' : guide}`;
}
const sessionUnits = { reps: '次', steps: '步', seconds: '秒', time: '秒', distance: '公尺' };
const invalidSessionFields = '[data-actual]:invalid, [data-bodyweight-reference]:invalid, [data-session-field]:invalid';
function weightHeading(move, unit = 'kg') {
  const names = { dumbbell:'啞鈴', assisted:'機台輔助', machine:'器械重量', added:'增減重量' };
  const label = move.loadEquipment ? weightBasisLabel(move,state) : names[move.weightBasis] ?? weightBasisLabel(move,state);
  return t('{label} {unit}',{label:t(label),unit:unit ?? 'kg'});
}
function measureHeading(move, id, scope, key, value, label) {
  const walk = key === 'walkMode';
  if (walk) {
    label = isWalk(move.mode) ? t(value === 'steps' ? (move.unilateral ? '每側步數' : '行走步數') : (move.unilateral ? '每側公尺' : '公尺'))
      : t(measureLabel(move,state) ?? (move.mode === 'reps' && scope === 'plan' ? '次數' : sessionUnits[move.mode]));
  }
  if (walk ? !isWalk(move.mode) : !label || !selectableWeight(move)) return esc(label);
  return `<button type="button" class="measure-heading" data-action="card-measure" data-id="${id}" data-scope="${scope}" data-measure="${key}" aria-haspopup="dialog">${esc(label)} <span aria-hidden="true">⌄</span></button>`;
}

function showMeasure(id,scope,key) {
  const plan = scope === 'plan';
  const item = plan && draftItem(id);
  const move = plan ? draftMove(item) : sessionItemExercise(id);
  const walk = key === 'walkMode', stock = physicalStock(move);
  const shared = plan && !walk && !stock && !move.loadEquipment && ['machine','assisted'].includes(move.weightBasis);
  const value = plan ? (walk ? move.mode : snapshotWeightUnit(move)) : sessionMeasure(activeSession,id,move)[key];
  const title = walk ? '行走記錄方式' : stock ? (usesKettlebell(move) ? '壺鈴分區' : '啞鈴分區') : move.weightBasis === 'assisted' ? '輔助重量單位' : '器械重量單位';
  const choices = walk ? [['steps','步數'],['distance','距離（公尺）']] : stock ? [['kg','公斤區 kg'],['lb','磅區 lb']] : [['kg','公斤 kg'],['lb','磅 lb']];
  const explanation = walk ? (plan ? '步數和公尺的目標分開保存。' : '已確認的組不變，其餘組改用新記法。')
    : stock ? '已填的組保留原本的重量與單位。新選的重量來自所選分區。' : '切換後顯示換算值，保留原輸入數字與單位。';
  const scopeText = plan ? (shared ? '同一動作的所有課表卡一起改。按頁底「儲存課表」後生效。' : '按頁底「儲存課表」後生效。') : '只影響本次訓練的這張卡。';
  modalContext = { type:'card-measure', id,scope,key,move,item,shared };
  dialog.innerHTML = `${closeButton()}
    <p class="hint">${esc(displayExerciseName(move))} · ${t(plan ? (shared ? '同一動作的所有課表卡' : '這張課表卡') : '本次訓練的這張卡')}</p>
    <h2 id="exercise-dialog-title">${t(title)}</h2><div class="unit-choices">${choices.map(([code,label]) => `<button data-action="select-measure" data-value="${code}" aria-pressed="${value === code}">${t(label)} ${value === code ? '✓' : ''}</button>`).join('')}</div>
    <p class="hint">${t(explanation)} ${t(scopeText)}</p>`;
  showDialog(dialog);
}

function setPlanWeightUnit(item,move,value,shared) {
  const before = snapshotWeightUnit(move);
  if (before === value) return;
  if (physicalStock(move)) {
    for (const set of item.sets) if (set.weight != null) set.stockUnit ??= inputWeightUnit(move,set);
  }
  if (move.weightBasis === 'dumbbell') { item.stockUnit = value; return; }
  if (!shared) item.independentWeightUnits = true;
  if (item.loadEquipment) {
    const spec = item.loadEquipment; spec.step = convertedStep(spec.step,before,value);
    if (spec.step == null) delete spec.step;
    spec.unit = value;
  } else if (move.weightBasis === 'weighted') item.externalUnit = value;
  else if (shared) {
    const live = draftExercise(move.id);
    const step = convertedStep(move.machineStep ?? effectiveProgression(progressionDraft,item.progression)?.step ?? 1,before,value);
    if (supportsMachineUnit(live)) machineDraft.set(move.id,{ machineUnit:value, machineStep:step });
    else machineDraft.set(move.id,{ sharedAssistance:{unit:value,step} });
    for (const day of planDraft) for (const card of day.items) {
      if (card.exerciseId === move.id && card.assistanceMachine) card.assistanceMachine = {unit:value,step};
    }
  }
}
async function selectMeasure(value) {
  const { id,scope,key,move,item,shared } = modalContext;
  if (scope === 'plan') {
    if (key === 'walkMode') switchPlanWalk(item,move.mode,value);
    else setPlanWeightUnit(item,move,value,shared);
  } else if (key === 'weightUnit' && fixableUnit(move) && !modalContext.once && sessionMeasure(activeSession,id,move).weightUnit !== value) {
    // P409：標錯單位和臨時換一台機器是兩回事，由使用者選。
    modalContext = { ...modalContext, value };
    dialog.innerHTML = `${closeButton()}<p class="hint">${esc(displayExerciseName(move))}</p>
      <h2 id="exercise-dialog-title">${t('為什麼改成{unit}？', { unit: t(unitNames[value]) })}</h2><div class="unit-choices">
      <button type="button" data-action="open-unit-fix" data-value="${value}"><span>${t('單位標錯了')}<small>${t('數字不變，課表一起改，舊紀錄可選')}</small></span></button>
      <button type="button" data-action="measure-once" data-value="${value}"><span>${t('只有這次用{unit}', { unit: t(unitNames[value]) })}<small>${t('課表和舊紀錄不變')}</small></span></button></div>`;
    dialog.scrollTop = 0;
    dialog.querySelector('[data-action=open-unit-fix]').focus();
    return;
  } else await applySessionEdit(switchSessionMeasure(activeSession,id,move,key,value));
  dialog.close(); render();
  main.querySelector(`[data-action=card-measure][data-id="${CSS.escape(id)}"][data-measure="${key}"]`)?.focus({preventScroll:true});
}
// P408：機器上的單位標錯時，數字不變、只換單位；課表一起改，舊場次由使用者勾選。
const unitNames = { kg: '公斤', lb: '磅' };
const fixValues = (rows, to) => {
  const label = values => { const unit = values.weightUnit === 'lb' ? 'lb' : 'kg'; return `${dumbbellDisplayWeight(values.weight, unit, values.weightLb)} ${unit}`; };
  const pick = key => [...new Set(rows.map(row => row[key]).filter(values => values.weight != null && (values.weightUnit ?? 'kg') !== to).map(label))].join('、');
  const actual = pick('actual');
  return actual || t('目標 {weight}', { weight: pick('target') });
};
function showUnitFix(move, to) {
  const target = { exerciseId: move.id, weightBasis: move.weightBasis, to }, from = to === 'lb' ? 'kg' : 'lb';
  const list = unitFixSessions(state, target);
  const blocked = planHasEdits();
  const names = { from: t(unitNames[from]), to: t(unitNames[to]) };
  modalContext = { type: 'unit-fix', move, target };
  dialog.innerHTML = `${closeButton()}<p class="hint">${esc(displayExerciseName(move))}</p>
    <h2 id="exercise-dialog-title">${t('更正單位')}</h2>
    <div class="unit-direction" role="group" aria-label="${t('更正單位')}">${['lb', 'kg'].map(unit => `<button type="button" data-action="unit-fix-direction" data-value="${unit}" aria-pressed="${unit === to}">${t('{from}改成{to}', { from: t(unitNames[unit === 'lb' ? 'kg' : 'lb']), to: t(unitNames[unit]) })}</button>`).join('')}</div>
    <p>${t('數字不變，例如 40 {from} 改成 40 {to}。這個動作的課表會一起改。', { from, to })}</p>
    <form id="unit-fix-form">${list.length ? `<h3>${t('要更正的訓練')}</h3><div class="unit-fix-list">${list.map(({ session, rows }) => `<label class="check"><input type="checkbox" name="session" value="${esc(session.id)}" checked><span>${esc(formatDate(session.date))}<small>${esc(fixValues(rows, to))}</small></span></label>`).join('')}</div>`
      : `<p class="hint">${t('沒有以{from}記錄的訓練。', names)}</p>`}
      ${archivedUnit(state, target) ? `<p class="hint">${t('一年以前的紀錄只留每週摘要，不會更正。')}</p>` : ''}
      ${blocked ? `<p class="notice error" role="alert">${t('課表有未儲存的草稿，請先回課表儲存')}</p>` : ''}
      <div class="actions end">${cancelButton()}<button type="submit" class="primary" ${blocked ? 'disabled' : ''}>${t('更正')}</button></div></form>`;
  showDialog(dialog);
}
// 從選單打開時，先列紀錄裡還在用的單位。
function openUnitFix(move) {
  const count = to => unitFixSessions(state, { exerciseId: move.id, weightBasis: move.weightBasis, to }).length;
  showUnitFix(move, count('lb') || !count('kg') && snapshotWeightUnit(move) === 'kg' ? 'lb' : 'kg');
}
async function saveUnitFix(sessionIds) {
  const { target } = modalContext;
  if (activeSession) { await saveActive(); await saveQueue; }
  const previous = state, session = activeSession, draft = session && !session.counted ? session : null;
  const { state: next, session: fixedDraft } = correctUnits(previous, target, sessionIds, draft && clone(draft));
  const profilePatch = next.profile === previous.profile ? undefined : { liftTargets: next.profile.liftTargets };
  if (!await persistPlan(next, { expectedState: previous, profilePatch })) return;
  const after = state;
  // 只換單位，不關掉正在看的訓練。
  const reopen = kept => { dropPlanDraft(); if (draft && activeSession?.id === draft.id) activeSession = kept; else if (activeSession) keepSession(activeSession); editedRows.clear(); weightColumns.clear(); };
  reopen(fixedDraft);
  dialog.close(); render(); notify('單位已更正');
  offerUndo('單位已更正', async () => {
    const same = ['programs', 'sessions', 'exercises', 'plans', 'currentProgramId'].every(key => state[key] === after[key]);
    if (!same || planHasEdits() || draft && activeSession !== fixedDraft) return false;
    const restored = { ...state };
    for (const key of ['programs', 'sessions', 'exercises', 'currentProgramId']) restored[key] = previous[key];
    if (previous.plans) restored.plans = previous.plans;
    if (!await persistPlan(restored, { expectedState: state, profilePatch: profilePatch && { liftTargets: previous.profile.liftTargets } })) return;
    reopen(draft); render();
  });
}
function displayedUnit(move,values,unit,confirmed) {
  if (values.weight != null && (physicalStock(move) || confirmed)) return inputWeightUnit(move,values);
  return unit;
}
function originalHint(move,values,unit) {
  return values.weight != null && !physicalStock(move) && selectableWeight(move) && unit !== inputWeightUnit(move,values)
    ? `<small class="original-weight">${t('原 {weight}',{weight:originalWeight(move,values)})}</small>` : '';
}
function stockCell(label,move,values,id,scope,unit) {
  const original = displayedUnit(move,values,unit,false);
  const text = values.weight == null ? t('重量未填') : originalWeight(move,values);
  const attr = scope === 'plan' ? 'data-plan-field' : 'data-actual';
  return `<div class="dumbbell-cell"><button type="button" data-action="open-dumbbell" data-scope="${scope}" data-id="${esc(id)}" aria-label="${esc(label+' · '+text)}">${esc(text)} ⌄</button>
    <label class="field" hidden><span>${esc(label)}</span><input type="number" name="weight" min="0" step="any" inputmode="decimal" ${attr}="weight" data-unit="${original}" value="${esc(displayDumbbell(values,original))}"></label></div>`;
}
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
function sessionEquipment(move, itemId) {
  const live = exercise(move.id);
  if (live.weightBasis === move.weightBasis) return live;
  const program = state.programs.find(entry => entry.id === activeSession.programId);
  const item = program.days[activeSession.day - 1].items.find(entry => entry.id === itemId);
  return item?.weightBasis === move.weightBasis ? move : null;
}
const sessionItemExercise = itemId => core.sessionItemExercise(activeSession, itemId);
function loadSavedSession(id) {
  activeSession = core.replaceZeroBodyweight(clone(state.sessions.find(session => session.id === id)), state);
  if (!activeSession.ended) {
    for (const entry of [...activeSession.plannedItems,...activeSession.rows]) {
      const move = entry.exercise;
      if (move.weightBasis !== 'dumbbell' || move.recordedDumbbellUnit) continue;
      const settings = sessionEquipment(move,entry.itemId ?? entry.id) ?? move;
      const unit = activeSession.cardMeasures?.[entry.itemId ?? entry.id]?.weightUnit ?? equipmentZone(settings);
      move.recordedDumbbellUnit = unit;
      move.equipmentZone = unit;
    }
  }
}
function openSavedSession(id) {
  loadSavedSession(id);
  weightColumns.clear();
  tab = 'training';
  render();
  scroller.scrollTo({ top: 0 });
}
function displayDumbbell(values, zone) {
  return dumbbellDisplayWeight(values.weight, zone, values.weightLb);
}
function signedLoadLabel(row) {
  const view = interpretedRow(row);
  if (view.exercise.weightBasis === 'bodyweight') return t('徒手');
  return t(view.exercise.weightBasis === 'assisted' ? '輔助 {weight}' : '外加 {weight}', {weight: originalWeight(view.exercise, view.actual)});
}
// 單位和這張卡的欄名相同時不重複寫，留位置給 RPE。
function previousSetText(row, zone, headed = null) {
  const legacyLabel = row.exercise.weightBasis === 'added' && row.exercise.mode !== 'time' ? signedLoadLabel(row) : '';
  row = interpretedRow(row);
  if (isWalk(row.exercise.mode)) return row.actual.value+' '+t(sessionUnits[row.exercise.mode]);
  if (physicalStock(row.exercise)) zone = inputWeightUnit(row.exercise,row.actual);
  if (!physicalStock(row.exercise) && (supportsMachineUnit(row.exercise) || row.exercise.weightBasis === 'weighted')) zone = row.actual.weightUnit ?? 'kg';
  const { weight, value, rpe } = row.actual;
  if (legacyLabel) {
    return `${legacyLabel}×${value}${rpe == null ? '' : `@${rpe}`}`;
  }
  const showWeight = row.exercise.mode !== 'time' && row.exercise.weightBasis !== 'bodyweight';
  const load = weight == null ? blankWeight(row.exercise)
    : zone ? displayDumbbell(row.actual, zone) + (zone === headed ? '' : ` ${zone}`) : weight;
  return `${showWeight ? `${load}×` : ''}${value}${rpe == null ? '' : `@${rpe}`}`;
}
// 課表上的「上次」只供對照。左右成績相同時寫一次，不同才分兩行；今天還沒結束的訓練不算上次。
function planPreviousTexts(item, move) {
  const today = localDate();
  const unit = selectableWeight(move) ? snapshotWeightUnit(move) : null;
  const previous = core.previousPlanSets(state.sessions.filter(session => session.ended || session.date !== today), item, move, today);
  return new Map([...previous].map(([setId, rows]) => {
    const texts = rows.map(row => previousSetText(row, unit, unit));
    const same = texts.length === (move.unilateral ? 2 : 1) && new Set(texts).size === 1;
    return [setId, same ? [texts[0]] : texts.map((text, i) => `${rows[i].side === 'left' ? t('左') : t('右')}\u00a0${text}`)];
  }));
}
const prBadge = () => `<small class="pr-badge" aria-label="${t('個人紀錄')}">PR</small>`;
function sessionPlateZone(move, itemId) {
  const equipment = sessionEquipment(move, itemId) ?? exercise(move.id);
  return equipmentZone({ ...equipment, weightBasis: 'barbell' });
}
function sessionPlateLabel(row) {
  if (!row) return t('槓片');
  return plateButtonLabel(row.actual.weight, row.exercise.specialBarWeight ?? state.profile.barWeight, plateInventory(state.profile, sessionPlateZone(row.exercise, row.itemId)), t);
}
function renderPlateButton(itemId, formalRows) {
  const row = formalRows.find(row => !row.confirmed) ?? formalRows.at(-1);
  const label = sessionPlateLabel(row);
  return `<button type="button" class="plate-toggle" data-action="open-plates" data-id="${esc(itemId)}"
    data-plate-row="${esc(row?.id ?? '')}" aria-haspopup="dialog" title="${t('槓片計算機')}">${esc(label)}</button>`;
}
function renderSession() {
  const records = core.allRecords(state).get(activeSession.id);
  const membership = groupMembership(activeSession.plannedItems);
  const drops = dropsByParent(activeSession.rows);
  const groups = new Map((activeSession.plannedItems || []).map(item => [item.id, []]));
  for (const row of activeSession.rows) {
    if (!groups.has(row.itemId)) groups.set(row.itemId, []);
    groups.get(row.itemId).push(row);
  }
  // 改做的卡排在原本那張的位置；原本的組全部改做時，原本那張不顯示。
  const swaps = new Map(activeSession.rows.filter(isSwapped).map(row => [row.itemId, row.replaces]));
  const order = [...groups.keys()].filter(itemId => !swaps.has(itemId))
    .flatMap(itemId => [itemId, ...[...swaps].filter(([, original]) => original === itemId).map(([swapId]) => swapId)])
    .filter(itemId => !groups.get(itemId).length || groups.get(itemId).some(row => !isReplaced(row)));
  const content = order.map(itemId => {
    const rows = groups.get(itemId).filter(row => !isReplaced(row));
    const group = membership.get(itemId), original = swaps.get(itemId);
    const card = activeSession.plannedItems.find(item => item.id === itemId);
    const move = card?.exercise ?? rows[0].exercise;
    const previous = core.previousExercise(state.sessions, activeSession, move);
    const adjustable = move.mode !== 'time' && move.weightBasis === 'added';
    const showWeight = move.mode !== 'time' && move.weightBasis !== 'bodyweight' && (!adjustable || addedWeightVisible(itemId, move, previous));
    const hasReference = move.mode !== 'time' && rows.some(core.usesBodyweightReference);
    const measures = sessionMeasure(activeSession,itemId,move), rest = effectiveRest(card, move, group);
    const nativeUnit = selectableWeight(move) ? measures.weightUnit : null;
    const weightLabel = hasReference ? t('session.weight.reference') : showWeight ? weightHeading(move, nativeUnit) : '';
    const primary = rows.filter(isMainRow);
    const formal = primary.filter(row => !row.warmup);
    const setIds = [...new Set(formal.map(row => row.setId))];
    const skippable = skippableDrops(itemId);
    const fillable = !activeSession.ended && rows.some(row => blankFromPrevious(row, previous?.byRowId.get(row.id)));
    const headers = `<div class="set-grid set-columns">
      <span class="col-set">${t('組')}</span>${fillable ? `<button type="button" class="col-previous measure-heading" data-action="use-previous-all" data-id="${esc(itemId)}" aria-label="${esc(t('{move} 空白的組全部帶入上次', {move:displayExerciseName(move)}))}">${t('上次')} <span aria-hidden="true">↓</span></button>` : `<span class="col-previous">${t('上次')}</span>`}
      ${weightLabel ? `<span class="col-weight">${measureHeading(move,esc(itemId),'session','weightUnit',nativeUnit,weightLabel)}</span>` : ''}
      <span class="col-value">${measureHeading(move,esc(itemId),'session','walkMode',measures.walkMode)}</span><button class="col-rpe rpe-help" data-action="rpe-help" aria-label="${t('RPE 對照說明')}">RPE <span class="rpe-question" aria-hidden="true">?</span></button><span class="col-confirm">✓</span>
    </div>`;
    return `<section class="card session-heading ${group ? groupClass(group,itemId) : ''} ${weightLabel ? 'with-weight' : 'no-weight'}" data-item-id="${esc(itemId)}" tabindex="-1">
      ${renderGroupHeading(group, itemId, false)}
      <div class="session-title"><div class="session-name-rest"><h2>${group ? group.prefix + ' ' : ''}${esc(displayExerciseName(move))}</h2>
        <span class="rest-pills">${rest.grouped ? '' : `<button type="button" class="rest-setting" data-action="edit-rest" data-id="${esc(itemId)}" aria-haspopup="dialog">${t('休 {time}', { time: restClock(rest.set) })}</button>`}
        ${move.unilateral && rest.side > 0 ? `<button type="button" class="rest-setting" data-action="edit-side-rest" data-id="${esc(itemId)}" aria-haspopup="dialog">${t('換邊 {time}', { time: restClock(rest.side) })}</button>` : ''}</span></div><div class="session-tools">
        ${move.trackRack && !core.supportsSetRack(move,state) ? `<button type="button" data-action="edit-rack" data-id="${esc(itemId)}" aria-haspopup="dialog">${t('架位 {value}', {value: core.rackPosition(activeSession, itemId) ?? '—'})}</button>` : ''}
        ${adjustable ? `<button type="button" data-action="toggle-weight" data-id="${esc(itemId)}" aria-expanded="${Boolean(weightLabel)}">${t('增減重量')}</button>` : ''}
        <button type="button" class="quiet options" data-action="session-options" data-id="${esc(itemId)}" aria-label="${esc(t('{move}動作選項', {move:displayExerciseName(move)}))}">⋯</button></div></div>
      ${original ? `<div class="swap-note"><span>${esc(t('原本：{name}', { name: displayExerciseName(sessionItemExercise(original)) }))}</span>${core.canRevertSwap(activeSession, itemId) ? `<button type="button" data-action="revert-swap" data-id="${esc(itemId)}">${t('改回')}</button>` : ''}</div>` : ''}
      ${cardTargets(state, activeSession, rows).map(({ target, reached }) => `<p class="session-target${reached ? ' target-reached' : ''}">${reached ? '✓ ' : ''}${esc(targetLabel(target))}</p>`).join('')}
      ${renderExerciseNote(move)}${renderMoveNote(itemId)}${formal.length ? headers : ''}
      ${primary.flatMap(parent => [parent, ...(drops.get(parent.id) ?? [])]).map(row => (row.id === skippable?.firstDropId ? skippable.button : '') + (row.warmup && formal.length
        ? (row.confirmed ? `<p class="hint">${t('熱身')} · ${esc(core.formatRow(row, false, t))}</p>` : '')
        : renderSessionRow(row, row.warmup ? t('熱身') : setIds.indexOf(row.setId) + 1, weightLabel, previous?.byRowId.get(row.id), records?.has(row.id), nativeUnit))).join('')}
      <footer class="session-card-footer">
        <button type="button" class="add-session-set" data-action="add-session-set" data-id="${esc(itemId)}">${t('＋ 加一組')}</button>
        ${move.weightBasis === 'barbell' && !unknownBarWeight(move, state) && weightLabel ? renderPlateButton(itemId, formal) : ''}
      </footer></section>`;
  }).join('');
  return `<header class="session-toolbar">
    <button type="button" class="quiet" data-action="leave-session">${t('‹ 返回')}</button>
    <div class="session-progress">${planList(state).length > 1 ? `<small class="session-plan">${esc(sessionPlanName(activeSession))}</small>` : ''}<h1>${dayName(activeSession.day)}</h1>
      <div id="session-totals">${renderSessionTotals()}</div>${sessionDayName(state, activeSession) ? `<small class="session-plan">${esc(sessionDayName(state, activeSession))}</small>` : ''}${activeSession.date === localDate() ? '' : `<time datetime="${esc(activeSession.date)}">${esc(shortDate(activeSession.date))}</time>`}</div>
    <button type="button" class="primary" data-action="end-session">${t('結束')}</button>
  </header><div class="session-card">${content || `<p class="empty">${t('這天還沒有計畫組。')}</p>`}
    <section class="card session-details"><h2>${t('本次訓練')}</h2><h3>${t('臨時加做')}</h3><form id="extra-form" class="row"><label class="field grow"><span>${t('動作名稱')}</span><input name="exerciseName" list="exercise-names" placeholder="${t('輸入或選擇動作')}" required autocomplete="off"></label><button type="submit">${t('加一組')}</button></form>
    <datalist id="exercise-names">${[...new Set(state.exercises.map(move => displayExerciseName(move)))].map(name => `<option value="${esc(name)}"></option>`).join('')}</datalist>
    <div class="soft-divider"></div>
    <div class="form-grid">${numeric(t('本次體重（kg）'), 'bodyweight', activeSession.bodyweight, 'data-session-field="bodyweight"')}
      ${numeric(t('手動時長（分）'), 'manualDuration', activeSession.manualDuration, `data-session-field="manualDuration" placeholder="${t('自動計算')}"`)}
      ${activeSession.plannedItems.some(item => item.progression) ? `<label class="check wide"><input type="checkbox" data-session-field="lightDay" ${activeSession.lightDay ? 'checked' : ''}>${t('本次訓練為輕量日，不計入升降重。')}</label>` : ''}
      <label class="field wide"><span>${t('本次備註')}</span><textarea name="notes" data-session-field="notes" placeholder="${t('記下今天的感受')}">${esc(activeSession.notes)}</textarea></label></div>
    ${activeSession.ended ? setTimeTable(activeSession) : ''}
    <button type="button" class="danger quiet" data-action="delete-session"${activeSession.counted ? '' : ' hidden'}>${t('刪除這次訓練')}</button></section></div>`;
}
function renderSessionTotals() {
  const summary = core.sessionSummary(activeSession);
  const duration = core.sessionDuration(activeSession);
  const minutes = Math.round(duration);
  const clock = duration == null ? '—' : clockText(minutes);
  return `<span aria-label="${esc(t('時長 {clock}', {clock}))}">${clock}</span>・<span>${t('完成 {done}／{total}', {done:summary.planned-summary.incomplete,total:summary.planned})}</span>`;
}
function refreshSessionTotals() {
  const totals = main.querySelector('#session-totals');
  if (activeSession && totals) totals.innerHTML = renderSessionTotals();
}
// 打勾就代表達標，只標出例外：未達標放在組號下，其他原因寫在該列下方。
function unmetBadge(row, result) {
  return isMainRow(row) && result.status === 'unmet' && !row.failed ? `<small class="unmet-badge">${t('未達標')}</small>` : '';
}
// 勾選後才會出現的說明（重量未填、無目標）先留一行，下面的組才不會往下移。
const keepsStatusLine = row => !activeSession.ended && isMainRow(row) &&
  (['assisted', 'weighted'].includes(row.exercise.weightBasis) || (row.target?.value == null && row.target?.weight == null));
function statusLabel(row,result) {
  if (['met', 'unmet'].includes(result.status)) return '';
  if (result.status === 'unknown-weight' && ['assisted', 'weighted'].includes(row.exercise.weightBasis)) return t('重量未填，徒手請填 0');
  return t(isWalk(row.exercise.mode) && result.status === 'no-target' ? '已記錄・此記法沒有目標' : core.STATUS_LABELS[result.status]);
}
// 剛做完主組、後面還有沒做的遞減段時，可以直接開始休息。
const restedParents = new Set();
function skippableDrops(itemId) {
  if (activeSession.ended) return null;
  const latest = activeSession.rows.filter(row => row.confirmedAt && row.confirmed).sort((a, b) => a.confirmedAt.localeCompare(b.confirmedAt)).at(-1);
  if (!latest || latest.itemId !== itemId) return null;
  const parentId = latest.dropOf ?? latest.id;
  const pending = dropsOf(activeSession.rows, parentId).find(row => !core.rowStatus(row).done);
  if (!pending || restedParents.has(parentId)) return null;
  return { firstDropId: pending.id, button: `<button type="button" class="skip-drops" data-action="skip-drops" data-id="${esc(parentId)}">${t('不接遞減，開始休息')}</button>` };
}
const removableExtra = row => row.added && !isSwapped(row) && isMainRow(row) && row.side !== 'right' && !activeSession.ended &&
  activeSession.rows.every(entry => entry.itemId !== row.itemId || entry.setId !== row.setId || !core.everConfirmed(entry));
function renderSessionRow(row, setIndex, weightLabel, previous, isRecord, nativeUnit) {
  const result = core.rowStatus(row);
  const drop = !isMainRow(row);
  const parentLabel = `${setIndex}${row.side ? (row.side === 'left' ? t('左') : t('右')) : ''}`;
  const setLabel = drop ? parentLabel + ' ↘' + row.dropIndex : parentLabel;
  const id = esc(row.id);
  const previousCell = previous
    ? `<button type="button" data-action="use-previous" data-id="${id}" aria-label="${esc(t('第 {set} 組帶入上次 {value}', {set:setLabel,value:previousSetText(previous, nativeUnit)}))}">${esc(previousSetText(previous, nativeUnit, nativeUnit))}</button>`
    : '—';
  const rack = !drop && core.supportsSetRack(row.exercise, state) ? t('槓位 {value}', { value: core.rowRackPosition(activeSession, row) ?? '—' }) : '';
  let weight = '';
  if (weightLabel && core.usesBodyweightReference(row)) {
    const label = t('體重（kg），修改後這次訓練的徒手動作一起更新');
    weight = `<div class="col-weight">${numeric(label, 'rowBodyweight', row.actual.weight, `data-bodyweight-reference="${id}" placeholder="—" aria-label="${esc(label)}"`)}</div>`;
  } else if (weightLabel && physicalStock(row.exercise)) {
    weight = `<div class="col-weight">${stockCell(weightLabel,row.exercise,row.actual,row.id,'session',nativeUnit)}</div>`;
  } else if (weightLabel && row.exercise.weightBasis !== 'bodyweight') {
    const unit = nativeUnit ? displayedUnit(row.exercise,row.actual,nativeUnit,row.confirmed || activeSession.ended) : null;
    const value = unit ? displayDumbbell(row.actual,unit) : row.actual.weight;
    const attr = unit ? `data-unit="${unit}"` : '';
    const signed = row.exercise.weightBasis === 'added' && row.actual.weight != null;
    const caption = signed ? signedLoadLabel(row) : '';
    weight = `<div class="col-weight">${weightField(weightLabel,value,row.exercise,`data-actual="weight" ${attr} aria-label="${esc(weightLabel)}" placeholder="${row.exercise.weightBasis === 'added' ? t('session.weight.bodyweight') : ''}"`)}
      ${caption ? `<small class="original-weight">${caption}</small>` : row.confirmed && unit && unit !== nativeUnit ? `<small>${unit}</small>` : originalHint(row.exercise,row.actual,unit)}</div>`;
  }
  const numberCell = drop ? `<span class="col-set set-number"><span class="set-index">↘${row.dropIndex}</span></span>` :
    `<button type="button" class="col-set set-number" aria-pressed="${row.failed}" aria-label="${esc(t('第 {set} 組失敗', {set:setLabel}))}" aria-describedby="set-marks-${id}" data-action="toggle-failed" data-id="${id}"><span class="set-index">${setLabel}</span><span class="set-marks" id="set-marks-${id}">${isRecord ? prBadge() : ''}${row.failed ? `<small class="failed-badge">${t('✗失敗')}</small>` : ''}${unmetBadge(row, result)}${row.added && !isSwapped(row) ? `<small class="extra-badge">${t('加做')}</small>` : ''}</span></button>`;
  return `<div class="set-grid session-row ${drop ? 'drop-row' : ''} ${result.done ? 'done' : ''} ${keepsStatusLine(row) ? 'keep-status' : ''}" data-row="${id}">
    ${numberCell}
    <div class="col-previous">${previousCell}</div>${weight}
    <div class="col-value">${numeric(measureLabel(row.exercise, state) ?? sessionUnits[row.exercise.mode], 'value', row.actual.value, `data-actual="value" ${countStep(row.exercise.mode, row.actual.value)}`)}${isWalk(row.exercise.mode) && (row.confirmed || activeSession.ended) ? `<small>${t(sessionUnits[rowMode(row)])}</small>` : ''}</div>
    <div class="col-rpe">${drop ? '' : field('RPE', 'rpe', row.actual.rpe, 'type="number" inputmode="decimal" min="6" max="10" step="0.5" data-actual="rpe"')}</div>
    <div class="col-confirm"><button type="button" class="confirm" aria-label="${esc(t('第 {set} 組{action}', {set:setLabel,action:t(!result.done ? '確認' : editedRows.has(row.id) ? '更新' : '取消')}))}" data-action="confirm-row" data-id="${id}">${result.done ? '✓' : ''}</button></div>
    ${rack ? `<button type="button" class="set-rack-button" data-action="edit-set-rack" data-id="${id}" data-set-label="${esc(setLabel)}" aria-haspopup="dialog" aria-label="${esc(t('第 {set} 組，{rack}', { set: setLabel, rack }))}">${esc(rack)}</button>` : ''}
    <small class="row-status">${!drop && result.done ? statusLabel(row,result) : removableExtra(row) ? `<button type="button" class="remove-extra" data-action="remove-session-set" data-id="${id}" aria-label="${esc(t('移除{set}',{set:setLabel}))}">✕</button>` : ''}</small>
  </div>`;
}
let planOverviewOpen = false;
function renderPlanOverview() {
  const { rows, totals, total, durations } = planOverview(planDraft, state);
  const heads = planDraft.map(({ day, name }) => `<th scope="col" aria-label="${esc(dayTitle(day, name))}">${getLanguage() === 'zh-Hant' ? '一二三四五六七'[day - 1] : day}</th>`).join('');
  const cells = sets => sets.map(count => count ? `<td>${count}</td>` : '<td class="none">–</td>').join('');
  return `<details id="plan-overview" class="card disclosure"${planOverviewOpen ? ' open' : ''}><summary><span>${t('各部位週訓練量總覽')}</span><small>${esc(t('每週 {count} 組', { count: total }))}</small></summary>
    <table class="count-table"><thead><tr><th scope="col">${t('肌群')}</th>${heads}<th scope="col">${t('每週')}</th></tr></thead>
    <tbody>${rows.map(row => `<tr><th scope="row">${esc(t(row.muscle))}</th>${cells(row.sets)}<td>${row.total}</td></tr>`).join('')}</tbody>
    <tfoot><tr><th scope="row">${t('合計')}</th>${cells(totals)}<td>${total}</td></tr>
    ${durations.some(minutes => minutes != null) ? `<tr class="durations"><th scope="row">${t('上次時長（分）')}</th>${cells(durations)}<td></td></tr>` : ''}</tfoot></table></details>`;
}
// 備用課表：同時只用一份，各自記住練到第幾天。
const planLabel = (plan = planList(state).find(entry => entry.id === activePlanId(state)) ?? { id: activePlanId(state) }) => t(planName(state, plan));
const planNameOf = planId => planLabel(state.plans?.find(plan => plan.id === planId));
const sessionPlanName = session => planNameOf(sessionPlans(state)(session));
const sessionPlanLabel = session => hasPlans(state) ? `${sessionPlanName(session)} · ` : '';
const dayCount = count => count === 1 ? t('1 天') : t('{count} 天', { count });
const formalSetCount = days => days.flatMap(day => day.items).flatMap(item => item.sets).filter(set => !set.warmup).length;
const sessionDayTitle = session => dayTitle(session.day, sessionDayName(state, session));
function planLine(program, extra) {
  return [dayCount(program.days.length), t('{count} 組', { count: formalSetCount(program.days) }), extra].filter(Boolean).join(' · ');
}
function showPlans() {
  const active = activePlanId(state), plans = planList(state), templates = availableTemplates(state);
  modalContext = { type: 'plans' };
  dialog.innerHTML = `${closeButton()}
    <h2 id="exercise-dialog-title">${t('選擇課表')}</h2><div class="version-list">${plans.map(plan => {
      const text = `<b>${esc(planLabel(plan))}</b><small>${esc(planLine(planProgram(state, plan.id), t('下次{day}', { day: dayTitle(core.nextDay(state, plan.id), dayNameIn(planProgram(state, plan.id), core.nextDay(state, plan.id))) })))}</small>`;
      const current = plan.id === active;
      return `<div class="version-row plan-option"><button type="button" class="plan-pick" ${current ? 'aria-current="true" data-action="close-dialog"' : `data-action="switch-plan" data-id="${esc(plan.id)}"`}><span>${text}</span>${current ? `<span class="plan-check" aria-label="${t('目前')}">✓</span>` : ''}</button>
        <button type="button" class="quiet plan-edit" data-action="edit-plan-name" data-id="${esc(plan.id)}" aria-label="${esc(t('{name}：改名', { name: planLabel(plan) }))}">✎</button>${plans.length > 1 ? `
        <button type="button" class="quiet plan-edit plan-remove" data-action="remove-plan" data-id="${esc(plan.id)}" aria-label="${esc(t('{name}：刪除', { name: planLabel(plan) }))}"><svg aria-hidden="true"><use href="#icon-trash"/></svg></button>` : ''}</div>`;
    }).join('')}</div>
    ${templates.length ? `<h3 class="plan-list-heading">${t('內建課表')}</h3><div class="version-list">${templates.map(templateOption).join('')}</div>` : ''}
    <button type="button" class="wide-button" data-action="new-plan">${t('＋ 建立新課表')}</button>`;
  showDialog(dialog);
}
const PLAN_CHOICE_KEY = 'training-notebook-plan-choice';
let planChoiceDone = false;
function rememberPlanChoice(done = true) {
  planChoiceDone = done;
  try { done ? localStorage.setItem(PLAN_CHOICE_KEY, '1') : localStorage.removeItem(PLAN_CHOICE_KEY); } catch { /* 私密模式只記到關閉頁面。 */ }
}
// 全新資料第一次要看課表或開始訓練時先選一份；登入還在讀雲端時不問，免得蓋過帳號裡的課表。
function askPlanChoice() {
  let asked = planChoiceDone;
  try { asked ||= localStorage.getItem(PLAN_CHOICE_KEY) === '1'; } catch { /* 同上 */ }
  const reading = cloudApi.getSession() ? starting || !syncController?.getSnapshot().lastSyncedAt : starting && googleExchange;
  if (asked || reading || dialog.open || !needsPlanChoice(state)) return false;
  showPlanTemplates();
  return true;
}
function templateOption(key) {
  const { name, hint } = TEMPLATES[key], title = hint ? t('{name}（{hint}）', { name: t(name), hint: t(hint) }) : t(name);
  const line = [dayCount(templateDayCount(key)), t('{count} 組', { count: templateSetCount(key) }), key === 'advanced' && t('重量自填')].filter(Boolean).join(' · ');
  return `<div class="version-row plan-option"><button type="button" class="plan-pick" data-action="pick-template" data-id="${key}"><span><b>${esc(title)}</b><small>${esc(line)}</small></span></button></div>`;
}
function showPlanTemplates() {
  modalContext = { type: 'plan-templates' };
  dialog.innerHTML = `${closeButton()}
    <h2 id="exercise-dialog-title">${t('先選一份課表')}</h2><div class="version-list">${Object.keys(TEMPLATES).map(templateOption).join('')}</div>
    ${cloudApi.getSession() ? '' : `<button type="button" class="wide-button" data-action="cloud-google">${t('用 Google 登入')}</button>`}`;
  showDialog(dialog);
}
function showPlanName(planId = null) {
  const plan = planId && planList(state).find(entry => entry.id === planId);
  modalContext = { type: 'plan-name', planId };
  dialog.innerHTML = `${closeButton()}
    <h2 id="exercise-dialog-title">${t(plan ? '課表名稱' : '新課表')}</h2><form id="plan-name-form"><label class="field"><span>${t('名稱')}</span>
      <input name="name" maxlength="${PLAN_NAME_LENGTH}" required autocomplete="off" value="${esc(plan ? planLabel(plan) : '')}"></label>
      <div class="actions end"><button type="button" data-action="choose-plan">${t('返回')}</button><button type="submit" class="primary">${t(plan ? '儲存' : '建立')}</button></div></form>`;
  if (!plan) dialog.querySelector('input').focus();
}
const rolesPatch = (previous, next) => !previous.profile.progressionRolesInitialized && next.profile.progressionRolesInitialized ? { progressionRolesInitialized: true } : undefined;
// 換課表前，還沒儲存的修改要先問；自動帶入的建議不算。
const planEditsDropped = () => !currentDrafts().plan || confirm(t('要放棄課表所有未儲存的修改嗎？'));
async function changePlans(change, message) {
  if (dialog.inert) return;
  const previous = state, next = change(previous);
  dialog.inert = true;
  try {
    if (next !== previous) {
      const profilePatch = rolesPatch(previous, next);
      if (!await persistPlan(next, { expectedState: previous, profilePatch })) return;
      if (next.currentProgramId !== previous.currentProgramId) {
        dropPlanDraft(); closeUndo(); draftOutdated = false;
        selectedPlanDay = core.nextDay(state);
      }
    }
    dialog.close(); render(); scroller.scrollTo(0, 0); notify(message);
  } finally { dialog.inert = false; }
}
// 沒選過週期時自動帶：這週練過就用這週，還沒練就用上週。
let reportDate = null, replyText = '';
const currentReportDate = () => reportDate ?? defaultReportDate(localDate());
function defaultReportDate(today) {
  const start = core.weekStart(today);
  return state.sessions.some(session => session.counted && session.date >= start && session.date <= today)
    ? today : core.addDays(today, -7);
}
function reportWeekRange(date) {
  const start = core.weekStart(date);
  return `${shortDate(start)}–${shortDate(core.addDays(start, 6))}`;
}
function renderPlanReport() {
  const date = currentReportDate();
  return `<section class="card plan-report"><div class="row between"><h2 class="no-margin">${t('訓練報告')}</h2>${datePill(t('選擇週內任一天'), reportWeekRange(date), date, 'id="report-date"')}</div>
    <div class="plan-report-actions"><button type="button" data-action="copy-week">${t('匯出訓練報告')}</button>
      <button type="button" data-action="import-plan-reply" aria-haspopup="dialog">${t('匯入課表修改')}</button></div>
    ${exportPreview('week', '')}</section>`;
}
function renderPlan() {
  if (exerciseList) return renderExercises();
  ensureDraft();
  const day = planDraft.find(item => item.day === selectedPlanDay) || planDraft[0];
  selectedPlanDay = day.day;
  for (const card of day.items) stageAutomaticSuggestion(day.day, card);
  const membership = groupMembership(day.items);
  const tabs = planDraft.map(item => {
    const selected = item.day === day.day, name = dayName(item.day);
    return `<button type="button" data-action="select-plan-day" data-day="${item.day}" aria-label="${esc(dayTitle(item.day, item.name))}" aria-pressed="${selected}" class="${selected ? 'selected' : ''}">${name}${item.name ? `<small>${esc(item.name)}</small>` : ''}</button>`;
  }).join('');
  const counts = Array.from({ length: 7 }, (_, i) => i + 1).map(n =>
    `<option value="${n}" ${n === planDraft.length ? 'selected' : ''}>${dayCount(n)}</option>`).join('');
  return `<div class="plan-page"><div class="plan-top"><button type="button" class="card plan-choice" data-action="choose-plan" aria-haspopup="dialog"><strong>${t('課表')}</strong><span><span class="plan-choice-name">${esc(planLabel())}</span> ⌄</span></button>
    <label class="week-days-control"><strong>${t('每週')}</strong><select id="day-count" aria-label="${t('每週訓練天數')}">${counts}</select></label></div>
    ${renderPlanReport()}
    <div class="plan-day-row">
    <div class="day-tabs" aria-label="${t('選擇課表天數')}">${tabs}</div></div>
    <div class="plan-edit-actions"><button type="button" class="new-plan-item" data-action="choose-plan-exercise">${t('＋ 新增動作')}</button>
      <details class="plan-tools"><summary><span><svg aria-hidden="true"><use href="#icon-wrench"/></svg>${t('課表工具')}</span></summary><div><button type="button" data-action="edit-day" aria-haspopup="dialog">${t('{day}：改名或複製', { day: dayName(day.day) })}</button>
      ${state.programs.length > 1 ? `<button type="button" data-action="plan-versions" aria-haspopup="dialog">${t('以前的版本')}</button>` : ''}
      <button type="button" data-action="adjust-plan" aria-haspopup="dialog">${t('整份調整')}</button>
      <button type="button" data-action="copy-plan">${t('複製本週課表內容')}</button>
      <button type="button" data-action="progression-defaults" aria-haspopup="dialog">${t('全域升降重規則')}</button>
      <button type="button" data-action="discard-plan">${t('放棄未儲存的修改')}</button></div></details></div>
    ${day.items.map((item, index) => renderPlanItem(item, index, day.items, membership.get(item.id))).join('')}
    ${renderPlanOverview()}
    ${exportPreview('plan', '')}
    <div class="plan-save" hidden><span class="unsaved-note" hidden>${t('有未儲存的修改')}</span>
      <button type="button" class="primary" data-action="save-plan"><span aria-hidden="true">✓ </span>${t('儲存課表')}</button></div></div>`;
}
function renderPlanMenu(item, index, items) {
  const move = exercise(item.exerciseId), id = esc(item.id);
  return `<details class="plan-menu"><summary aria-label="${esc(t('{name} 動作選單', { name: displayExerciseName(move) }))}">⋯</summary><div>
    ${index > 0 ? `<button type="button" data-action="move-item" data-direction="-1" data-id="${id}">${t('上移')}</button>` : ''}
    ${index < items.length - 1 ? `<button type="button" data-action="move-item" data-direction="1" data-id="${id}">${t('下移')}</button>` : ''}
    <button type="button" data-action="plan-exercise-settings" data-id="${esc(item.exerciseId)}">${t('動作設定…')}</button>
    <button type="button" data-action="progression-item" data-id="${id}" aria-haspopup="dialog">${t('調整規則')}</button>
    <button type="button" data-action="progression-preferences" data-id="${id}" aria-haspopup="dialog">${t('套用偏好')}</button>
    ${index < items.length - 1 ? `<button type="button" data-action="link-next" data-id="${id}" ${item.group && item.group === items[index + 1].group ? 'disabled' : ''}>${t('與下一張連成一組')}</button>` : ''}
    ${item.group ? `<button type="button" data-action="unlink-card" data-id="${id}">${t('從組合移出這張')}</button>` : ''}
    ${draftMove(item).unilateral && !item.sideRestSeconds ? `<button type="button" data-action="plan-side-edit" aria-haspopup="dialog">${t('換邊休息')}</button>` : ''}
    <button type="button" data-action="plan-drops" data-id="${id}" aria-haspopup="dialog">${t('設定遞減組')}</button>
    ${fixableUnit(draftMove(item)) ? `<button type="button" data-action="plan-unit-fix" data-id="${id}" aria-haspopup="dialog">${t('更正單位')}</button>` : ''}
    <button type="button" data-action="remove-item" data-id="${id}">${t('移除動作')}</button></div></details>`;
}
function defaultPlanEquipment(move) {
  return move.mode === 'time' && move.weightBasis !== 'bodyweight' ? 'time' : move.weightBasis;
}
function loadEquipmentSummary(spec) {
  return [t('器材單位與級距'), spec.unit, ...(spec.step ? [spec.step + ' ' + spec.unit] : [])].join(' · ');
}
function groupClass(group,id) {
  return 'group-member '+(group.head.id === id ? 'group-start' : 'group-continue')+(group.members.at(-1).id === id ? ' group-end' : '');
}
// 還沒做完的第一輪；全部做完就停在最後一輪。
function groupRound(group) {
  const rounds = [];
  for (const member of group.members) {
    const rows = activeSession.rows.filter(row => row.itemId === member.id && isMainRow(row) && !row.warmup);
    [...new Set(rows.map(row => row.setId))].forEach((setId, index) => (rounds[index] ??= []).push(...rows.filter(row => row.setId === setId)));
  }
  if (!rounds.length) return null;
  const current = rounds.findIndex(rows => rows.some(row => !core.rowStatus(row).done));
  return { round: current < 0 ? rounds.length : current + 1, total: rounds.length };
}
function renderGroupHeading(group, id, editable) {
  if (!group || group.head.id !== id) return '';
  const clocks = [['transitionSeconds', '組內'], ['roundRestSeconds', '輪間']].map(([key, label]) => {
    const value = t(label) + ' ' + restClock(group.head[key]);
    return editable ? `<button type="button" data-action="edit-group-rest" data-key="${key}" data-id="${esc(id)}" aria-haspopup="dialog">${value}</button>` : `<span>${value}</span>`;
  }).join('');
  const round = editable ? null : groupRound(group);
  return `<div class="group-heading"><strong>${t(group.name)} ${group.letter}</strong>${round ? `<span>${esc(t('第 {round}／{total} 輪', round))}</span>` : ''}${clocks}</div>`;
}
function renderPlanItem(item, index, items, group) {
  const original = draftExercise(item.exerciseId), id = esc(item.id);
  const move = core.planExercise(original, item, state);
  const choices = core.planEquipmentChoices(original, item, state);
  const selectedBasis = item.weightBasis ?? defaultPlanEquipment(original);
  if (original.mode === 'time' && original.weightBasis !== 'bodyweight' && Object.hasOwn(choices, original.weightBasis)) {
    delete choices[original.weightBasis];
    choices.time = MODES.time;
  }
  const legacy = !Object.hasOwn(choices, selectedBasis);
  const label = t(choices[selectedBasis] ?? weightBasisLabel(move, state));
  const equipment = Object.keys(choices).length > 1 || legacy ? `<details class="plan-equipment">
    <summary aria-label="${esc(t('{name} 使用器材', { name: displayExerciseName(move) }))} · ${esc(label)}">${esc(label)}</summary><div>
    ${Object.entries(choices).map(([basis, title]) => `<button type="button" data-action="plan-weight-basis" data-basis="${basis}" aria-pressed="${basis === selectedBasis}">${esc(t(title))}</button>`).join('')}</div></details>` : '';
  const needsWeight = move.mode !== 'time' && move.weightBasis !== 'bodyweight';
  const sets = item.sets.filter(set => !set.warmup);
  const hasOldWeight = !needsWeight && sets.some(set => set.weight != null);
  const weightUnit = needsWeight ? snapshotWeightUnit(move) : 'kg';
  const weightLabel = needsWeight ? weightHeading(move, weightUnit) : hasOldWeight ? 'kg' : '';
  const rack = core.supportsSetRack(move,state);
  const previous = planPreviousTexts(item, move), rest = effectiveRest(item, move, group);
  const table = `<div class="plan-grid plan-grid-head"><span>${t('組')}</span><span class="plan-previous">${t('上次')}</span>${rack ? `<span>${t('槓位（孔）')}</span>` : ''}
    <span>${measureHeading(move, id, 'plan', 'walkMode', move.mode)}</span>${!rack ? `<span>${measureHeading(move,id,'plan','weightUnit',weightUnit,weightLabel)}</span>` : ''}</div>
    ${sets.map((set, i) => renderPlanSet(item, move, set, i + 1, needsWeight, weightUnit, previous.get(set.id))).join('')}`;
  const warmups = item.sets.filter(set => set.warmup).map(set =>
    `<div class="old-warmup"><span>${esc(t('原有熱身組（不計入合計）：{set}', { set: core.formatRow({ exercise: move, target: set }, true, t, false) }))}</span><button type="button" data-action="remove-set" data-item-id="${id}" data-id="${esc(set.id)}" aria-label="${esc(t('移除{set}', { set: t('熱身') }))}">✕</button></div>`).join('');
  return `<section class="card plan-item${group ? ' '+groupClass(group,item.id) : ''}${rack ? ' rack-card' : ''}${expandedCards.has(item.id) ? ' expanded' : ''}" data-item="${id}" tabindex="-1">
    ${renderGroupHeading(group, item.id, true)}
    <div class="plan-item-heading">
      <span class="plan-drag-handle" role="img" aria-label="${esc(t('拖曳以調整 {name} 順序', { name: displayExerciseName(move) }))}">${planThumb(move)}</span>
      <div class="plan-heading-content"><div class="plan-name-line">
        <button class="plan-item-title" type="button" data-action="expand-card" data-id="${id}" aria-expanded="${expandedCards.has(item.id)}"><h3>${group ? group.prefix + ' ' : ''}${esc(displayExerciseName(move))}</h3></button>
        <span class="rest-pills">${rest.grouped ? '' : `<button type="button" class="rest-setting" data-action="plan-rest-edit" data-plan-rest aria-haspopup="dialog" aria-label="${esc(t('{name} 組間休息', {name:displayExerciseName(move)}))}">${t('休 {time}', {time:restClock(rest.set)})}</button>`}
          ${move.unilateral && rest.side ? `<button type="button" class="rest-setting" data-action="plan-side-edit" aria-haspopup="dialog">${t('換邊 {time}', {time:restClock(rest.side)})}</button>` : ''}</span></div>
        <button type="button" class="plan-card-summary" data-action="expand-card" data-id="${id}" aria-expanded="${expandedCards.has(item.id)}"><small>${planCardSummary(move,sets)}</small></button></div>
      ${renderPlanMenu(item, index, items)}</div>
    <div data-plan-suggestion>${renderPlanSuggestion(item)}</div>
    <div class="plan-card-body" ${expandedCards.has(item.id) ? '' : 'hidden'}>${equipment}
    ${move.mode !== 'time' && needsCardEquipment(move, state) ? `<button type="button" data-action="convert-card-equipment">${t('改用單卡器材')}</button>` : ''}
    ${item.loadEquipment && !usesKettlebell(move) ? `<details class="load-equipment"><summary>${loadEquipmentSummary(item.loadEquipment)}</summary><div class="form-grid">
      <label class="field"><span>${t('器材級距（{unit}）', {unit: weightUnit})}</span><input type="number" min="0" step="any" inputmode="decimal" data-load-step value="${esc(item.loadEquipment.step)}" placeholder="${t('選填')}"></label></div></details>` : ''}
    ${hasOldWeight ? `<p class="hint old-weight-hint">${t('這個動作目前記為徒手或只記秒數；仍保留原重量目標，可在下方自行清空。')}</p>` : ''}
    ${table}${warmups}<div class="plan-set-actions"><button type="button" data-action="add-set" data-id="${id}">${t('＋ 加一組')}</button>
      </div>
    </div></section>`;
}
// 縮圖直接用同組那一格，以 SVG 片段 viewBox 裁切；不另存縮圖檔，離線快取與詳細頁共用同一張圖。
// 不支援片段的瀏覽器會顯示整格，不會破圖。
function thumbSrc(figure) {
  return `./figures/${figure.slug}-${figure.thumbFrame}.svg#svgView(viewBox(${figure.thumbCrop.join(',')}))`;
}
function planThumb(move) {
  const figure = exerciseFigure(move.name);
  return figure ? `<img src="${thumbSrc(figure)}" loading="lazy" alt="" width="44" height="52">` : `<span>${esc(t(move.muscle))}</span>`;
}
function planCardSummary(move,sets) {
  const values = [...new Set(sets.map(set => set.value).filter(value => value != null))];
  const unit = t(sessionUnits[move.mode]);
  const value = values.length > 1 ? Math.min(...values) + '–' + Math.max(...values) : values[0];
  return esc(t('{count} 組',{count:sets.length}) + (value != null ? ' × ' + (move.unilateral ? t('每側') + ' ' : '') + value + ' ' + unit : move.unilateral ? ' · ' + t('單側') : ''));
}
function renderPlanSet(item, move, set, position, needsWeight, weightUnit, previous) {
  const label = t('{name} 第 {number} 組', { name: displayExerciseName(move), number: position });
  const rack = core.supportsSetRack(move,state);
  const weight = displayDumbbell(set,weightUnit);
  const field = physicalStock(move) ? stockCell(weightHeading(move,weightUnit),move,set,set.id,'plan',weightUnit)
    : weightField(t('{set} 目標重量 {unit}',{set:label,unit:weightUnit}),weight,move,`data-plan-field="weight" data-unit="${weightUnit}" aria-description="${esc(weightHeading(move,weightUnit))}"`);
  const hasWeight = needsWeight || set.weight != null;
  const weightCell = `<div class="plan-weight-cell">${rack && hasWeight ? measureHeading(move,esc(item.id),'plan','weightUnit',weightUnit,weightHeading(move,weightUnit)) : ''}${hasWeight ? field+originalHint(move,set,weightUnit) : ''}</div>`;
  return `<div class="plan-grid set-editor" data-set="${esc(set.id)}"><span>${position}${set.dropCount ? `<small class="drop-count">${t('接 {count} 段',{count:set.dropCount})}</small>` : ''}</span>
    <span class="plan-previous">${previous.map(text => `<span>${esc(text).replace('@', '<wbr>@')}</span>`).join('') || '—'}</span>
    ${rack ? `<label class="field set-hole"><span>${t('槓位（孔）')}</span><input type="number" min="0" max="${Number.MAX_SAFE_INTEGER}" step="1" inputmode="numeric" data-plan-field="rackPosition" aria-label="${esc(t('{set} 槓位（孔）',{set:label}))}" value="${esc(set.rackPosition)}"></label>` : ''}
    ${numeric(t('{set} 目標{unit}',{set:label,unit:t(measureLabel(move,state) ?? UNITS[move.mode])}),'value',set.value,`data-plan-field="value" ${countStep(move.mode, set.value)}`)}
    ${!rack ? weightCell : ''}<button type="button" data-action="remove-set" data-item-id="${esc(item.id)}" data-id="${esc(set.id)}" aria-label="${esc(t('移除{set}',{set:label}))}">✕</button>${rack && hasWeight ? weightCell : ''}</div>`;
}

function exerciseListButton(move) {
  const figure = exerciseFigure(move.name);
  const thumb = figure
    ? `<img class="exercise-thumb" loading="lazy" src="${thumbSrc(figure)}" alt="${esc(t('{name} 第 {frame} 格', { name: displayExerciseName(move), frame: figure.thumbFrame }))}" width="44" height="54">`
    : `<span class="exercise-thumb" aria-hidden="true">${esc(t(move.muscle)[0])}</span>`;
  return `<button type="button" class="exercise-button" data-action="${exerciseList.selecting ? 'pick-exercise' : 'exercise-detail'}" data-id="${esc(move.id)}">
    ${thumb}<span><strong>${esc(displayExerciseName(move))}</strong><small>${move.mode === 'reps' ? '' : `${esc(t(MODES[move.mode]))} · `}${esc(t(BASES[move.weightBasis]))}${move.unilateral ? ` · ${t('單側')}` : ''}</small></span>
    <span aria-hidden="true">›</span></button>`;
}
function exerciseGroups() {
  const query = exerciseSearch.trim().toLowerCase();
  const groups = MUSCLES.map(muscle => {
    const moves = state.exercises.filter(move => move.muscle === muscle && matchesExerciseName(move, query));
    if (!moves.length) return '';
    const buttons = moves.map(exerciseListButton).join('');
    return `<details class="exercise-group" data-muscle="${esc(muscle)}" ${query || openMuscles.has(muscle) ? 'open' : ''}>
      <summary>${esc(t(muscle))} <small>${moves.length === 1 ? t('1 個動作') : t('{count} 個動作', { count: moves.length })}</small></summary>${buttons}</details>`;
  }).join('');
  const name = exerciseSearch.trim();
  const create = exerciseList.selecting && name && !state.exercises.some(move => matchesExerciseName(move, name, true))
    ? `<button type="button" class="exercise-button" data-action="create-plan-exercise">${esc(t('＋ 新增「{name}」', { name }))}</button>` : '';
  return (groups + create) || `<p class="empty">${t(query ? '找不到符合的動作。' : '動作清單目前是空的。')}</p>`;
}
function startExerciseList(selecting = false) {
  exerciseList = { selecting, detailId: null };
  exerciseSearch = '';
  openMuscles.clear();
}
function renderExercises() {
  return `<label class="field exercise-search"><span>${t('搜尋動作')}</span><input id="exercise-search" type="search" value="${esc(exerciseSearch)}" placeholder="${t('輸入動作名稱')}" autocomplete="off"></label><div id="exercise-groups">${exerciseGroups()}</div>`;
}
function renderExerciseDetail(move) {
  const figure = exerciseFigure(move.name);
  const frames = figure?.captions.map((caption, index) => {
    const frame = index + 1;
    return `<figure><img src="./figures/${figure.slug}-${frame}.svg" alt="${esc(t('{name} 第 {frame} 格', { name: displayExerciseName(move), frame }))}">
      <figcaption>${esc(t(caption))}</figcaption></figure>`;
  }).join('');
  const sessions = [{ rows: archivedRecordRows(state).filter(row => row.exercise.id === move.id) }, ...state.sessions.filter(session => session.counted)
    .map(session => ({ rows: session.rows.filter(row => row.exercise.id === move.id) }))];
  const results = core.statistics(sessions).best;
  const kinds = new Set(results.map(({ mode, row }) => JSON.stringify([mode, weightBasisLabel(interpretedRow(row).exercise)])));
  const best = results.map(({ mode, side, row }) => {
    const labels = kinds.size > 1 ? [t(MODES[mode]), t(weightBasisLabel(interpretedRow(row).exercise))] : [];
    if (side) labels.push(side === 'left' ? t('左') : t('右'));
    return `<li>${labels.length ? `<span>${esc(labels.join(' · '))}</span>` : ''}<strong>${esc(core.formatRow(row, false, t))}</strong></li>`;
  }).join('');
  return `<article class="exercise-detail" aria-labelledby="page-title">
    ${frames ? `<div class="exercise-frames">${frames}</div>` : ''}
    <div class="card exercise-records">
      ${move.note ? `<section><h2>${t('動作備註')}</h2><p class="exercise-note">${esc(move.note)}</p></section>` : ''}
      <p class="exercise-recent">${esc(t('最近：{record}', { record: recentText(move.id) }))}</p>
      ${best ? `<section class="exercise-best"><h2>${t('最佳')}</h2><ul>${best}</ul></section>` : ''}
    </div>
    <button type="button" data-action="edit-exercise" data-id="${esc(move.id)}">${t('編輯動作')}</button></article>`;
}
function historyChartCards() {
  const start = reviewStart(reviewWeeks, localDate());
  displayedCharts = featuredHistoryCharts(state, chartCandidates).map(chart => chartSince(chart, start));
  return displayedCharts.map(renderHistoryChart).join('') || `<p class="card empty">${t(chartCandidates.size ? '按「編輯圖表」選擇要看的動作。' : '記下第一組後，這裡就有動作紀錄。')}</p>`;
}
// 圖表比畫面寬時，從最近一次看起。
function showLatestPoints() {
  for (const box of main.querySelectorAll('.chart-scroll')) box.scrollLeft = box.scrollWidth;
}
async function saveHistoryChartIds(historyChartIds) {
  try {
    await persist(state, { profilePatch: { historyChartIds }, expectedState: state });
  } catch (error) {
    if (error.code !== 'STALE_DOCUMENT') throw error;
    const session = activeSession;
    resetViewAfterImport(await store.load()); keepSession(session);
    render();
    notify('資料已更新，請重新編輯紀錄圖表。', true);
    return;
  }
  main.querySelector('.history-charts').innerHTML = historyChartCards(); showLatestPoints();
}
// 過去的訓練可依月份、訓練日與動作篩選；換頁再回來仍保留。
const historyFilter = { month: '', day: '', move: '' };
const historyDayKey = session => JSON.stringify([sessionPlans(state)(session), session.day]);
const trainedMoves = session => new Map(session.rows.filter(row => core.rowStatus(row).done).map(row => [row.exercise.id, row.exercise]));
const matchesHistory = (session, { month, day, move }) => (!month || session.date.startsWith(month)) && (!day || historyDayKey(session) === day) && (!move || trainedMoves(session).has(move));
const historyOrder = () => [...state.sessions].sort((a, b) => b.date.localeCompare(a.date) || state.sessions.indexOf(b) - state.sessions.indexOf(a));
function historyChoices(sessions) {
  const months = new Map(), days = new Map(), moves = new Map();
  for (const session of sessions) {
    const month = session.date.slice(0, 7);
    months.set(month, new Intl.DateTimeFormat(getLanguage(), { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`)));
    days.set(historyDayKey(session), sessionPlanLabel(session) + dayTitle(session.day, dayNameIn(planProgram(state, sessionPlans(state)(session)), session.day)));
    for (const [id, move] of trainedMoves(session)) if (!moves.has(id)) moves.set(id, displayExerciseName(exercise(id) ?? move));
  }
  const byName = (a, b) => a[1].localeCompare(b[1], getLanguage(), { numeric: true });
  return { month: [...months], day: [...days].sort((a, b) => (([planA, dayA], [planB, dayB]) => planA.localeCompare(planB, 'en', { numeric: true }) || dayA - dayB)(JSON.parse(a[0]), JSON.parse(b[0]))), move: [...moves].sort(byName) };
}
function renderHistoryFilter(sessions) {
  const choices = historyChoices(sessions);
  // 選過的項目已經沒有訓練時不再篩選。
  for (const key of Object.keys(historyFilter)) if (!choices[key].some(([value]) => value === historyFilter[key])) historyFilter[key] = '';
  const select = (key, label, all) => `<select data-history-filter="${key}" aria-label="${t(label)}"><option value="">${t(all)}</option>${choices[key].map(([value, text]) => `<option value="${esc(value)}"${value === historyFilter[key] ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select>`;
  return `<div class="history-filter">${select('month', '月份', '所有月份')}${select('day', '訓練日', '所有訓練日')}${select('move', '動作', '所有動作')}</div>`;
}
function renderHistoryResults(sessions) {
  const active = Object.values(historyFilter).some(Boolean), found = active ? sessions.filter(session => matchesHistory(session, historyFilter)) : sessions;
  return `${active ? `<div class="history-found"><span>${t('{count} 次', { count: found.length })}</span><button type="button" class="small" data-action="clear-history-filter">${t('清除篩選')}</button></div>` : ''}${found.map(renderHistoryRow).join('') || `<p class="empty">${t(active ? '沒有符合的訓練' : '還沒有記錄')}</p>`}`;
}
function updateHistoryResults() { main.querySelector('#history-results').innerHTML = renderHistoryResults(historyOrder()); }
function renderHistoryRow(session) {
  const sets = core.sessionSummary(session).actual;
  const names = [...sessionExercises(session)].map(([itemId, move]) => {
    if (core.supportsSetRack(move, state)) {
      const rows = session.rows.filter(row => isMainRow(row) && row.itemId === itemId && !row.warmup);
      if (rows.some(row => Object.hasOwn(row.target, 'rackPosition') || Object.hasOwn(row.actual, 'rackPosition'))) {
        const positions = rows.map(row => core.rowRackPosition(session, row) ?? '—').join(' / ');
        return `${displayExerciseName(move)}（${t('各組槓位 {positions}', { positions })}）`;
      }
    }
    const value = core.rackPosition(session, itemId);
    return value == null ? displayExerciseName(move) : `${displayExerciseName(move)}（${t('架位 {value}', {value})}）`;
  });
  return `<button type="button" class="history-button" data-action="open-session" data-id="${esc(session.id)}"><span><strong>${esc(formatDate(session.date))} · ${esc(sessionPlanLabel(session) + sessionDayTitle(session))}</strong><small>${t('{count} 組',{count:sets})} · ${session.ended ? t('已結束') : t('進行中')}${!session.bodyweight ? '' : ` · ${t('體重 {value} kg',{value:session.bodyweight})}`}</small><small>${esc(names.join('、'))}</small></span><span aria-hidden="true">›</span></button>`;
}
function renderHistory() {
  const sessions = historyOrder();
  chartCandidates = historyChartCandidates(state, displayExerciseName);
  return `<div class="history-chart-tools"><h2>${t('動作圖表')}</h2><button type="button" class="small" data-action="edit-history-charts" aria-haspopup="dialog" aria-controls="history-chart-dialog" aria-label="${t('編輯紀錄圖表')}">${t('編輯圖表')}</button></div>
    ${state.sessions.some(session => session.counted) ? `<div class="unit-choices review-weeks" role="group" aria-label="${t('圖表期間')}">${REVIEW_WEEKS.map(weeks => `<button type="button" data-action="review-weeks" data-weeks="${weeks}" aria-pressed="${weeks === reviewWeeks}">${weeks ? t('{count} 週', { count: weeks }) : t('全部')}</button>`).join('')}</div>
    <button type="button" class="copy-review" data-action="copy-review">${t('匯出長期訓練紀錄')}</button>` : ''}
    <div class="history-charts">${historyChartCards()}</div><details id="history-list" class="card disclosure"${historyListOpen() ? ' open' : ''}><summary>${t('過去的訓練 · {count} 次',{count:sessions.length})}</summary><div class="disclosure-content">${sessions.length ? renderHistoryFilter(sessions) : ''}<div id="history-results">${renderHistoryResults(sessions)}</div></div></details>`;
}

function equipmentZoneField(move) {
  const selected = equipmentZone(move);
  if (!selected) return '';
  const choices = move.weightBasis === 'barbell' ? ['squat', 'bench'] : ['lb', 'kg'];
  const labels = Object.fromEntries(choices.map(zone => [zone, zoneLabels[zone]]));
  return `<label class="field"><span>${t('器材分區')}</span><select name="equipmentZone">${options(labels, selected)}</select></label>`;
}
function stockContext() {
  const {itemId,rowId,scope} = dumbbellDialog.dataset;
  if (scope === 'plan') {
    const item = draftItem(itemId);
    const move = draftMove(item);
    return {move,values:item.sets.find(set => set.id === rowId),unit:snapshotWeightUnit(move),item};
  }
  const row = activeSession.rows.find(row => row.id === rowId);
  const move = sessionItemExercise(itemId);
  const unit = activeSession.ended && row.actual.weight != null ? inputWeightUnit(move,row.actual) : sessionMeasure(activeSession,itemId,move).weightUnit;
  return {move,values:row.actual,unit,row};
}
function renderDumbbellPicker() {
  const {move,values,unit} = stockContext();
  const bell = usesKettlebell(move);
  const choices = bell ? kettlebellWeights(state.profile, unit) : dumbbellWeights(state.profile,unit);
  dumbbellDialog.querySelector('#dumbbell-title').textContent = t(bell ? '壺鈴庫' : '啞鈴庫');
  dumbbellDialog.querySelector('[data-zone-field]').textContent = displayExerciseName(move)+' · '+unit;
  dumbbellDialog.querySelector('[data-weight-choices]').innerHTML = choices.map(weight =>
    `<button type="button" data-action="choose-dumbbell" data-weight="${weight}" aria-pressed="${unit === inputWeightUnit(move,values) && weight === displayDumbbell(values,unit)}">${weight} ${unit}</button>`).join('') || `<p>${t('尚未新增重量')}</p>`;
  dumbbellDialog.querySelector('[data-stock-entry]').hidden = true;
}
async function chooseStockWeight(value) {
  const {move,unit,values,item,row} = stockContext();
  const fields = { ...nativeWeightFields(value,unit,move.weightBasis), stockUnit:unit };
  if (item) {
    delete values.weightUnit; delete values.inputWeightBasis;
    Object.assign(values,fields);
    item.independentWeightUnits = true;
    stopFollowing(values, 'weight');
    fillBlankSets(item, values, 'weight');
  } else {
    const updated = core.updateRow(row,fields,row.confirmed);
    if (row.confirmed && !sameActual(row, updated)) editedRows.add(row.id);
    await applySessionEdit({...activeSession, rows:activeSession.rows.map(entry => entry.id === row.id ? updated : entry)});
  }
  dumbbellDialog.close();render();
}
function renderPlateResult() {
  const input = plateDialog.querySelector('[name=plateTarget]');
  const output = plateDialog.querySelector('#plate-result');
  if (!input.validity.valid || !input.value) {
    output.textContent = input.validity.valid ? t('請填試算總重。') : t('試算總重須為非負數。');
    return;
  }
  const itemId = plateDialog.dataset.itemId;
  const move = sessionItemExercise(itemId);
  const barWeight = move.specialBarWeight ?? state.profile.barWeight;
  const plates = plateInventory(state.profile, sessionPlateZone(move, itemId));
  const { total, exact, perSide } = calculatePlates(Number(input.value), barWeight, plates);
  if (total === null) {
    output.textContent = t('低於空槓 {weight} kg，沒有可配重量。',{weight:barWeight});
    return;
  }
  const portions = perSide.map(({ weight, count }) => count === 1 ? String(weight) : `${weight} × ${count}`);
  const load = portions.join(' ＋ ') || t('不用加片');
  const text = exact ? t('每邊：{load}（槓 {bar} kg）',{load,bar:barWeight}) : t('可配 {total} kg，每邊 {load}（槓 {bar} kg）',{total,load,bar:barWeight});
  const diagram = perSide.map(({ weight, count }) => `<span class="plate-block" data-weight="${weight}">${weight}${count > 1 ? ` × ${count}` : ''}</span>`).join('');
  output.innerHTML = `<p>${esc(text)}</p>${diagram ? `<div class="plate-diagram" aria-hidden="true">${diagram}</div>` : ''}`;
}
const targetLabel = target => t('目標 {target}', { target: targetText(target, t) });
// 橫線放在目標重量的高度；達成後換淺綠色並加 ✓。圖可以左右捲，標籤每隔一段重複，挑離折線最遠的位置；碰到最高值的數字就往上讓。
function targetLine({ active, reached }, height, width, points, top) {
  const text = `${reached ? '✓ ' : ''}${targetLabel(active)}`, labels = [];
  for (let start = 25; start < width - 160 || !labels.length; start += 340) {
    const spots = [0, 60, 120, 180].map(shift => start + shift).filter(x => x <= Math.max(25, width - 165)).map(x => ({ x,
      gap: Math.min(...points.filter(point => point[0] > x - 30 && point[0] < x + 160).map(point => Math.abs(point[1] - height + 12)), 200) }));
    if (spots.length) labels.push(spots.reduce((best, spot) => spot.gap > best.gap ? spot : best).x);
  }
  return `<g class="chart-target${reached ? ' reached' : ''}"><line x1="25" x2="${width - 25}" y1="${height}" y2="${height}" />${labels.map(x => `<text x="${x}" y="${top[0] > x - 25 && top[0] < x + 160 && Math.abs(top[1] - height + 8) < 20 ? Math.min(height - 8, top[1] - 16) : height - 8}">${esc(text)}</text>`).join('')}</g>`;
}
// 達成過的目標：留一條淺色虛線，重量寫在圖的右邊。範圍外的不畫，免得把折線壓扁；太靠近的只寫一個。
const PAST_MARGIN = 28;
function pastTargetLines(values, y, width) {
  let written = -Infinity;
  return values.map(value => {
    const height = y(value), label = height - written >= 12;
    if (label) written = height;
    return `<g class="chart-past-target"><line x1="25" x2="${width - 25}" y1="${height}" y2="${height}" />${label ? `<text x="${width - 21}" y="${height + 4}">✓ ${value < 0 ? '−' : ''}${Math.abs(value)}</text>` : ''}</g>`;
  }).join('');
}
function targetRow(exerciseId, series, { active, reached, best }) {
  const status = active ? `<span class="${reached ? 'target-reached' : ''}">${reached ? '✓ ' : ''}${esc(targetLabel(active))}${reached ? `<small>${esc(t('{date} 達成', { date: shortDate(reached.date) }))}</small>` : ''}</span>` : '';
  return `<div class="target-row"><div>${status}${best ? `<span class="muted">${esc(t('目前最佳 {record}', { record: bestText(best, t) }))}</span>` : ''}</div>
    <button type="button" class="small${reached ? ' primary' : ''}" data-action="edit-target" data-id="${esc(exerciseId)}" data-series="${series}" aria-haspopup="dialog">${t(reached ? '填下一個目標' : active ? '修改目標' : '設定目標')}</button></div>`;
}
// 目標與「比上次」看整條線，不受選的週數影響。
const fullLine = (chart, line) => chart.full.series.find(entry => entry.key === line?.key);
function targetContext(exerciseId, series) {
  const chart = displayedCharts.find(entry => entry.exerciseId === exerciseId);
  const lines = chart && targetLines(chart.full).find(group => group.includes(fullLine(chart, chart.series[series])));
  if (!lines) throw new Error(t('資料已變更，請重新核對。'));
  return { chart, lines, all: chart.full.series, shown: shownLines(chart) };
}
const shownLines = chart => chart.series.map(line => fullLine(chart, line));
// 輔助可以直接以徒手為目標，徒手可以加上額外負重。
const TARGET_CHOICES = { assisted: [['assisted', '輔助重量'], ['bodyweight', '徒手']], bodyweight: [['bodyweight', '徒手'], ['weighted', '額外負重']] };
function targetWeightField(line, basis, active, all) {
  if (repsOnly({ weightBasis: basis })) return '';
  const saved = active?.weightBasis === basis ? active : null, own = basis === line.weightBasis;
  const unit = own ? line.unit : saved?.unit ?? all.find(entry => entry.weightBasis === basis)?.unit ?? 'kg';
  const label = t(basis === 'assisted' ? '輔助重量' : own ? '重量' : '額外負重');
  return `<label class="field"><span>${label}${own ? `（${unit}）` : ''}</span><input name="weight" type="number" inputmode="decimal" min="0.01" step="any" required value="${saved?.weight ?? ''}"></label>
    ${own ? '' : `<label class="field"><span>${t('單位')}</span><select name="unit">${options({ kg: 'kg', lb: 'lb' }, unit)}</select></label>`}`;
}
function selectTargetBasis(basis) {
  const { exerciseId, series } = modalContext, { lines, all, shown } = targetContext(exerciseId, series);
  const { active, reached } = targetStatus(state.profile.liftTargets?.[exerciseId], lines, all, shown);
  modalContext.basis = basis;
  dialog.querySelector('#target-weight').innerHTML = targetWeightField(lines[0], basis, reached ? null : active, all);
  for (const button of dialog.querySelectorAll('[data-action=target-basis]')) button.setAttribute('aria-pressed', button.dataset.basis === basis);
}
function showTarget(exerciseId, series) {
  const { chart, lines, all, shown } = targetContext(exerciseId, series), { active, reached, done } = targetStatus(state.profile.liftTargets?.[exerciseId], lines, all, shown);
  const past = [...done.map(target => ({ target, date: target.doneAt })), ...(reached ? [{ target: active, date: reached.date }] : [])].reverse(), editing = active && !reached;
  const choices = TARGET_CHOICES[lines[0].weightBasis], basis = active?.weightBasis ?? lines[0].weightBasis;
  modalContext = { type: 'target', exerciseId, series, basis, past: past.map(entry => entry.target) };
  dialog.innerHTML = `${closeButton()}
    <p class="hint">${esc(chart.name)}</p><h2 id="exercise-dialog-title">${t(reached ? '下一個目標' : choices ? '設定目標' : '目標重量')}</h2>
    <form id="target-form">${choices ? `<div class="unit-choices" role="group" aria-label="${t('目標')}">${choices.map(([key, label]) => `<button type="button" data-action="target-basis" data-basis="${key}" aria-pressed="${key === basis}">${t(label)}</button>`).join('')}</div>` : ''}
      <div class="form-grid"><div id="target-weight">${targetWeightField(lines[0], basis, editing ? active : null, all)}</div>
      <label class="field"><span>${t('次數')}</span><input name="value" type="number" inputmode="numeric" min="1" max="999" step="1" required value="${active?.value ?? ''}"></label></div>
      ${past.length ? `<ul class="target-history">${past.map(({ target, date }, index) => `<li><span>✓ ${esc(targetText(target, t))}</span><small>${esc(t('{date} 達成', { date: formatDate(date) }))}</small><button type="button" class="quiet" data-action="remove-past-target" data-index="${index}" aria-label="${esc(t('刪除目標 {target}', { target: targetText(target, t) }))}">×</button></li>`).join('')}</ul>` : ''}
      <div class="actions end">${editing ? `<button type="button" class="danger" data-action="remove-target">${t('刪除')}</button>` : ''}<button type="submit" class="primary">${t('儲存')}</button></div></form>`;
  showDialog(dialog);
}
async function saveTargets(change) {
  if (dialog.inert) return;
  const { exerciseId, series } = modalContext, context = targetContext(exerciseId, series);
  dialog.inert = true;
  try {
    await persist(state, { profilePatch: { liftTargets: change(state.profile.liftTargets ?? {}, exerciseId, context) }, expectedState: state });
    const top = scroller.scrollTop;
    dialog.close(); render(); scroller.scrollTo(0, top);
    main.querySelector(`[data-action=edit-target][data-id="${CSS.escape(exerciseId)}"][data-series="${series}"]`)?.focus({ preventScroll: true });
  } finally { dialog.inert = false; }
}
// 當天最重那組的 RPE；徒手是次數最多的那組。體重圖沒有組。
const pointRpe = point => point.row?.actual.rpe;
const fittedChartWidth = () => matchMedia('(max-width: 680px)').matches ? Math.max(240, innerWidth - 64) : 398;
// 第一次與最後一次的數字也標出來；和最高、最低同值或靠太近就不重複標。
function edgeLabels(points, extrema, x) {
  const marked = extrema.map(value => points.find(point => point.value === value));
  const labels = [];
  for (const point of new Set([points[0], points.at(-1)])) {
    if (point && !extrema.includes(point.value) && [...marked, ...labels].every(other => Math.abs(x(other) - x(point)) >= 40)) labels.push(point);
  }
  return labels;
}
// 一張圖的日期與寬度。選了週數就整段塞進畫面，日期與 RPE 隔幾個才標；「全部」維持固定間距，可以左右滑。
function chartFrame(points) {
  const sessions = new Map(points.map(point => [point.sessionId, point.date]));
  const dates = [...sessions].sort((a, b) => a[1].localeCompare(b[1]) || state.sessions.findIndex(session => session.id === a[0]) - state.sessions.findIndex(session => session.id === b[0]));
  const fit = reviewWeeks > 0, width = fit ? fittedChartWidth() : Math.max(300, dates.length * 72);
  const step = (width - 80) / Math.max(1, dates.length - 1), every = fit ? Math.max(1, Math.ceil(50 / step)) : 1;
  const labelled = new Set(dates.filter((_, i) => (dates.length - 1 - i) % every === 0).map(([id]) => id));
  const order = new Map(dates.map(([id], index) => [id, index]));
  return { dates, fit, width, step, labelled, x: id => dates.length === 1 ? width / 2 : 40 + order.get(id) / (dates.length - 1) * (width - 80) };
}
function chartMark(point, value, metric, cx, cy, step, top, height) {
  const marker = value == null ? `<text x="${cx}" y="${cy}" text-anchor="middle">${step < 80 ? '–' : t('資料不完整')}</text>`
    : point.isPR && metric !== 'estimate'
      ? `<path class="pr-star" transform="translate(${cx} ${cy})" d="M0 -9 2.6 -3 9 -2.8 4 1.6 5.6 8 0 4.5 -5.6 8 -4 1.6 -9 -2.8 -2.6 -3Z"/>`
      : `<circle class="chart-dot" cx="${cx}" cy="${cy}" r="5"/>`;
  return (step < 36 ? `<rect class="chart-hit" x="${cx - step / 2}" y="${top}" width="${step}" height="${height}"/>` : `<circle class="chart-hit" cx="${cx}" cy="${cy}" r="18"/>`) + marker;
}
const chartFooter = (points, dates, labelled, x, axis) => points.filter(point => pointRpe(point) && labelled.has(point.sessionId)).map(point => `<text class="chart-rpe" x="${x(point.sessionId)}" y="${axis + 37}" text-anchor="middle">RPE ${pointRpe(point)}</text>`).join('')
  + dates.filter(([id]) => labelled.has(id)).map(([id, date]) => `<text class="chart-date" x="${x(id)}" y="${axis + 20}" text-anchor="middle">${esc(getLanguage() === 'zh-Hant' ? date.slice(5) : formatDate(date, {short:true}))}</text>`).join('');
// 輔助、徒手、額外負重疊成一張：每段一條色帶、各用自己的刻度，折線由下往上接起來。
const ZONE = { height: 106, top: 46, plot: 38 };
function stagedPanel(chart, chartIndex, lanes, metric) {
  const { dates, fit, width, step, labelled, x } = chartFrame(lanes.flatMap(lane => lane.points.map(entry => entry.point)));
  const laneHeight = lanes[0].zones.length * ZONE.height + (lanes.some(lane => lane.points.some(({ point }) => pointRpe(point))) ? 48 : 30);
  const all = chart.full.series, shown = shownLines(chart), targets = state.profile.liftTargets?.[chart.exerciseId];
  const goals = targetLines(chart).filter(([line]) => lanes[0].zones.some(zone => chart.series[zone.index].weightBasis === line.weightBasis)).map(([line]) => {
    const lines = targetLines(chart.full).find(group => group.includes(fullLine(chart, line)));
    return { line, index: chart.series.indexOf(line), ...targetStatus(targets, lines, all, shown) };
  });
  const top = chart.series[lanes[0].zones.at(-1).index];
  const sameUnit = (line, other) => line.weightBasis === other.weightBasis && line.unit === other.unit;
  let margin = 0;
  const drawn = lanes.map(({ side, points, zones }, lane) => {
    const start = lane * laneHeight, axis = start + zones.length * ZONE.height, px = entry => x(entry.point.sessionId);
    const sideLabel = side ? t(side === 'left' ? '左側' : '右側') + ' · ' : '';
    const heights = new Map();
    const bands = zones.map((zone, level) => {
      const line = chart.series[zone.index], bandTop = axis - (level + 1) * ZONE.height, plotted = zone.points.filter(entry => entry.value != null);
      const goal = metric === 'highest' && !repsOnly(line) ? goals.find(entry => sameUnit(entry.line, line)) : null;
      // 徒手是當天總次數，目標看單組，不畫線；輔助畫成負值。
      const heightOf = target => target && sameUnit(target, line) ? line.weightBasis === 'assisted' ? -target.weight : target.weight : null;
      const targetValue = heightOf(goal?.active), limits = [...plotted.map(entry => entry.value), ...(targetValue == null ? [] : [targetValue])];
      const min = Math.min(...limits), max = Math.max(...limits);
      const y = value => bandTop + ZONE.top + (max === min ? ZONE.plot / 2 : (max - value) / (max - min) * ZONE.plot);
      for (const entry of zone.points) heights.set(entry, entry.value == null ? bandTop + ZONE.top + ZONE.plot / 2 : y(entry.value));
      const past = [...new Set((goal?.done ?? []).map(heightOf))].filter(value => value != null && value !== targetValue && value >= min && value <= max).sort((a, b) => b - a);
      if (past.length) margin = PAST_MARGIN;
      const extrema = plotted.length ? [...new Set([zone.max, zone.min])] : [], peak = plotted.find(entry => entry.value === zone.max);
      const edges = fit ? edgeLabels(plotted, extrema, px) : [];
      const empty = metric === 'estimate' && zone.points.length && !plotted.length;
      return { back: `<rect class="chart-zone zone-${line.weightBasis}" x="0" y="${bandTop}" width="${width}" height="${ZONE.height}"/>`,
        front: `<g class="chart-stage" data-stage="${line.weightBasis}"><text class="chart-stage-name" x="10" y="${bandTop + 16}">${esc(`${sideLabel}${t(weightBasisLabel(line.points[0].row.exercise))} · ${t(zone.unit)}`)}</text>
        ${empty ? `<text class="chart-stage-name" x="${width - 10}" y="${bandTop + 16}" text-anchor="end">${esc(t('超過 {count} 下的組不推估', { count: ESTIMATE_MAX_REPS }))}</text>` : ''}
        ${pastTargetLines(past, y, width)}${targetValue == null ? '' : targetLine(goal, y(targetValue), width, plotted.map(entry => [px(entry), y(entry.value)]), peak ? [px(peak), y(zone.max) - 14] : [-999, -999])}
        ${[...extrema.map(value => [plotted.find(entry => entry.value === value), value === zone.max ? -14 : 21]), ...edges.map(entry => [entry, -14])]
          .map(([entry, shift]) => `<text class="chart-extreme" data-value="${entry.value}" x="${px(entry)}" y="${y(entry.value) + shift}" text-anchor="middle">${entry.value}</text>`).join('')}</g>` };
    });
    const segments = [[]];
    for (const entry of points) {
      if (entry.value == null) { if (metric !== 'estimate') segments.push([]); continue; }
      segments.at(-1).push(px(entry) + ',' + heights.get(entry));
    }
    return `<g class="chart-series ${side === 'right' ? 'chart-right' : ''}">${bands.map(band => band.back).join('')}
      <line class="chart-axis" x1="0" x2="${width}" y1="${axis}" y2="${axis}" />
      ${segments.filter(entries => entries.length).map(entries => `<polyline class="chart-line" points="${entries.join(' ')}" />`).join('')}
      ${bands.map(band => band.front).join('')}
      ${points.map(entry => {
        const { point, value, index, pointIndex, others } = entry, line = chart.series[index];
        if (value == null && metric === 'estimate') return '';
        const label = `${sideLabel}${t(weightBasisLabel(point.row.exercise))}`;
        const result = metric === 'estimate' && line.volume ? `${t('推估 PR')} ${point.value} ${t(line.unit)}` : core.formatRow(point.row, false, t);
        return `<g class="chart-point" data-action="chart-point" data-chart="${chartIndex}" data-series="${index}" data-point="${pointIndex}"${others.length ? ` data-others="${others.map(other => `${other.index}:${other.pointIndex}`).join(' ')}"` : ''} role="button" tabindex="0" aria-haspopup="dialog" aria-label="${esc(`${formatDate(point.date)} ${chart.name} ${label} ${result}${point.isPR ? ' PR' : ''}`)}">${chartMark(point, value, metric, px(entry), heights.get(entry), step, start, axis - start)}</g>`;
      }).join('')}
      ${chartFooter(points.map(entry => entry.point), dates, labelled, x, axis)}</g>`;
  }).join('');
  // 目標列：最高一段一定有，其他段有設過目標才列。
  const rows = goals.filter(goal => sameUnit(goal.line, top) || goal.active || goal.done.length)
    .sort((a, b) => STAGES.indexOf(b.line.weightBasis) - STAGES.indexOf(a.line.weightBasis));
  return `<section class="chart-panel chart-staged"><div class="chart-scroll${fit ? ' fitted' : ''}" tabindex="0" role="region" aria-label="${esc(t('{name}訓練日期圖表',{name:chart.name}))}"><svg viewBox="0 0 ${width + margin} ${lanes.length * laneHeight}" width="${width + margin}" aria-label="${esc(t('{name}紀錄折線圖',{name:chart.name}))}">${drawn}</svg></div>${rows.map(goal => targetRow(chart.exerciseId, goal.index, goal)).join('')}</section>`;
}
function renderHistoryChart(chart, chartIndex) {
  // 相同方式與口徑共用比例；左右分列，避免重合點遮住另一側。
  const metric = chartMetrics.get(chart.exerciseId) ?? 'highest';
  const lanes = stagedLanes(chart, metric), staged = new Set(lanes ? chart.series.filter(line => targetable(line) && STAGES.includes(line.weightBasis)) : []);
  const panels = new Map();
  chart.series.forEach((line, index) => {
    if (staged.has(line)) return;
    const series = metricSeries(line,metric);
    const key = JSON.stringify([series.mode, series.weightBasis, series.equipmentId, series.loadKind, series.unit]);
    if (!panels.has(key)) panels.set(key, []);
    panels.get(key).push({ series, index });
  });
  const content = (lanes ? stagedPanel(chart, chartIndex, lanes, metric) : '') + [...panels.values()].map(entries => {
    const { series: sample, index } = entries[0];
    const { dates, fit, width, step, labelled, x } = chartFrame(entries.flatMap(({ series }) => series.points));
    const hasRpe = entries.some(({ series }) => series.points.some(pointRpe)), laneHeight = hasRpe ? 208 : 190, height = entries.length * laneHeight + 30;
    const lines = targetable(sample) ? entries.map(({ index }) => fullLine(chart, chart.series[index])) : null;
    const goal = lines && targetStatus(state.profile.liftTargets?.[chart.exerciseId], lines, chart.full.series, shownLines(chart));
    // 輔助圖是負值，徒手就是 0；單位不同的目標不畫線，只列在下面。
    const heightOf = target => metric !== 'highest' || repsOnly(sample) || !target ? null : sample.weightBasis === 'assisted'
      ? repsOnly(target) ? 0 : target.weightBasis === 'assisted' ? -target.weight : null
      : target.weightBasis === sample.weightBasis && target.unit === sample.unit ? target.weight : null;
    const targetValue = heightOf(goal?.active);
    const target = targetValue == null ? null : goal.active;
    const min = Math.min(...entries.map(({ series }) => series.min), ...(target ? [targetValue] : []));
    const max = Math.max(...entries.map(({ series }) => series.max), ...(target ? [targetValue] : []));
    const past = [...new Set((goal?.done ?? []).map(heightOf))].filter(value => value != null && value !== targetValue && value >= min && value <= max).sort((a, b) => b - a);
    const margin = past.length ? PAST_MARGIN : 0;
    const drawn = entries.map(({ series, index }, lane) => {
      const top = lane * laneHeight;
      const y = value => top + (max === min ? 91 : 45 + (max - value) / (max - min) * 82);
      const plotted = series.points.filter(point => point.value != null);
      const segments = [[]];
      for (const point of series.points) {
        if (point.value == null) { if (metric !== 'estimate') segments.push([]); continue; }
        segments.at(-1).push(x(point.sessionId) + ',' + y(point.value));
      }
      const extrema = plotted.length ? [...new Set([series.max, series.min])] : [];
      const label = `${isWalk(series.mode) ? t(series.mode === 'steps' ? '步數' : '公尺')+' · ' : ''}${series.side === 'left' ? t('左側') + ' · ' : series.side === 'right' ? t('右側') + ' · ' : ''}${t(series.unit)}`;
      return `<g class="chart-series ${series.side === 'right' ? 'chart-right' : ''}" data-unit="${esc(t(series.unit))}">
        ${series.volume && metric === 'volume' ? '' : `<text class="chart-unit" x="10" y="${top + 17}">${esc(label)}</text>`}
        <line class="chart-axis" x1="25" x2="${width - 25}" y1="${top + 160}" y2="${top + 160}" />
        ${pastTargetLines(past, y, width)}
        ${target ? targetLine(goal, y(targetValue), width, plotted.map(point => [x(point.sessionId), y(point.value)]),
          [x(series.points.find(point => point.value === series.max).sessionId), y(series.max) - 17]) : ''}
        ${segments.filter(points => points.length).map(points => `<polyline class="chart-line" points="${points.join(' ')}" />`).join('')}
        ${extrema.map(value => {
          const point = series.points.find(point => point.value === value);
          return `<text class="chart-extreme" data-value="${value}" x="${x(point.sessionId)}" y="${y(value) + (value === series.max ? -17 : 24)}" text-anchor="middle">${value}</text>`;
        }).join('')}
        ${fit ? edgeLabels(plotted, extrema, point => x(point.sessionId)).map(point => `<text class="chart-extreme" data-value="${point.value}" x="${x(point.sessionId)}" y="${y(point.value) - 17}" text-anchor="middle">${point.value}</text>`).join('') : ''}
        ${series.points.map((point, pointIndex) => {
          if (point.value == null && metric === 'estimate') return '';
          const cx = x(point.sessionId), cy = point.value == null ? top+125 : y(point.value);
          const detail = `${formatDate(point.date)} ${chart.name} ${label} ${metric === 'estimate' ? `${t('推估 PR')} ${point.value} ${t(series.unit)}` : core.formatRow(point.row, false, t)}${point.isPR ? ' PR' : ''}`;
          return `<g class="chart-point" data-action="chart-point" data-chart="${chartIndex}" data-series="${index}" data-point="${pointIndex}" role="button" tabindex="0" aria-haspopup="dialog" aria-label="${esc(detail)}">${chartMark(point, point.value, metric, cx, cy, step, top + 22, 138)}</g>`;
        }).join('')}
        ${chartFooter(series.points, dates, labelled, x, top + 160)}
      </g>`;
    }).join('');
    const caption = sample.volume ? (panels.size > 1 ? `<p class="hint">${esc(t(weightBasisLabel(sample.points[0].row.exercise)))} · ${esc(t(chart.series[entries[0].index].unit))}</p>` : '') : `<p class="hint">${esc(t(MODES[sample.mode]))} · ${esc(t(weightBasisLabel(sample.points[0].row.exercise)))}${sample.weightBasis === 'dumbbell' ? ' · '+t('單顆口徑') : sample.weightBasis === 'weighted' ? ' · '+t('只計外加重量') : ''}</p>`;
    if (metric === 'estimate' && entries.every(({ series }) => series.points.every(point => point.value == null))) {
      return `<section class="chart-panel">${caption}<p class="muted">${esc(t('超過 {count} 下的組不推估', { count: ESTIMATE_MAX_REPS }))}</p></section>`;
    }
    return `<section class="chart-panel">${caption}<div class="chart-scroll${fit ? ' fitted' : ''}" tabindex="0" role="region" aria-label="${esc(t('{name}訓練日期圖表',{name:chart.name}))}"><svg viewBox="0 ${target ? -18 : 0} ${width + margin} ${height + (target ? 18 : 0)}" width="${width + margin}" aria-label="${esc(t('{name}紀錄折線圖',{name:chart.name}))}">${drawn}</svg></div>${lines ? targetRow(chart.exerciseId, index, goal) : ''}</section>`;
  }).join('');
  const toggle = chart.series.some(line=>line.volume) ? `<div class="unit-choices chart-metric">${[['highest','訓練重量'],['estimate','推估 PR'],['volume','總訓練量']].map(([key,label])=>`<button data-action="chart-metric" data-id="${esc(chart.exerciseId)}" data-metric="${key}" aria-pressed="${key===metric}">${t(label)}</button>`).join('')}</div>` : '';
  return `<article class="card history-chart"><h2>${esc(chart.name)}</h2>${chart.series.length ? toggle + content : `<p class="muted">${t('這段期間沒有訓練')}</p>`}</article>`;
}

function pointRows(point) {
  const session = state.sessions.find(entry => entry.id === point.sessionId);
  return `<ul class="point-rows">${point.rows.map(row => `<li>${esc(core.recordSetPosition(session, row, t))} ${row.dropOf ? t('遞減組')+' '+row.dropIndex+' · ' : ''}${esc(core.formatRow(row,false,t,false))}${row.actual.rpe == null ? '' : ` <small>RPE ${row.actual.rpe}</small>`}</li>`).join('')}</ul>`;
}
function showChartPoint(element) {
  const chart = displayedCharts[Number(element.dataset.chart)];
  const series = chart.series[Number(element.dataset.series)];
  const point = series.points[Number(element.dataset.point)];
  // 同一天還做了其他段（例如先外加重量再徒手），一起列出，也一起刪除。
  const others = (element.dataset.others ?? '').split(' ').filter(Boolean).map(key => { const [line, at] = key.split(':').map(Number); return chart.series[line].points[at]; });
  const popup = document.querySelector('#chart-point-dialog');
  const kinds = new Set(chart.series.map(line => JSON.stringify([line.mode, line.weightBasis, line.equipmentId])));
  const detail = kinds.size > 1 ? `<p>${esc(t(MODES[series.mode]))} · ${esc(t(weightBasisLabel(point.row.exercise)))}</p>` : '';
  let metrics = '';
  if (series.volume) {
    const points = fullLine(chart, series).points, last = points[points.findIndex(entry => entry.sessionId === point.sessionId) - 1];
    const change = (key,unit) => {
      const value = point[key], before = last?.[key];
      const delta = value != null && before != null ? Number((value-before).toFixed(2)) : null;
      const pct = delta != null && before !== 0 ? ' ('+Number((100*delta/before).toFixed(2))+'%)' : '';
      return delta ? (delta>0?'+':'')+delta+' '+unit+pct : '';
    };
    const volumeUnit = series.unit+'·'+t('次'), heavier = change('highest',series.unit), more = change('volume',volumeUnit);
    // 重量已在上方大字，只補和上次的差別。
    metrics = (point.highest == null ? `<p><b>${t('訓練重量')}</b> ${t('資料不完整')}</p>` : heavier ? `<p>${esc(t('重量比上次 {change}',{change:heavier}))}</p>` : '')
      +(point.estimate == null ? '' : `<p><b>${t('推估 PR')}</b> ${point.estimate} ${series.unit} <small class="muted">${esc(t('依 {record}', { record: core.formatRow(point.estimateRow, false, t) }))}${point.estimateRow.actual.rpe == null ? ` · ${t('沒填 RPE，當作做到力竭')}` : ''}</small></p>`)
      +`<p><b>${t('總訓練量')}</b> ${point.volume == null ? t('資料不完整') : point.volume+' '+volumeUnit}${more ? ' · '+more : ''}</p>`
      +`<p>${t('{count} 組',{count:point.sets ?? point.rows.length})} · ${point.reps} ${t('次')}</p>${point.archived ? `<p class="muted">${t('一年前的紀錄只保留每週摘要')}</p>` : ''}${pointRows(point)}`;
  }
  if (!series.volume && point.rows?.length > 1) metrics = pointRows(point);
  for (const other of others) metrics += `<p class="hint">${esc(t(weightBasisLabel(other.row.exercise)))}</p>${pointRows({ ...other, rows: other.rows?.length ? other.rows : [other.row] })}`;
  popup.innerHTML = `<h2 id="chart-point-title">${esc(displayExerciseName(point.row.exercise))}</h2><p class="muted">${esc(formatDate(point.date))}${series.side ? ` · ${series.side === 'left' ? t('左側') : t('右側')}` : ''}${point.isPR ? ' '+prBadge() : ''}</p>${detail}<p class="chart-result">${esc(core.formatRow(point.row, false, t))}</p>${metrics}<div class="actions between">${point.archived ? '<span></span>' : `<button type="button" class="danger" data-action="ask-delete-point">${t('刪除這筆紀錄')}</button>`}<button type="button" data-action="close-chart">${t('關閉')}</button></div>`;
  chartPoint = point.archived ? null : { sessionId: point.sessionId, rowIds: [point, ...others].flatMap(entry => entry.rows?.length ? entry.rows : [entry.row]).map(row => row.id), date: point.date, name: displayExerciseName(point.row.exercise) };
  showDialog(popup);
}
let chartPoint = null;
function askDeletePoint() {
  const { sessionId, rowIds, date, name } = chartPoint, popup = document.querySelector('#chart-point-dialog');
  const whole = !core.deleteRecordedRows(state, sessionId, rowIds).sessions.some(session => session.id === sessionId);
  popup.innerHTML = `<h2 id="chart-point-title">${t('刪除這筆紀錄？')}</h2><p>${esc(t('{date} · {name}，共 {count} 組', { date: formatDate(date), name, count: rowIds.length }))}</p>
    <p>${t(whole ? '這次訓練沒有其他完成的組，會整場刪除。' : '同一天的其他紀錄會保留。')}</p>
    <div class="actions between"><button type="button" class="danger" data-action="delete-point">${t('刪除')}</button><button type="button" data-action="close-chart">${t('取消')}</button></div>`;
  popup.querySelector('[data-action=close-chart]').focus();
}
async function deletePoint() {
  const popup = document.querySelector('#chart-point-dialog');
  if (!chartPoint || popup.inert) return;
  const { sessionId, rowIds, date, name } = chartPoint;
  popup.inert = true;
  try {
    await saveQueue.catch(() => {});
    const previous = state, next = core.deleteRecordedRows(previous, sessionId, rowIds);
    if (next === previous) throw new Error(t('資料已變更，請重新核對。'));
    const refresh = () => {
      if (activeSession || tab !== 'history') return;
      const top = scroller.scrollTop, left = [...main.querySelectorAll('.chart-scroll')].map(box => box.scrollLeft);
      render(); scroller.scrollTo(0, top);
      main.querySelectorAll('.chart-scroll').forEach((box, i) => { if (left[i] != null) box.scrollLeft = left[i]; });
    };
    await savedOrReverted(persist(next), previous);
    stopRestIfSessionRemoved();
    popup.close(); chartPoint = null; refresh();
    offerUndo('已刪除 {date} 的{name}', async () => {
      const current = state, restored = core.restoreRecordedRows(current, sessionId, previous, next);
      if (restored === current) return false;
      await savedOrReverted(persist(restored), current);
      refresh();
    }, { date: shortDate(date), name });
  } finally { popup.inert = false; }
}
let reviewWeeks = 8;
function currentReview() {
  return longReview(state, { weeks: reviewWeeks, today: localDate(), featured: featuredHistoryCharts(state, chartCandidates).map(chart => chart.exerciseId) });
}
function renderShortcutActions(profile) {
  if (restPush.status().enabled) profile = { ...profile, shortcutEnabled: false };
  const shareLabel = t(profile.shortcutEnabled ? '✓ 已設定捷徑' : '加入「健身休息」捷徑');
  const share = SHORTCUT_SHARE_URL
    ? `<a class="shortcut-share${profile.shortcutEnabled ? ' configured' : ''}" href="${esc(SHORTCUT_SHARE_URL)}" target="_blank" rel="noopener">${shareLabel}</a>`
    : '';
  const test = profile.shortcutEnabled
    ? `<a class="shortcut-test" href="${esc(shortcutURL(profile.shortcutName, 5))}">${t('測試')}</a>`
    : '';
  return share + test;
}
function refreshPushSettings() {
  refreshRestPushState();
  const { enabled, reason } = restPush.status();
  const summary = main.querySelector('[data-action="open-setting"][data-section="shortcut"] .setting-detail');
  if (summary) summary.textContent = t(savedProfile.shortcutEnabled && !enabled ? '已設定' : '推播、鈴聲與捷徑');
  const hint = main.querySelector('#rest-push-hint');
  if (!hint) return;
  const message = reason || (window.Notification?.permission === 'default' ? '首次計時請允許通知。' : '');
  hint.hidden = !message;
  hint.textContent = message ? t(message) : '';
  const shortcut = hint.closest('form').elements.shortcutEnabled;
  if (shortcut.disabled !== enabled) {
    shortcut.checked = !enabled && savedProfile.shortcutEnabled;
    shortcut.disabled = enabled;
    main.querySelector('#shortcut-settings').open = !enabled;
    main.querySelector('#shortcut-actions').innerHTML = renderShortcutActions(savedProfile);
  }
}
async function prepareRestPush(owner, fromGesture = false) {
  if (!owner || owner !== cloudApi.getSession()?.user.id || restPush.status().enabled) return;
  if (await restPush.ensure(fromGesture)) {
    // Permission can arrive after a save, extension, skip, logout or a different set.
    const endsAt = restTimer.endsAt;
    if (restTimer.pushOwner === owner && owner === cloudApi.getSession()?.user.id && endsAt > Date.now() &&
        state?.sessions.some(session => session.id === restTimer.sessionId && !session.ended)) {
      await restPush.schedule(endsAt, null);
    }
  }
}
async function refreshRestPush() {
  await restPush.refresh();
  if (restTimer.endsAt > Date.now()) await prepareRestPush(restTimer.pushOwner);
}
function profileHasEdits() {
  const form = main.querySelector('#profile-form');
  if (!form) return false;
  const saved = { restSound: DEFAULT_REST_SOUND, ...savedProfile };
  return Boolean(form.querySelector(':invalid')) || Object.entries(readProfilePatch(form, saved))
    .some(([key, value]) => JSON.stringify(value) !== JSON.stringify(key === 'equipmentZones' ? profileZones(savedProfile) : saved[key]));
}
function mayLeaveSettings() {
  return !profileHasEdits() || confirm(t('請先儲存這一頁。要放棄修改並離開嗎？'));
}
let updateChecking = false;
export function setUpdateChecking(value) {
  updateChecking = value;
  const button = main.querySelector('[data-action=check-update]');
  if (button) {
    button.disabled = value;
    button.querySelector('.setting-detail').textContent = t(value ? '檢查中…' : '檢查更新');
  }
}
function renderProfile() {
  if (!settingsPage) return settingsList(savedProfile, cloudUI.cloudNote(), restPush.status().enabled, updateChecking, keepAwake, isDark());
  if (settingsPage === 'language') return languageSettings();
  if (settingsPage === 'cloud') return cloudUI.render();
  if (settingsPage === 'backups') return renderBackupPage();
  if (settingsPage === 'author') return authorInfo();
  if (settingsPage === 'exercises') return renderExercises();
  const extra = settingsPage === 'shortcut' ? renderShortcutActions(savedProfile) : '';
  return renderSettingForm(settingsPage, savedProfile, extra);
}
function renderBackupPage() {
  return `<section id="backup-restore" class="card"><details class="inline-help backup-help"><summary aria-label="${t('備份說明')}">?</summary><p>${t('完整保存課表版本、排程進度與歷史。Markdown 週報不等於資料備份。')}</p></details><button type="button" data-action="export-json">${t('匯出整份 JSON')}</button>${renderPersistence()}<div class="soft-divider"></div><form id="import-form"><label class="field"><span>${t('選擇 JSON 備份檔')}</span><input class="file-input" type="file" name="backup" accept="application/json,.json" required></label><p class="hint">${t('匯入會整份取代目前資料；取代前自動備份目前資料，可在下方找回。格式錯誤不會改動現有資料。')}</p><div class="actions"><button type="submit">${t('匯入並取代（先自動備份）')}</button></div></form><div class="soft-divider"></div><div class="row between"><h3 class="no-margin">${t('找回被取代的資料')}</h3><button type="button" class="small" data-action="refresh-backups">${t('重新整理')}</button></div><div id="backup-list">${renderBackups()}</div></section>`;
}
// 第一次存檔後才請求永久保存，部分瀏覽器會詢問使用者。
function requestPersistence() {
  if (persistenceAsked) return;
  persistenceAsked = true;
  storagePersistence(undefined, { request: true }).then(updatePersistence);
}
function updatePersistence(status) {
  persistence = status;
  const slot = document.querySelector('#persistence-status');
  if (slot) slot.outerHTML = renderPersistence();
}
function renderPersistence() {
  const text = { persisted: '這台裝置已允許永久保存，瀏覽器不會因空間不足自動清除資料。',
    'not-persisted': '這個瀏覽器可能在空間不足時清除本機資料。建議登入雲端同步，或定期匯出 JSON。' }[persistence];
  return `<p id="persistence-status" class="hint"${text ? '' : ' hidden'}>${text ? t(text) : ''}</p>`;
}
async function loadBackups() { [backups, damagedCopy] = await Promise.all([store.backupSummaries(), store.damagedCopy()]); }
function renderDamagedCopy() {
  if (!damagedCopy) return '';
  return `<div class="backup-item"><div><p>${esc(new Date(damagedCopy.savedAt).toLocaleString(getLanguage()))}</p><small>${t('救援前讀不出來的原始資料')}</small></div>
    <button type="button" class="small" data-action="export-damaged">${t('下載')}</button></div>`;
}
function renderBackups() {
  if (!backups.length) return `${renderDamagedCopy()}<p class="hint">${t('目前沒有取代前的自動備份。')}</p>`;
  return renderDamagedCopy() + backups.map(backup => {
    const created = new Date(backup.createdAt).toLocaleString(getLanguage());
    const summary = t('{sessions} 次訓練 · {plans} 個課表版本', { sessions: backup.sessions, plans: backup.plans });
    return `<div class="backup-item"><div><p>${esc(created)}</p><small>${esc(summary)}</small></div>
      <button type="button" class="small" data-action="restore-backup" data-id="${esc(backup.id)}">${t('還原這份')}</button></div>`;
  }).join('');
}
function weightBasisOptions(mode, selected, move) {
  const all = move?.id && standardEquipmentId(move, state)
    ? { ...core.planEquipmentChoices(move, {}, state), [move.weightBasis]: BASES[move.weightBasis] } : BASES;
  const bases = Object.fromEntries(Object.entries(all).filter(([key]) => core.isWeightBasisAllowed(mode, key)));
  return options(bases, Object.hasOwn(bases, selected) ? selected : Object.hasOwn(bases, 'bodyweight') ? 'bodyweight' : Object.keys(bases)[0]);
}
// 寫入失敗且期間沒有別的修改時，畫面資料退回寫入前。要在開始存檔後立刻呼叫。
async function savedOrReverted(saving, previous) {
  const version = localEditVersion;
  try { await saving; }
  catch (error) { if (version === localEditVersion) state = previous; throw error; }
}
function persistExerciseChanges(next) {
  const ids = next.profile.historyChartIds;
  if (ids === state.profile.historyChartIds) return persist(next);
  return persist(next, { profilePatch: { historyChartIds: ids }, expectedState: state });
}
async function persistExerciseList(next) {
  const previous = state;
  const saving = persistExerciseChanges(next), version = localEditVersion;
  try { await saving; }
  catch (error) {
    if (version === localEditVersion) state = { ...state, schemaVersion: previous.schemaVersion, exercises: previous.exercises, meta: previous.meta };
    throw error;
  }
}
function showExerciseDialog(move, context) {
  modalContext = context;
  const origins = move.id ? confirmableBodyweightOrigins(move, state) : [];
  dialog.innerHTML = `<button type="button" class="quiet close" data-action="close-dialog" aria-label="${t('關閉動作設定')}">✕</button>
    <div class="dialog-help-heading"><h2 id="exercise-dialog-title">${move.id ? t('編輯動作') : t('第一次使用這個動作')}</h2>
      <details class="inline-help"><summary aria-label="${t('動作設定說明')}">?</summary><p class="hint">${t('機台輔助填機器提供的輔助量。額外負重填身體以外的重量，可用 kg 或 lb，留白代表未填。增減重量以負數記輔助，留白代表徒手。')}</p></details></div>
    <form id="exercise-form"><div class="form-grid">
      <div class="wide">${field('動作名稱', 'name', displayExerciseName(move), 'required')}</div>
      ${origins.length ? `<label class="field wide"><span>${t('這個動作原本是（選填）')}</span><select name="equipmentOrigin">
        <option value="">${t('保持未確認')}</option>${origins.map(({key, name}) => `<option value="${esc(key)}">${esc(t(name))}</option>`).join('')}</select>
        <small>${t('選擇原本的內建動作，之後的訓練會使用它的徒手進階規則。')}</small></label>` : ''}
      <label class="field"><span>${t('主要肌群')}</span><select name="muscle">${options(Object.fromEntries(MUSCLES.map(value => [value, value])), move.muscle)}</select></label>
      <label class="field"><span>${t('記錄方式')}</span><select name="mode">${options(MODES, move.mode)}</select></label>
      <label class="field"><span>${t('重量口徑')}</span><select name="weightBasis">${weightBasisOptions(move.mode, move.weightBasis, move)}</select></label>
      <div data-zone-field${equipmentZone(move) ? '' : ' hidden'}>${equipmentZoneField(move)}</div>
      <label class="field" data-machine-setting${supportsMachineUnit(move) ? '' : ' hidden'}><span>${t('重量單位')}</span>
        <select name="machineUnit"${supportsMachineUnit(move) ? '' : ' disabled'}>${options({ kg: 'kg', lb: 'lb' }, move.machineUnit ?? 'kg')}</select></label>
      <label class="field" data-machine-setting${supportsMachineUnit(move) ? '' : ' hidden'}><span data-machine-step-label>${t('器材級距（{unit}）', { unit: move.machineUnit ?? 'kg' })}</span>
        <input type="number" name="machineStep" min="0" step="any" inputmode="decimal" value="${esc(move.machineStep)}"${supportsMachineUnit(move) ? (move.machineUnit === 'lb' ? ' required' : '') : ' disabled'}></label>
      <label class="check"><input type="checkbox" name="trackRack" ${move.trackRack ? 'checked' : ''}>${t(core.supportsSetRack(move, state) ? '每組槓位預設值' : '記架位')}</label>
      <div class="wide">${field('動作備註', 'note', move.note)}</div>
      ${field('休息秒數', 'restSeconds', move.restSeconds ?? core.DEFAULT_REST_SECONDS, 'type="number" inputmode="numeric" min="0" step="1" required')}
      <label class="check"><input type="checkbox" name="unilateral" ${move.unilateral ? 'checked' : ''}>${t('單側，左右各一筆')}</label></div>
      <p class="notice error" role="alert" data-dialog-error hidden></p>
      <div class="actions end">${cancelButton()}
        <button type="submit" class="primary">${move.id ? t('儲存動作') : t('建立並加入')}</button></div></form>`;
  if (context.type === 'edit') {
    const inUse = core.exerciseInUse(state, move.id, { planDraft, activeSession });
    dialog.insertAdjacentHTML('beforeend', `<div class="actions">
      <button type="button" class="danger" data-action="delete-exercise" data-id="${esc(move.id)}"
        ${inUse ? 'disabled aria-describedby="exercise-in-use"' : ''}>${t('刪除這個動作')}</button>
      ${inUse ? `<small id="exercise-in-use">${t('已用於課表或紀錄')}</small>` : ''}</div>`);
  }
  showDialog(dialog);
}
function setPlanRest(item, seconds) {
  const defaultSeconds = exercise(item.exerciseId).restSeconds;
  if (seconds === defaultSeconds) delete item.restSeconds;
  else item.restSeconds = seconds;
  const card = main.querySelector(`[data-item="${CSS.escape(item.id)}"]`);
  const rest = card.querySelector('[data-plan-rest]');
  if (rest) rest.textContent = t('休 {time}', { time: restClock(seconds) });
  updatePlanSuggestion(card, item);
  updatePlanSaveNote();
}
function showAssistanceTarget(item) {
  modalContext = { type: 'plan-assistance', item };
  dialog.innerHTML = `<h2 id="exercise-dialog-title">${t('機台輔助')}</h2>
    <form id="plan-assistance-form"><label class="field"><span>${t('輔助機重量單位')}</span>
      <select name="unit" required><option value="">${t('請選擇機台單位')}</option><option>kg</option><option>lb</option></select></label>
      ${field(item.sets.some(s => !s.warmup) ? '各正式組的實際輔助量' : '第一個正式組的實際輔助量', 'load', '', 'type="number" min="0" step="any" required')}
      ${field('器材級距', 'step', '', 'type="number" min="0" step="any"')}
      <div class="actions end">${cancelButton()}<button type="submit" class="primary">${t('套用')}</button></div></form>`;
  showDialog(dialog);
}
function showCardEquipment(item) {
  modalContext = { type: 'card-equipment', item };
  dialog.innerHTML = `<h2 id="exercise-dialog-title">${t('改用單卡器材')}</h2>
    <form id="card-equipment-form"><p>${t('請依實物選擇單位，套用後重填正式組重量。原有熱身組會保留。')}</p>
      <label class="field"><span>${t('重量單位')}</span><select name="unit" required>
        <option value="">${t('請選擇重量單位')}</option><option>kg</option><option>lb</option></select></label>
      ${field('器材級距', 'step', '', 'type="number" min="0" step="any"')}
      <p class="notice error" role="alert" data-dialog-error hidden></p>
      <div class="actions end">${cancelButton()}<button type="submit" class="primary">${t('套用')}</button></div></form>`;
  showDialog(dialog);
}

function applyDraftPrescription(card, patch) {
  const [items, previous] = editableItemOrders();
  const companion = applyCardPrescription(items, card, exercise(card.exerciseId), patch, uid('item'));
  if (previous && companion) insertBeforeGroup(previous, previous.find(item => item.id === card.id), { ...companion });
}
function changePlanEquipment(item, basis, settings, load = null) {
  const original = exercise(item.exerciseId);
  const sets = item.sets.map(set => {
    if (set.warmup) return set;
    const { weightLb, weightUnit, inputWeightBasis, ...rest } = set;
    return { ...rest, ...nativeWeightFields(load, settings.assistanceMachine?.unit ?? 'kg', basis) };
  });
  if (basis === 'assisted' && !sets.some(set => !set.warmup)) {
    sets.push({id:uid('set'), value:null, rpe:null, warmup:false, ...nativeWeightFields(load, settings.assistanceMachine.unit, basis)});
  }
  applyDraftPrescription(item, { weightBasis: basis, ...settings, sets });
  if (basis === defaultPlanEquipment(original) && !item.externalUnit && !item.assistanceMachine && !item.loadEquipment) delete item.weightBasis;
  render();
  const card = main.querySelector(`[data-item="${CSS.escape(item.id)}"]`);
  (card.querySelector('.plan-equipment summary, .load-equipment summary') ?? card).focus({ preventScroll: true });
}
const secondsAttributes = `type="number" inputmode="numeric" min="0" max="${Number.MAX_SAFE_INTEGER}" step="1" required`;
function showPlanRestDialog(item, seconds, key = 'restSeconds') {
  modalContext = { type: 'plan-rest', item, key };
  const labels = { restSeconds: '組間休息', sideRestSeconds: '換邊休息', transitionSeconds: '組內', roundRestSeconds: '輪間' };
  const times = key === 'sideRestSeconds' || key === 'transitionSeconds' ? [0,15,30,45,60,90] : [0,30,60,90,120,180];
  dialog.innerHTML = `<p class="rest-context">${esc(displayExerciseName(exercise(item.exerciseId)))}</p><h2 id="exercise-dialog-title">${t(labels[key])}</h2>
    <form id="plan-rest-form"><div class="rest-presets">${times.map(value => `<button type="button" data-action="select-plan-rest" data-seconds="${value}" aria-pressed="${seconds === value}">${restClock(value)}</button>`).join('')}</div>
      ${field('自訂秒數', key, seconds, secondsAttributes)}
      <div class="actions end">${cancelButton()}
        <button type="submit" class="primary">${t('套用')}</button></div></form>`;
  showDialog(dialog);
  const input = dialog.querySelector('input');
  input.addEventListener('input', () => {
    for (const preset of dialog.querySelectorAll('[data-seconds]')) preset.setAttribute('aria-pressed', String(Number(preset.dataset.seconds) === input.valueAsNumber));
  });
}

function showPlanDrops(item) {
  modalContext = { type: 'plan-drops', item };
  const sets = item.sets.filter(set => !set.warmup);
  const controls = sets.map((set, i) => `<label class="field"><span>${t('第 {number} 組', { number: i + 1 })}</span>
    <select name="${esc(set.id)}">${[0,1,2,3].map(n => `<option value="${n}" ${(set.dropCount ?? 0) === n ? 'selected' : ''}>${t('接 {count} 段', { count: n })}</option>`).join('')}</select></label>`).join('');
  dialog.innerHTML = `<h2 id="exercise-dialog-title">${t('設定遞減組')} · ${esc(displayExerciseName(exercise(item.exerciseId)))}</h2>
    <form id="plan-drops-form" class="stack">${controls || `<p>${t('尚未設定正式組數')}</p>`}
    <div class="actions end">${cancelButton()}
      ${sets.length ? `<button type="submit" class="primary">${t('套用')}</button>` : ''}</div></form>`;
  showDialog(dialog);
}

function planItem(days, day, id) {
  return days.find(entry => entry.day === day)?.items.find(item => item.id === id);
}

function progressionPreview(day, id) {
  const active = program();
  const stored = planItem(active.days, day, id), draft = planItem(planDraft, day, id);
  const defaults = active.progressionDefaults;
  const savedRule = effectiveProgression(defaults, stored?.progression);
  const draftRule = effectiveProgression(progressionDraft, draft?.progression);
  if (machineDraft.has(draft?.exerciseId) || JSON.stringify(stored) !== JSON.stringify(draft) ||
      (defaults?.enabled === false) !== (progressionDraft?.enabled === false) ||
      (savedRule && Object.keys(savedRule).some(key => savedRule[key] !== draftRule?.[key]))) {
    return { choices: [], reason: t('此項目的規則或處方已編輯，請先儲存後重新計算。') };
  }
  return savedProgressionPreview(day, id);
}

function savedProgressionPreview(day, id) {
  const { item, session, result, ongoing } = core.currentProgression(state, day, id, localDate(), t);
  // Options can change formal set count, reps or load (including the original lb value).
  const choices = result?.choices.filter(choice => choice.kind || choice.sets.length !== item.sets.length || choice.sets.some((set, i) => {
    const before = item.sets[i];
    return set.value !== before.value || set.weight !== before.weight ||
      displayDumbbell(set, result.unit) !== displayDumbbell(before, result.unit);
  })) ?? [];
  const reason = result?.reason ?? t(ongoing ? '此項目的最近一場訓練仍在進行中。' : '尚無相同規則與處方的已結束紀錄。');
  return { item, session, result, choices, reason };
}

const isSkipped = (id, preview) => Boolean(preview.choices.length) && state.profile.skippedSuggestions?.[id] === suggestionKey(preview);
async function skipSuggestion() {
  const { day, id, stamp } = modalContext;
  dialog.inert = true;
  try {
    await saveQueue;
    const preview = progressionPreview(day, id);
    if (preview.choices.length && previewStamp(preview) === stamp) {
      const cards = new Set(program().days.flatMap(entry => entry.items.map(item => item.id)));
      const kept = Object.entries(state.profile.skippedSuggestions ?? {}).filter(([card]) => cards.has(card));
      await persist(state, { profilePatch: { skippedSuggestions: { ...Object.fromEntries(kept), [id]: suggestionKey(preview) } }, expectedState: state });
    }
    dialog.close(); render();
  } catch (error) {
    if (error.code !== 'STALE_DOCUMENT') throw error;
    await refreshConflictedPlan();
  } finally { dialog.inert = false; }
}

function pathName(path) { return t(path === 'reps' ? '加反覆' : '加重'); }

function withCurrentDrops(sets, card) {
  const current = new Map(card.sets.map(set => [set.id, set]));
  return sets.map(({dropCount, ...set}) => {
    const prior = current.get(set.id);
    if (prior && Object.hasOwn(prior, 'dropCount')) set.dropCount = prior.dropCount;
    return set;
  });
}

function stageAutomaticSuggestion(day, card) {
  if (!card.autoProgression || !card.progression || progressionDraft?.enabled === false || automaticDrafts.has(card)) return;
  const preview = progressionPreview(day, card.id);
  if (!usesProgressionPaths(preview.item, preview.result, preview.choices) || card.autoProgressionSession === preview.session.id || isSkipped(card.id, preview)) return;
  const choice = preview.choices.find(option => !option.manual && !option.oversized && choicePath(option) === card.autoProgression);
  if (!choice) return;
  const sets = withCurrentDrops(choice.sets, card);
  automaticDrafts.set(card, { before: card.sets, previousSession: card.autoProgressionSession, stagedSets: JSON.stringify(sets), stamp: previewStamp(preview), undone: false });
  card.sets = sets;
  card.autoProgressionSession = preview.session.id;
}

function undoAutomaticSuggestion(card, skipSession = false) {
  const pending = automaticDrafts.get(card);
  if (!pending || pending.undone) return;
  if (JSON.stringify(card.sets) === pending.stagedSets) card.sets = pending.before;
  if (!skipSession) {
    if (pending.previousSession) card.autoProgressionSession = pending.previousSession;
    else delete card.autoProgressionSession;
  }
  pending.undone = true;
}

function automaticControl(enabled) {
  return `<label class="auto-preference"><strong>${t('這張課表卡自動套用')}</strong>
    <input type="checkbox" role="switch" name="autoProgression" ${enabled ? 'checked' : ''}>
    <small data-auto-hint></small></label>`;
}

function updateAutomaticControl(form) {
  const control = form.elements.autoProgression;
  if (!control) return;
  const path = form.elements.preferredPath?.value ?? form.querySelector('[data-progression-path][aria-pressed=true]')?.dataset.progressionPath;
  form.querySelector('[data-auto-hint]').textContent = control.checked
    ? t('下次編輯時，先把{path}帶入草稿。儲存課表後生效。', {path:pathName(path)})
    : t('每次有建議時，由你選擇是否套用。');
}

function showProgressionPreferences(day, card) {
  modalContext = {type:'progression-preferences', day, id:card.id};
  const preview = progressionPreview(day, card.id);
  dialog.innerHTML = `<h2 id="exercise-dialog-title">${esc(displayExerciseName(exercise(card.exerciseId)))} · ${t('套用偏好')}</h2>
    ${preview.choices.length ? `<button type="button" class="rule-line" data-action="progression-preview" data-id="${esc(card.id)}">${t('預覽調整')} ›</button>` : card.progression && progressionDraft?.enabled !== false ? `<p class="hint">${esc(preview.reason)}</p>` : ''}
    <form id="progression-preferences-form" class="stack">
      ${automaticControl(Boolean(card.autoProgression))}
      <label class="field"><span>${t('調整方式')}</span><select name="preferredPath">${options({weight:'加重',reps:'加反覆'},card.autoProgression ?? 'weight')}</select></label>
      <div class="actions end">${cancelButton()}<button class="primary" type="submit">${t('套用')}</button></div></form>`;
  updateAutomaticControl(dialog.querySelector('form'));
  showDialog(dialog);
}

function renderPlanSuggestion(draft) {
  const pending = automaticDrafts.get(draft);
  if (pending && !pending.undone && JSON.stringify(draft.sets) === pending.stagedSets) {
    return `<button type="button" class="plan-suggestion" data-action="undo-auto-progression" data-id="${esc(draft.id)}"><strong>${esc(t('已帶入{path}', {path: pathName(draft.autoProgression)}))}</strong><span>${t('還原這次調整')}</span></button>`;
  }
  if (!draft.progression || progressionDraft?.enabled === false) return '';
  const preview = progressionPreview(selectedPlanDay, draft.id), { item, result, choices } = preview;
  if (!choices.length || isSkipped(draft.id, preview)) return '';
  const suggestion = planSuggestion(item, result, choices, state);
  if (!suggestion) return '';
  return `<button type="button" class="plan-suggestion${suggestion.reduction ? ' reduce' : ''}" data-action="progression-preview" data-id="${esc(draft.id)}" aria-haspopup="dialog" aria-label="${esc(t('預覽調整：{name}', { name: displayExerciseName(item.exercise) }))}">
    <strong title="${esc(suggestion.title)}">${esc(suggestion.title)}</strong><span>${t('預覽調整')}</span></button>`;
}

function fitPlanSuggestionTitles(container) {
  for (const title of container.querySelectorAll('.plan-suggestion strong')) {
    title.classList.remove('compact');
    if (title.scrollWidth > title.clientWidth) title.classList.add('compact');
  }
}
window.addEventListener('resize', () => { if (tab === 'plan') fitPlanSuggestionTitles(main); });

function updatePlanSuggestion(card, draft) {
  const slot = card.querySelector('[data-plan-suggestion]');
  slot.innerHTML = card.querySelector('[data-plan-field]:invalid') ? '' : renderPlanSuggestion(draft);
  fitPlanSuggestionTitles(slot);
}

function previewStamp({ session, item, result }) {
  return JSON.stringify([program().id, session, item, result]);
}

function previewSets(move, previous, next, nextMove = move, beforeLabel = '目前處方', removedLabel = '—') {
  const formal = sets => sets.filter(set => !set.warmup);
  const oldSets = formal(previous), newSets = formal(next);
  function label(set, exercise) {
    if (!set) return removedLabel;
    const reps = core.formatRow({ exercise, target: set }, true, t, false);
    const load = exercise.weightBasis === 'bodyweight' && set.weight == null ? t('徒手') + ' × ' : '';
    const rack = set.rackPosition == null ? '' : ' · ' + t('槓位 {value}', { value: set.rackPosition });
    return load + reps + rack;
  }
  return `<table class="data-table"><thead><tr><th>${t('組')}</th><th>${t(beforeLabel)}</th><th>${t('套用後')}</th></tr></thead><tbody>${oldSets.map((old, index) => {
    const proposed = newSets.find(set => set.id === old.id);
    return `<tr><th scope="row">${index + 1}</th><td>${esc(label(old, move))}</td><td>${esc(label(proposed, nextMove))}</td></tr>`;
  }).join('')}</tbody></table>`;
}

function progressionControls({ item, choices }) {
  const paths = new Set(choices.map(choicePath));
  const { role, maxReps } = item.progression.rule;
  let reason = '';
  if (!paths.has('weight')) reason = role === 'accessory' ? t('各組做到 {limit} 下後才能加重', { limit: maxReps }) : t('目前沒有可用的加重重量');
  if (!paths.has('reps')) reason = role === 'accessory' ? t('已達次數上限 {limit} 下', { limit: maxReps }) : t('目前沒有可套用的反覆調整');
  return `<div class="progression-paths" role="group" aria-label="${t('調整方式')}">${[['weight','加重'],['reps','加反覆']].map(([path, key]) =>
    `<button type="button" data-progression-path="${path}" aria-pressed="false" ${paths.has(path) ? '' : 'disabled aria-describedby="progression-path-reason"'}>${t(key)}</button>`).join('')}</div>
    ${reason ? `<p class="hint" id="progression-path-reason">${esc(reason)}</p>` : ''}
    <div class="progression-options" role="radiogroup" aria-label="${t('下次處方')}"></div>`;
}

function updateChoicePreview(form) {
  const { item, choices } = modalContext.preview;
  const selected = new FormData(form).get('progressionChoice');
  const choice = selected ? choices[Number(selected)] : null;
  form.querySelector('[type=submit]').disabled = !choice;
  form.querySelector('[data-progression-diff]').innerHTML = choice ? previewSets(item.exercise, item.sets, choice.sets,
    item.exercise, '目前處方', choice.repScheme ? t('（刪除此組）') : '—') : '';
}

function selectProgressionPath(form, path) {
  const { choices, result } = modalContext.preview;
  for (const button of form.querySelectorAll('[data-progression-path]')) {
    button.setAttribute('aria-pressed', String(button.dataset.progressionPath === path));
  }
  const first = choices.findIndex(choice => choicePath(choice) === path);
  form.querySelector('.progression-options').innerHTML = choices.map((choice, index) => choicePath(choice) !== path ? '' :
    `<label class="progression-option"><input type="radio" name="progressionChoice" value="${index}" required
      ${index === first && !choice.manual ? 'checked' : ''}><span>${esc(progressionChoiceLabel(choice, result))}</span></label>`).join('');
  updateChoicePreview(form);
  updateAutomaticControl(form);
}

// P342：課表次數高於區間時，加重後會回到下限，提醒可以自訂。
function highRepsNote(card) {
  if (core.planExercise(exercise(card.exerciseId), card, state).mode !== 'reps') return '';
  const rule = card.progression && effectiveProgression(progressionDraft, card.progression);
  if (rule?.role !== 'accessory' || !card.sets.some(set => !set.warmup && set.value > rule.maxReps)) return '';
  return `<p class="hint">${esc(t('課表次數高於區間 {min}–{max} 下，加重後會回到 {min} 下。要維持高次數，請在調整規則自訂區間。', { min: rule.minReps, max: rule.maxReps }))}</p>`;
}
// P343：沒有建議的原因只寫在這裡，不佔課表卡。
function ruleNotes(day, card) {
  if (!card.progression || progressionDraft?.enabled === false) return '';
  const preview = progressionPreview(day, card.id), { choices, reason } = preview;
  if (isSkipped(card.id, preview)) return `<button type="button" class="rule-line" data-action="progression-preview" data-id="${esc(card.id)}">${t('已略過這次建議，重新查看')} ›</button>` + highRepsNote(card);
  return (choices.length || !reason ? '' : `<p>${esc(t('目前沒有建議：{reason}', { reason }))}</p>`) + highRepsNote(card);
}

function showProgressionPreview(day, id) {
  const preview = progressionPreview(day, id);
  modalContext = { type: 'progression-preview', id, day, preview, stamp: previewStamp(preview) };
  const { choices, reason, result, item } = preview;
  const manual = choices[0]?.manual;
  const transition = choices.some(choice => choice.kind);
  const paths = usesProgressionPaths(item, result, choices);
  const chooseMachineUnit = item?.bodyweightPolicy?.availableAssistance && choices.some(choice => choice.kind === 'machineAssistance' && !choice.unit);
  const draft = planItem(planDraft, day, id);
  dialog.innerHTML = `<h2 id="exercise-dialog-title">${esc(displayExerciseName(exercise(draft.exerciseId)))} · ${t(choices.length ? '套用升降重' : '升降重結果')}</h2>
    ${choices.some(choice => choice.load != null) && result.action === 'increase' ? highRepsNote(draft) : ''}
    ${result?.bodyweightNotice ? `<p>${esc(result.bodyweightNotice)}</p>` : !choices.length ? `<p>${esc(result ? t('維持目前處方') : reason)}</p>` : ''}
    <button type="button" class="rule-line" data-action="progression-item" data-id="${esc(id)}">${t('調整規則')} ›</button>
    <form id="progression-apply-form" class="stack">
    ${choices.length ? `${paths ? progressionControls(preview) : `<label class="field"><span>${t('下次處方')}</span><select name="progressionChoice" required>${manual ? `<option value="">${t('維持原重')}</option>` : ''}${choices.map((choice, index) =>
      `<option value="${index}">${esc(progressionChoiceLabel(choice, result))}</option>`).join('')}</select></label>`}
      ${transition ? `<label class="field" data-load-input hidden><span>${t('實際外加重量')}</span><input type="number" name="externalLoad" inputmode="decimal" min="0" step="any"></label>
        <label class="field" data-unit-input hidden><span>${t('外加重量單位')}</span><select name="externalUnit">${chooseMachineUnit ? `<option value="">${t('請選擇機台單位')}</option>` : ''}<option>kg</option><option>lb</option></select></label>
        <label class="field" data-step-input hidden><span>${t('輔助機每格重量（選填）')}</span><input type="number" name="assistanceStep" inputmode="decimal" min="0" step="any"></label>
        <label class="field" data-hole-input hidden><span>${t('下一個較低的可用孔位')}</span><input type="number" name="nextHole" inputmode="numeric" min="0" step="1"></label>` : ''}
      <div data-progression-diff></div>${paths ? automaticControl(Boolean(draft.autoProgression)) : ''}
      ${choices[0]?.oversized && item.progression.rule.role === 'accessory' ? `<button type="button" data-action="progression-item" data-id="${esc(id)}">${t('調整此卡的次數上限')}</button>` : ''}
      ${planHasEdits() ? `<p class="hint">${t('確認僅儲存本項調整，其他草稿會保留。')}</p>` : ''}` : ''}
    <p role="alert" class="error" data-dialog-error hidden></p>
    ${(transition && !result.measure && choices.some(c => c.kind === 'externalLoad')) || result?.bodyweightNotice ? `<button type="button" data-action="mute-load-prompt">${t('這張卡不再提示轉負重')}</button>` : ''}
    <div class="actions end"><button type="button" data-action="${choices.length ? 'skip-suggestion' : 'close-dialog'}">${t(transition ? (result.action === 'deload' || item.exercise.weightBasis === 'weighted' ? '繼續目前處方' : '繼續徒手') : choices.length ? '這次略過' : '關閉')}</button>
    ${choices.length ? `<button type="submit" class="primary" ${manual ? 'disabled' : ''}>${t('確認套用至課表')}</button>` : ''}</div></form>`;
  const form = dialog.querySelector('form');
  if (paths) selectProgressionPath(form, choices.some(choice => choicePath(choice) === draft.autoProgression) ? draft.autoProgression : choicePath(choices[0]));
  else if (transition) updateTransitionPreview(form, true);
  else if (choices.length) updateChoicePreview(form);
  showDialog(dialog);
}

function transitionInput(form, choice) {
  return { load: form.elements.externalLoad?.valueAsNumber, unit: choice.kind === 'machineAssistance' ? form.elements.externalUnit.value : choice.unit ?? form.elements.externalUnit?.value,
    step: form.elements.assistanceStep?.value ? form.elements.assistanceStep.valueAsNumber : null,
    hole: form.elements.nextHole?.valueAsNumber };
}

function updateTransitionPreview(form, selectionChanged) {
  const { item, choices } = modalContext.preview;
  const selected = form.elements.progressionChoice.value;
  const choice = selected === '' ? null : choices[Number(selected)];
  const assistance = choice?.kind === 'machineAssistance';
  const loading = assistance || choice?.kind === 'externalLoad';
  const raising = choice?.kind === 'raiseRack';
  for (const [selector, visible] of [['[data-load-input]', loading], ['[data-unit-input]', loading],
    ['[data-step-input]', assistance], ['[data-hole-input]', (raising || choice?.kind === 'lowerRack') && choice.nextHole == null]]) {
    const label = form.querySelector(selector);
    label.hidden = !visible;
    label.lastElementChild.disabled = !visible;
  }
  form.querySelector('[data-load-input] span').textContent = t(assistance ? '實際機台輔助量' : '實際外加重量');
  form.querySelector('[data-unit-input] span').textContent = t(assistance ? '輔助機重量單位' : '外加重量單位');
  form.querySelector('[data-hole-input] span').textContent = t(raising ? '下一個較高的可用孔位' : '下一個較低的可用孔位');
  if (assistance && selectionChanged) {
    form.elements.externalUnit.value = choice.unit ?? (item.bodyweightPolicy?.availableAssistance ? '' : 'kg');
    form.elements.assistanceStep.value = choice.step ?? '';
    form.elements.externalLoad.value = item.bodyweightPolicy?.availableAssistance ? '' : choice.step ?? '';
  } else if (!assistance && loading && choice.unit) form.elements.externalUnit.value = choice.unit;
  form.elements.externalUnit.disabled = !loading || (!assistance && Boolean(choice?.unit));
  if (selectionChanged && !assistance && loading && !form.elements.externalLoad.value && choice.base > 0)
    form.elements.externalLoad.value = choice.base + item.progression.rule.step;
  const diff = form.querySelector('[data-progression-diff]');
  const submit = form.querySelector('[type=submit]');
  if (!choice) {
    diff.textContent = '';
    submit.disabled = true;
    return;
  }
  try {
    const patch = resolveBodyweightChoice(item, choice, transitionInput(form, choice));
    const draft = planItem(planDraft, modalContext.day, item.id);
    const nextMove = core.planExercise(exercise(draft.exerciseId), { ...draft, ...patch }, state);
    const unit = snapshotWeightUnit(item.exercise);
    const before = item.sets.map(set => {
      if (set.warmup || !['raiseRack','unload','machineAssistance'].includes(choice.kind)) return set;
      const actualHole = set.rackPosition == null && choice.hole != null;
      const actualLoad = set.weight == null && item.exercise.weightBasis !== 'bodyweight';
      return actualHole || actualLoad ? { ...set, ...(actualHole ? { rackPosition: choice.hole } : {}),
        ...(actualLoad ? nativeWeightFields(choice.base, unit, item.exercise.weightBasis) : {}) } : set;
    });
    diff.innerHTML = previewSets(item.exercise, before, patch.sets, nextMove,
      before.some((set, i) => set !== item.sets[i]) ? '目前處方（含本場實績）' : '目前處方');
    if (patch.weightBasis && patch.weightBasis !== item.exercise.weightBasis) {
      const warmups = item.sets.filter(s => s.warmup);
      if (warmups.length) diff.innerHTML += `<p>${t('以下熱身組將另存為原記法的熱身項目。')}</p><ul>${warmups.map(s => `<li>${esc(core.formatRow({exercise:item.exercise,target:s},true,t,false))}</li>`).join('')}</ul>`;
    }
    submit.disabled = false;
  } catch (error) {
    diff.textContent = error.message;
    submit.disabled = true;
  }
}

async function applyProgressionPreview(form, mute = false) {
  const { day, id, stamp } = modalContext;
  const submit = form.querySelector(mute ? '[data-action=mute-load-prompt]' : '[type=submit]');
  const selected = new FormData(form).get('progressionChoice');
  if (dialog.inert || !submit || submit.disabled || (!mute && !selected)) return;
  const choiceIndex = Number(selected);
  dialog.inert = true;
  try {
    await saveQueue;
    const fresh = progressionPreview(day, id);
    if (previewStamp(fresh) !== stamp || (!mute && !fresh.choices[choiceIndex])) throw new Error(t('資料已變更，請重新核對課表。'));
    const dirty = planHasEdits();
    const days = clone(program().days);
    const card = planItem(days, day, id);
    let companion;
    if (mute) card.loadPrompt = false;
    else {
      const choice = fresh.choices[choiceIndex];
      const patch = choice.kind ? resolveBodyweightChoice(fresh.item, choice, transitionInput(form, choice)) : { sets: choice.sets };
      patch.sets = withCurrentDrops(patch.sets, card);
      // 走路與計秒：把這次用的區間存進卡片。
      if (choice.range) card.progression = { ...card.progression, overrides: { ...card.progression.overrides, ...choice.range } };
      if (form.elements.autoProgression) {
        if (form.elements.autoProgression.checked) {
          card.autoProgression = choicePath(choice);
          card.autoProgressionSession = fresh.session.id;
        } else {
          delete card.autoProgression;
          delete card.autoProgressionSession;
        }
      }
      companion = applyCardPrescription(days.find(d => d.day === day).items, card, exercise(card.exerciseId), patch, uid('item'));
    }
    const next = core.reviseProgram(state, days, localDate());
    await persist(next, { expectedState: state });
    if (dirty) {
      const active = program();
      const draftDay = planDraft.find(d => d.day === day);
      const list = draftDay.items;
      list[list.findIndex(i => i.id === id)] = clone(planItem(active.days, day, id));
      if (companion) {
        for (const order of [list, orderBeforeDrag.get(draftDay)].filter(Boolean)) {
          insertBeforeGroup(order, order.find(item => item.id === id), clone(planItem(active.days, day, companion.id)));
        }
      }
      savedPlan = planFingerprint(active.days, active.progressionDefaults);
    } else {
      planDraft = null; ensureDraft();
    }
    dialog.close(); render(); notify('已儲存');
  } catch (error) {
    if (error.code === 'STALE_DOCUMENT') {
      await refreshConflictedPlan();
      return;
    }
    throw error;
  } finally { dialog.inert = false; }
}

// 重新載入資料後，正在記的訓練留在原處；已存的那場改用最新內容。
function keepSession(session) {
  if (session && !session.counted) activeSession = session;
  else if (session && state.sessions.some(entry => entry.id === session.id)) loadSavedSession(session.id);
}
// 課表已被別處改過時載入最新版並回傳 false，這次修改不寫入。
async function persistPlan(next, options) {
  try { await persist(next, options); return true; }
  catch (error) {
    if (error.code !== 'STALE_DOCUMENT') throw error;
    await refreshConflictedPlan();
    return false;
  }
}
async function refreshConflictedPlan() {
  const latest = await store.load();
  const latestPlan = latest && activeProgressionProgram(core.currentProgram(latest));
  if (!latestPlan) throw new Error(t('資料已變更，請重新核對課表。'));
  const dirty = planHasEdits();
  if (dirty && savedPlan !== planFingerprint(latestPlan.days, latestPlan.progressionDefaults)) {
    // A competing plan edit can overlap a draft. Keep the editable draft and
    // block writes against its stale base so neither version is overwritten.
    throw draftConflict();
  }
  const days = planDraft, defaults = progressionDraft, units = new Map(machineDraft);
  const session = activeSession;
  resetViewAfterImport(latest); ensureDraft(); keepSession(session);
  if (dirty) { planDraft = days; progressionDraft = defaults; for (const [id,patch] of units) machineDraft.set(id,patch); }
  if (dialog.open) dialog.close();
  render(); notify('資料已變更，請重新核對課表。', true);
}

function showSessionOptions(itemId, page = 'main') {
  const move = sessionItemExercise(itemId);
  if (!move) return;
  modalContext = { type:'session-options', id:move.id, itemId, page };
  const write = writebackOptions(state,activeSession,itemId,planHasEdits());
  const {card,reason,groupReason} = write;
  const reasonValues = { plan: sessionPlanName(activeSession) };
  const group = groupMembership(activeSession.plannedItems).get(itemId);
  const groupName = group ? t(group.name)+' '+group.letter : t('未連結');
  const formal = (card?.sets ?? []).filter(set => !set.warmup);
  const last = latestDropParent(activeSession,itemId);
  const rest = effectiveRest(card, move, group), side = rest.side;
  const titles = {main:'進階選項',recent:'最近紀錄',swap:'這次改做',rest:'休息時間',group:'組合動作',drops:'遞減組',note:'動作備註',today:moveNoteLabel(),write:'也套用到課表'};
  const actionRow = (to,label,value,scope) => `<button class="advanced-row" data-action="advanced-page" data-page="${to}"><b>${t(label)}</b><span>${esc(value)}</span>${scope ? `<small>${t(scope)}</small>` : ''}</button>`;
  const back = `<button type="button" data-action="advanced-page" data-page="main">${t('返回')}</button>`;
  const footer = label => `<div class="advanced-footer">${back}<button type="submit" class="primary">${t(label)}</button></div>`;
  const restField = (key,label,value,step) => `<label class="time-control"><span>${t(label)}</span><button type="button" data-action="adjust-seconds" data-key="${key}" data-delta="-${step}">−${step} ${t('秒')}</button><input name="${key}" value="${value}" ${secondsAttributes}><button type="button" data-action="adjust-seconds" data-key="${key}" data-delta="${step}">+${step} ${t('秒')}</button></label>`;
  let content;
  if (page === 'main') {
    const swappable = !activeSession.ended && core.swappableRows(activeSession,itemId).some(row => isMainRow(row) && !row.warmup);
    content = `<button class="advanced-row" data-action="advanced-page" data-page="recent"><b>${t('最近紀錄')}</b><span>›</span></button>
      ${swappable ? actionRow('swap','這次改做別的動作','›') : ''}
      ${!rest.grouped ? actionRow('rest','組間休息',restClock(rest.set)) : move.unilateral ? actionRow('rest','換邊休息',restClock(side)) : ''}
      ${actionRow('group','組合動作',groupName)}
      ${actionRow('drops','遞減組',last ? t('第 {number} 組可接',{number:setNumber(activeSession.rows,last)}) : t('設定'))}
      ${actionRow('today',moveNoteLabel(),activeSession.moveNotes?.[itemId] || t('新增'))}
      ${actionRow('note','動作備註',move.note || t('新增'),'所有課表')}
      ${fixableUnit(move) ? `<button class="advanced-row" data-action="session-unit-fix"><b>${t('更正單位')}</b><span>${sessionMeasure(activeSession,itemId,move).weightUnit} ›</span></button>` : ''}
      ${reason ? `<p class="hint">${esc(t(reason, reasonValues))}</p>` : ''}
      <div class="advanced-footer"><button data-action="advanced-plan" ${write.target ? '' : 'disabled'}>${t('編輯這張課表')}</button><button data-action="advanced-page" data-page="write" ${reason ? 'disabled' : ''}>${t('也套用到課表')}</button></div>`;
  } else if (page === 'recent') {
    content = renderRecentSessions(move)+footerBack(back);
  } else if (page === 'swap') {
    content = group ? `<p>${t('先從組合移出這張，才能改做別的動作。')}</p>${footerBack(back)}`
      : `<label class="field"><span>${t('搜尋動作')}</span><input id="swap-search" type="search" autocomplete="off" placeholder="${t('輸入動作名稱')}"></label><div id="swap-choices">${swapChoices(itemId)}</div>${footerBack(back)}`;
  } else if (page === 'today') {
    content = `<form id="session-today-form" class="stack"><label class="field"><span>${esc(displayExerciseName(move))}</span><textarea name="note" rows="3">${esc(activeSession.moveNotes?.[itemId] ?? '')}</textarea></label>${footer('儲存')}</form>`;
  } else if (page === 'rest' || page === 'note') {
    const fields = page === 'note' ? field('動作備註','note',exercise(move.id).note) : (rest.grouped ? '' : restField('restSeconds','組間休息（秒）',rest.set,30))+(move.unilateral ? restField('sideRestSeconds','換邊休息（秒）',side,15) : '');
    content = `<p class="hint">${t(page === 'note' ? '所有課表共用這個動作的備註。' : '只影響本次訓練的這張卡。')}</p><form id="session-options-form" class="stack">${fields}${footer('套用')}</form>`;
  } else if (page === 'drops') {
    content = `<p class="hint">${t('每個主組的預排與當場追加合計最多 3 段。')}</p><h3>${t('現在接一段')}</h3>${last ? `<button data-action="append-drop" data-id="${esc(last.id)}">${t('第 {number} 組接一段遞減',{number:setNumber(activeSession.rows,last)})}</button>` : `<p class="hint">${t('請先確認主組')}</p>`}
      <h3>${t('還沒做的組')}</h3><form id="session-drops-form">${remainingDropSets(activeSession,itemId).map(set => `<label class="drop-setting"><span>${t('第 {number} 組',{number:formal.indexOf(set)+1})}</span><select data-drop-set="${esc(set.id)}">${dropChoices(activeSession.dropPlan?.[set.id] ?? set.dropCount ?? 0)}</select></label>`).join('')}${footer('套用')}</form>`;
  } else if (page === 'group') {
    const items = activeSession.plannedItems, index = items.findIndex(card => card.id === itemId);
    const swapped = id => activeSession.rows.some(row => row.itemId === id && isReplaced(row));
    const after = index >= 0 && items[index+1] && !swapped(itemId) && !swapped(items[index+1].id) && items[index+1];
    const next = group && activeSession.rows.filter(row => isMainRow(row) && !row.warmup && !row.confirmed && group.members.some(member => member.id === row.itemId))
      .sort((a,b) => setNumber(activeSession.rows,a)-setNumber(activeSession.rows,b) || items.findIndex(item=>item.id===a.itemId)-items.findIndex(item=>item.id===b.itemId))[0];
    content = `<p>${esc(groupName)}</p>${group ? `<p>${group.members.map(member => esc(displayExerciseName(member.exercise))).join(' → ')}</p>` : ''}${next ? `<p>${esc(t('下一個：{row}',{row:nextRowLabel(activeSession,next)}))}</p>` : ''}
      <form id="session-group-form">${group ? restField('transitionSeconds','組內換動作（秒）',group.head.transitionSeconds,15)+restField('roundRestSeconds','輪間休息（秒）',group.head.roundRestSeconds,30) : ''}
      ${after && (!group || group.head.group !== after.group) ? `<button type="button" data-action="session-link">${t('連結下一張')} · ${esc(displayExerciseName(after.exercise))}</button>` : ''}
      ${group ? `<button type="button" data-action="session-unlink">${t('從組合移出這張')}</button>` : ''}${!card ? `<p>${t(reason)}</p>` : ''}
      ${group ? footer('套用') : back}</form>`;
  } else {
    const check = (name,value,text,disabled=false) => `<label class="check"><input type="checkbox" name="${name}" value="${esc(value)}" ${disabled ? 'disabled' : 'checked'}>${esc(text)}</label>`;
    const names = write.ordered.map(id => displayExerciseName(sessionItemExercise(id))).join('、');
    const { rest: restChanged, group: groupChanged, drops } = writebackChanges(state,activeSession,itemId,write);
    const grouped = groupChanged && (group || activeSession.regrouped?.some(ids=>ids.includes(itemId)));
    // 只列和課表不同的項目。
    content = !restChanged && !grouped && !drops.length ? `<p>${t('和目前課表相同')}</p>${footerBack(back)}` : `<p>${esc(`${sessionDayTitle(activeSession)} · ${displayExerciseName(move)}`)}</p><form id="session-write-form">
      ${!restChanged ? '' : check('rest','yes',[!rest.grouped && t('組間休息')+' '+restClock(rest.set), move.unilateral && t('換邊休息')+' '+restClock(side)].filter(Boolean).join(' · '))}
      ${grouped ? check('group','yes',t('組合動作')+' · '+names+(group ? ' · '+restClock(group.head.transitionSeconds)+' / '+restClock(group.head.roundRestSeconds) : ' · '+t('未連結')),Boolean(groupReason)) : ''}
      ${grouped && groupReason ? `<p class="hint">${t(groupReason)}</p>` : ''}
      ${drops.map(set=>check('drop',set.id,t('第 {number} 組',{number:formal.indexOf(set)+1})+' · '+t('接 {count} 段',{count:activeSession.dropPlan?.[set.id] ?? set.dropCount ?? 0}))).join('')}
      ${footer('套用到課表')}</form>`;
  }
  dialog.innerHTML = `${closeButton()}
    <p class="hint">${esc(displayExerciseName(move))} · ${t('本次訓練')}</p><h2 id="exercise-dialog-title">${t(titles[page])}</h2>${content}`;
  showDialog(dialog);
}
function renderRecentSessions(move) {
  const list = recentSessions(state, move.id, activeSession);
  if (!list.length) return `<p class="empty">${t('沒有紀錄')}</p>`;
  return `<div class="recent-sessions">${list.map(entry => `<section><h3><time datetime="${esc(entry.date)}">${esc(shortDate(entry.date))}</time>${entry.lightDay ? `<small class="light-badge">${t('輕量日')}</small>` : ''}${entry.isPR ? prBadge() : ''}</h3>
    <ul>${entry.rows.map(row => `<li>${row.side ? t(row.side === 'left' ? '左' : '右')+' ' : ''}${esc(core.formatRow(row,false,t,false))}${row.actual.rpe == null ? '' : `<small>RPE ${row.actual.rpe}</small>`}</li>`).join('')}</ul>
    ${entry.moveNotes.map(note => `<p class="move-note">${esc(note)}</p>`).join('')}${entry.notes ? `<p class="muted">${esc(entry.notes)}</p>` : ''}</section>`).join('')}</div>`;
}
const footerBack = back => `<div class="advanced-footer">${back}</div>`;
// 沒輸入時列同肌群、做過的排前面；輸入後找全部動作。
function swapChoices(itemId, query = '') {
  const current = sessionItemExercise(itemId), search = query.trim();
  const recent = new Map();
  for (const session of state.sessions) if (session.id !== activeSession.id) for (const row of session.rows) {
    if (core.rowStatus(row).done && !(recent.get(row.exercise.id) > session.date)) recent.set(row.exercise.id, session.date);
  }
  const moves = state.exercises.filter(move => move.id !== current.id && (search ? matchesExerciseName(move, search) : move.muscle === current.muscle))
    .sort((a, b) => (recent.get(b.id) ?? '').localeCompare(recent.get(a.id) ?? ''));
  return moves.map(move => `<button type="button" class="exercise-button" data-action="swap-exercise" data-id="${esc(move.id)}"><span class="swap-thumb">${planThumb(move)}</span>
    <span><strong>${esc(displayExerciseName(move))}</strong>${recent.has(move.id) ? `<small>${esc(t('上次 {date}', { date: shortDate(recent.get(move.id)) }))}</small>` : ''}</span><span aria-hidden="true">›</span></button>`).join('')
    || `<p class="empty">${t('找不到符合的動作。')}</p>`;
}
function dropChoices(count) {
  return [0,1,2,3].map(n=>`<option value="${n}" ${n===count ? 'selected' : ''}>${n ? t('接 {count} 段',{count:n}) : t('不接遞減') }</option>`).join('');
}
async function saveSessionOptions(itemId, note, restSeconds, sideSeconds) {
  const move = sessionItemExercise(itemId);
  const noteChanged = move.note !== note, restChanged = move.restSeconds !== restSeconds;
  const card = activeSession.plannedItems.find(item => item.id === itemId);
  const sideChanged = move.unilateral && sideSeconds !== effectiveRest(card, move).side;
  if (!noteChanged && !restChanged && !sideChanged) return;

  const next = noteChanged ? core.updateExercise(state,move.id,{note}) : state;
  const session = clone(activeSession);
  for (const entry of [...session.plannedItems, ...session.rows]) {
    if (entry.exercise.id !== move.id) continue;
    if (noteChanged) entry.exercise.note = note;
    const targetId = entry.itemId ?? entry.id;
    if (sideChanged && targetId === itemId) {
      if (!card) entry.exercise.sideRestSeconds = sideSeconds;
      else if (entry.id === card.id && !Object.hasOwn(entry, 'itemId')) entry.sideRestSeconds = sideSeconds;
    }
    if (restChanged && targetId === itemId) {
      entry.exercise.restSeconds = restSeconds;
    }
  }
  await saveSessionWithSettings(next, session);
}
async function saveSessionWithSettings(next, session) {
  const updated = core.saveSession(next, session);
  if (updated !== state) {
    const previous = state;
    await savedOrReverted(persistExerciseChanges(updated), previous);
  }
  const saved = updated.sessions.find(entry => entry.id === session.id);
  if (saved) {
    session.programId = saved.programId;
    session.counted = true;
  }
  activeSession = session;
}
function blankPlanSet() { return { id: uid('set'), value: null, weight: null, rpe: null, warmup: false }; }
// 填第一組時，其他空白組跟著同一個數字；自己改過的組不再跟。
const followingSets = new WeakMap();
function stopFollowing(set, field) { followingSets.get(set)?.delete(field); }
function fillBlankSets(item, source, field) {
  const formal = item.sets.filter(set => !set.warmup);
  if (formal[0] !== source) return [];
  const filled = formal.slice(1).filter(set => (set[field] == null && source[field] != null) || followingSets.get(set)?.has(field));
  for (const set of filled) {
    for (const key of field === 'weight' ? LOAD_KEYS : [field]) {
      if (Object.hasOwn(source, key)) set[key] = source[key]; else delete set[key];
    }
    if (!followingSets.has(set)) followingSets.set(set, new Set());
    followingSets.get(set).add(field);
  }
  return filled;
}
function addPlanItem(move) {
  ensureDraft();
  const item = core.createPlanItem(move, uid('item'), state);
  item.sets = Array.from({ length: 3 }, blankPlanSet);
  expandedCards.add(item.id);
  for (const [index, items] of editableItemOrders().entries()) items.push(index ? { ...item } : item);
  exerciseList = null;
  render();
  const card = main.querySelector(`[data-item="${CSS.escape(item.id)}"]`);
  card.focus({ preventScroll: true });
  card.scrollIntoView({ block: 'center' });
}
async function addExtra(move) { await applySessionEdit(core.addExtraRows(activeSession, move, 1, state)); render(); }
function addExistingExercise(move, context) {
  return context.type === 'plan' ? addPlanItem(move) : addExtra(move);
}
function showExerciseMatches(matches, name, context) {
  modalContext = context;
  const labels = matches.map(move => [
    displayExerciseName(move), hasCatalogueName(move) ? t('內建名稱') : t('自訂名稱'), t(move.muscle), t(BASES[move.weightBasis]),
  ].join(' · '));
  const choices = matches.map((move, index) => {
    const label = labels[index];
    const unique = labels.indexOf(label) === labels.lastIndexOf(label);
    return `<label class="check"><input type="radio" name="exerciseId" value="${esc(move.id)}" required>
      <span>${esc(unique ? label : label + ' · ' + move.id)}</span></label>`;
  });
  dialog.innerHTML = `<h2 id="exercise-dialog-title">${t('選擇動作')}</h2>
    <form id="exercise-match-form"><fieldset><legend>${esc(t('有多個動作符合「{name}」，請選擇要加入的動作。', { name }))}</legend>
      ${choices.join('')}</fieldset>
      <p class="notice error" role="alert" data-dialog-error hidden></p>
      <div class="actions end">${cancelButton()}
        <button type="submit" class="primary">${context.type === 'extra' ? t('加一組') : t('選擇動作')}</button></div></form>`;
  showDialog(dialog);
}
async function addByName(name, context) {
  const clean = name.trim(); if (!clean) return;
  const matches = state.exercises.filter(move => matchesExerciseName(move, clean, true));
  if (matches.length === 1) return addExistingExercise(matches[0], context);
  if (matches.length > 1) return showExerciseMatches(matches, clean, context);
  showExerciseDialog({ name: clean, muscle: '胸', mode: 'reps', weightBasis: 'barbell', unilateral: false }, context);
}
// R7：備註停止輸入後才寫入，連續輸入時最久 5 秒存一次。離開欄位、按任何按鈕或切到背景時立刻補存。
// 補存若來不及完成（例如馬上重新整理），unsavedNote 會隨草稿留在這台裝置，下次開啟時補上。
const NOTE_PAUSE = 800, NOTE_LIMIT = 5000;
let noteTimer = null, noteSince = 0, unsavedNote = null;
function changeNote(notes) {
  const { id, counted } = activeSession;
  activeSession.notes = notes;
  if (!counted) return; // 還沒計次的內容由草稿保留。
  unsavedNote = { id, before: unsavedNote?.id === id ? unsavedNote.before : state.sessions.find(session => session.id === id)?.notes, notes };
  clearTimeout(noteTimer);
  noteSince ||= Date.now();
  setSaveStatus('正在保存…');
  noteTimer = setTimeout(flushNote, Math.max(0, Math.min(NOTE_PAUSE, noteSince + NOTE_LIMIT - Date.now())));
}
function flushNote() { if (noteTimer !== null) saveActive().catch(() => {}); }
function stopNoteTimer() { clearTimeout(noteTimer); noteTimer = null; noteSince = 0; }
for (const type of ['click', 'submit', 'change']) document.addEventListener(type, flushNote, true);
async function saveActive() {
  if (!activeSession) return;
  stopNoteTimer(); // 這次存檔已包含最新備註。
  const snapshot = clone(activeSession);
  const next = core.saveSession(state, snapshot);
  const firstSave = next !== state && !state.sessions.some(item => item.id === snapshot.id);
  const saved = next.sessions.find(item => item.id === snapshot.id);
  if (saved) {
    await persist(next);
    if (unsavedNote?.id === saved.id) {
      unsavedNote = unsavedNote.notes === saved.notes ? null : { ...unsavedNote, before: saved.notes };
      scheduleDrafts();
    }
    // P312／P318：新一場訓練先存好，再另外封存一年前的訓練；封存失敗不影響這場。
    if (firstSave) void archiveHistory();
    if (activeSession?.id !== saved.id) return;
    activeSession.counted = true;
    activeSession.programId = saved.programId;
    // 空白確認後補填有效數值也能首次計次，保留輸入框焦點。
    const button = main.querySelector('[data-action=delete-session]');
    if (button) button.hidden = false;
  }
}
async function archiveHistory(limit) {
  const waiting = saveQueue;
  const run = waiting.then(async () => {
    const result = await store.archiveOld({ limit });
    if (result.status === 'done') syncSaved();
    return result;
  });
  // 封存失敗不算存檔失敗；前一筆存檔的失敗仍要讓後續流程看得到。
  saveQueue = waiting.then(() => run.then(() => {}, () => {}));
  let result;
  try { result = await run; }
  catch {
    if (await waiting.then(() => true, () => false)) notify('舊紀錄沒有封存，原始資料完整保留。', true);
    return;
  }
  // 封存後的內容和其他分頁的更新一樣，等畫面沒有未存輸入再換上；期間的存檔會合併，不會把舊場次寫回。
  if (result.status === 'done') await readOtherTabs();
  if (result.status !== 'confirm') return;
  const message = t('有 {count} 場一年前的訓練（{from}–{to}）可壓成每週摘要，逐組紀錄會移除。\n\n這台裝置的今天是 {today}。日期不對請按「取消」。\n\n封存前會先留一份完整備份。要封存嗎？',
    { count: result.count, from: formatDate(result.from), to: formatDate(result.to), today: formatDate(result.today) });
  if (confirm(message)) await archiveHistory(result.count);
}
async function deleteActiveSession() {
  const session = activeSession;
  if (!session?.counted) return;
  const message = t('刪除 {date} · {day}（已記 {actual} 組）？刪除後 10 秒內可以復原。', {
    date: shortDate(session.date), day: sessionDayTitle(session), actual: core.sessionSummary(session).actual,
  });
  if (!confirm(message)) return;
  // 等既有寫入結束並鎖住表單，避免連點或備註輸入把正在刪除的場次存回。
  const shell = main.closest('.app-shell');
  shell.inert = true;
  try {
    await saveQueue.catch(() => {});
    if (activeSession?.id !== session.id) return;
    const previous = state;
    const next = core.deleteSession(previous, session.id);
    if (next === previous) return;
    const saving = persist(next);
    saveQueue = saving.catch(() => {});
    await savedOrReverted(saving, previous);
    stopRestIfSessionRemoved();
    activeSession = null;
    tab = 'training';
    render();
    scroller.scrollTo({ top: 0 });
    notify('已刪除這次訓練');
    offerUndo('已刪除這次訓練', async () => {
      const current = state, restored = core.restoreSession(current, session, previous);
      if (restored === current) return false;
      await savedOrReverted(persist(restored), current);
      render();
    });
  } finally { shell.inert = false; }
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
function durationText(minutes) { return minutes == null ? '—' : t('{minutes} 分',{minutes}); }
// 只算這一場剛產生、課表頁看得到的調整。
function adjustableCount(session) {
  const active = program();
  if (active.progressionDefaults?.enabled === false) return 0;
  return (active.days.find(day => day.day === session.day)?.items ?? []).filter(card => {
    if (!card.progression) return false;
    const preview = savedProgressionPreview(session.day, card.id), { item, session: source, result, choices } = preview;
    return source?.id === session.id && choices.length && !isSkipped(card.id, preview) && planSuggestion(item, result, choices, state);
  }).length;
}
function setTimeTable(session) {
  const times = setTimes(session);
  if (!hasSetTimes(times)) return '';
  return `<h3>${t('組間時間')}</h3><table class="time-table"><thead><tr><th scope="col">${t('動作')}</th><th scope="col">${t('設定')}</th><th scope="col">${t('實際')}</th><th scope="col">${t('共花')}</th></tr></thead><tbody>${times.map(({ exercise: move, rest, gap, grouped, seconds }) =>
    `<tr><th scope="row">${esc(displayExerciseName(move))}</th><td>${grouped ? t('組合') : rest === null ? '–' : clockText(rest)}</td><td>${gap === null ? '–' : clockText(gap)}</td><td>${esc(durationText(Math.round(seconds / 60)))}</td></tr>`).join('')}</tbody></table>`;
}
function showSessionSummary(summary) {
  const today = localDate(), pending = claims.pending(state.profile), adjustable = adjustableCount(activeSession), { id } = activeSession;
  const goals = reachedTargets(state, activeSession).map(({ exercise: move, target }) => `<li>✓ ${esc(displayExerciseName(move))} · ${esc(targetText(target, t))}</li>`);
  const records = summary.prRows.map(row =>
    `<li>${esc(core.recordSetLabel(activeSession, row, t))} · ${esc(core.formatRow(row, false, t))}</li>`);
  const leftover = [['未完成 {count} 組', summary.incomplete], ['未達標 {count} 組', summary.unmet], ['加做 {count} 組', summary.added]]
    .filter(([, count]) => count).map(([key, count]) => t(key, { count }));
  const details = `<p>${t('時長')} <strong id="summary-duration">${durationText(summary.duration)}</strong></p>
    ${numeric(t('手動時長（分）'), 'manualDuration', activeSession.manualDuration, `placeholder="${t('自動')}"`)}
    ${leftover.length ? `<p>${leftover.join('　')}</p>` : ''}
    ${setTimeTable(activeSession)}
    ${goals.length ? `<h3>${t('達成目標')}</h3><ul class="summary-targets">${goals.join('')}</ul>` : ''}
    ${records.length ? `<h3>${t('本次 PR')}</h3><ul>${records.join('')}</ul>` : ''}
    ${summary.bodyweight == null ? '' : `<p>${t('體重 {value} kg',{value:summary.bodyweight})}</p>`}`;
  const model = achievementModel(state, today, pending), week = core.weekStart(activeSession.date);
  summaryDialog.innerHTML = finishScreen({
    title: sessionDayTitle(activeSession), minutes: summary.duration, progress: completion(activeSession), model, details,
    gains: sessionGains(state, activeSession, summary.prRows, archivedRecordRows(state)), fresh: earnedBy(state, activeSession, today, pending),
    growth: finishGrowth(strengthModel(state), strengthModel({ ...state, sessions: state.sessions.filter(session => session.id !== id) })),
    week: week === core.weekStart(today) ? model.weeks.find(entry => entry.week === week) : null,
    adjustable: adjustable ? `<button type="button" class="rule-line" data-action="summary-plan">${esc(t('{count} 個動作可調整', { count: adjustable }))} ›</button>` : '',
  });
  showDialog(summaryDialog);
}
// 手動時長收在「詳細」裡，填錯時要先展開才看得到提示。
function validSummary() {
  if (summaryDialog.querySelector('input:invalid')) summaryDialog.querySelector('.finish-details').open = true;
  return valid(summaryDialog);
}
summaryDialog.addEventListener('cancel', event => {
  event.preventDefault();
  summaryDialog.querySelector('[data-action=close-summary]').click();
});
// P303：確認一組後，同動作後面還沒填重量、也還沒確認的正式組帶入同重量，之後可再改。
function previousActual(row, previous) {
  const view = interpretedRow(previous);
  const actual = { ...previous.actual };
  if (row.exercise.weightBasis === 'added' && previous.exercise.weightBasis !== 'added') actual.weight = view.exercise.weightBasis === 'assisted' ? -view.actual.weight : view.exercise.weightBasis === 'bodyweight' ? null : view.actual.weight;
  else if (row.exercise.weightBasis !== 'added') actual.weight = view.actual.weight;
  delete actual.rpe; delete actual.rackPosition; delete actual.walkMode;
  if (physicalStock(row.exercise) && actual.weight != null) actual.stockUnit = inputWeightUnit(previous.exercise,previous.actual);
  return actual;
}
// 只給還沒確認的組，而且只列空白欄位；課表帶入或自己填過的數字一律不動。
function blankFromPrevious(row, previous) {
  if (!previous || core.everConfirmed(row)) return null;
  const { value, ...load } = previousActual(row, previous);
  const fields = {
    ...(row.actual.value == null && value != null ? { value } : {}),
    ...(row.actual.weight == null && load.weight != null && row.exercise.mode !== 'time' && !core.usesBodyweightReference(row) ? load : {}),
  };
  return Object.keys(fields).length ? fields : null;
}
function fillFromPrevious(rows, itemId) {
  const row = rows.find(entry => entry.itemId === itemId);
  const byRowId = row && core.previousExercise(state.sessions, { ...activeSession, rows }, row.exercise)?.byRowId;
  if (!byRowId) return rows;
  return rows.map(entry => {
    const fields = entry.itemId === itemId && blankFromPrevious(entry, byRowId.get(entry.id));
    return fields ? core.updateRow(entry, fields, false) : entry;
  });
}
// U16：超過上次重量 2 倍多半是打錯，勾選時問一次；同一個重量答應過就不再問。
const acceptedWeights = new Set();
function acceptUnusualWeight(row) {
  const weight = row.actual.weight;
  if (!(weight > 0) || ['assisted', 'bodyweight'].includes(row.exercise.weightBasis) || !core.rowStatus(row).done) return true;
  const previous = core.previousExercise(state.sessions, activeSession, row.exercise)?.rows ?? [];
  const known = Math.max(...previous.map(entry => interpretedRow(entry).actual.weight ?? 0), row.target.weight ?? 0);
  const key = `${activeSession.id}|${row.itemId}|${weight}`;
  if (!(known > 0) || weight <= known * 2 || acceptedWeights.has(key)) return true;
  if (!confirm(t('{weight} 超過上次的 2 倍，確定沒打錯嗎？', { weight: originalWeight(row.exercise, row.actual) }))) return false;
  acceptedWeights.add(key);
  return true;
}
// P361：體重不在 30–200 kg，或和上次相差超過 20% 時問一次；不接受就回到修改前的數字。
const plausibleBodyweight = value => value >= 30 && value <= 200;
const acceptedBodyweights = new Set();
let bodyweightBeforeEdit = null;
function acceptUnusualBodyweight() {
  const { id, date, bodyweight } = activeSession, key = `${id}|${bodyweight}`;
  const previous = activeSession.rows.find(core.usesBodyweightReference)?.bodyweightReference ?? core.bodyweightAtDate(state, date, id);
  // 上次的數字本身就不合理時，改回正常體重不必再問。
  const compared = plausibleBodyweight(previous);
  if (bodyweight == null || acceptedBodyweights.has(key) ||
      (plausibleBodyweight(bodyweight) && (!compared || Math.abs(bodyweight - previous) <= previous * 0.2))) return true;
  if (confirm(compared ? t('體重 {weight} kg 和上次的 {previous} kg 相差超過 20%，確定沒打錯嗎？', { weight: bodyweight, previous })
    : t('體重 {weight} kg，確定沒打錯嗎？', { weight: bodyweight }))) {
    acceptedBodyweights.add(key);
    return true;
  }
  activeSession = core.updateSessionBodyweight(activeSession, bodyweightBeforeEdit?.id === id ? bodyweightBeforeEdit.value : null);
  showSessionBodyweight();
  saveActive().catch(() => {});
  return false;
}
// 遞減段沒有課表目標，直接帶入上次同一段。
function fillDropsFromPrevious(session, onlyId = null) {
  const sources = new Map();
  return session.rows.map(row => {
    if (isMainRow(row) || (onlyId && row.id !== onlyId)) return row;
    if (!sources.has(row.itemId)) sources.set(row.itemId, core.previousExercise(state.sessions, session, row.exercise)?.byRowId);
    const fields = blankFromPrevious(row, sources.get(row.itemId)?.get(row.id));
    return fields ? core.updateRow(row, fields, false) : row;
  });
}
function carryWeight(rows, updated) {
  if (updated.actual.weight == null || !core.rowStatus(updated).done || !isMainRow(updated) || (updated.plannedWarmup ?? updated.warmup) || core.usesBodyweightReference(updated)) return rows;
  const fields = Object.fromEntries(['weight','weightLb','weightUnit','inputWeightBasis','stockUnit'].filter(key => Object.hasOwn(updated.actual, key)).map(key => [key, updated.actual[key]]));
  const index = rows.findIndex(row => row.id === updated.id);
  return rows.map((row, i) => i > index && row.itemId === updated.itemId && isMainRow(row) && !row.confirmed && !row.confirmedAt &&
    row.actual.weight == null && !(row.plannedWarmup ?? row.warmup) && row.exercise.weightBasis === updated.exercise.weightBasis &&
    row.exercise.id === updated.exercise.id ? core.updateRow(row, fields, false) : row);
}
function readRowActual(element, row, changedInput) {
  const result = { ...row.actual };
  element.querySelectorAll('[data-actual]').forEach(input => {
    // 沒編輯啞鈴重量時保留原公斤值，避免確認或改次數時把顯示的磅數再次取整。
    if (input.dataset.unit) {
      if (input === changedInput) {
        delete result.weightUnit;
        delete result.inputWeightBasis;
        Object.assign(result, nativeWeightFields(number(input.value), input.dataset.unit, row.exercise.weightBasis));
        if (physicalStock(row.exercise)) result.stockUnit = input.dataset.unit;
      }
    } else {
      result[input.dataset.actual] = number(input.value);
    }
  });
  return result;
}
async function saveActualInput(input) {
  if (!activeSession || !input.validity.valid) return;
  const element = input.closest('[data-row]');
  if (element.querySelector('input:invalid')) return;
  const row = activeSession.rows.find(item => item.id === element.dataset.row);
  const updated = core.updateRow(row, readRowActual(element, row, input), row.confirmed);
  if (row.confirmed && !sameActual(row, updated)) editedRows.add(row.id);
  activeSession.rows = activeSession.rows.map(item => item.id === row.id ? updated : item);
  await saveActive();
}
// U17：已勾的組輸入不合格的數字時，說明後恢復成存檔的數字。
let rejectedEdit = null;
function restoreInvalidEdit(input, event) {
  const row = activeSession.rows.find(item => item.id === input.closest('[data-row]')?.dataset.row);
  if (input.validity.valid || !row?.confirmed) return false;
  const saved = input.dataset.actual === 'weight' && input.dataset.unit ? displayDumbbell(row.actual, input.dataset.unit) : row.actual[input.dataset.actual];
  input.value = saved ?? '';
  rejectedEdit = { id: row.id, at: event.timeStamp };
  notify('這個數字不能用，已恢復成原本的數字。', true);
  return true;
}
// P357：各組體重欄與頁底「本次體重」是同一個值；正在輸入的欄位不改寫。
function showSessionBodyweight(editing = null) {
  const rows = new Map(activeSession.rows.map(row => [row.id, row]));
  for (const cell of main.querySelectorAll('[data-bodyweight-reference]')) {
    if (cell !== editing) cell.value = rows.get(cell.dataset.bodyweightReference).actual.weight ?? '';
  }
  const total = main.querySelector('[data-session-field="bodyweight"]');
  if (total && total !== editing) total.value = activeSession.bodyweight ?? '';
}
const sameActual = (a, b) => JSON.stringify(a.actual) === JSON.stringify(b.actual);
function refreshEditedRow(input) {
  const element = input.closest('[data-row]');
  const row = activeSession.rows.find(item => item.id === element.dataset.row);
  if (!input.validity.valid || !row) return;
  if (input.dataset.actual === 'weight') {
    const plate = input.closest('.session-heading').querySelector('.plate-toggle');
    if (plate?.dataset.plateRow === row.id) plate.textContent = sessionPlateLabel(row);
  }
  const status = core.rowStatus(row);
  element.classList.toggle('done', status.done);
  element.querySelector('.row-status').textContent = isMainRow(row) && status.done ? statusLabel(row,status) : '';
  element.querySelector('.unmet-badge')?.remove();
  element.querySelector('.set-marks')?.insertAdjacentHTML('beforeend', unmetBadge(row, status));
  const button = element.querySelector('.confirm');
  button.textContent = status.done ? '✓' : '';
  button.setAttribute('aria-label', t(status.done ? '更新這組' : '確認這組'));
  if (row.confirmed && input.dataset.actual !== 'rpe') {
    const records = core.allRecords(state).get(activeSession.id);
    for (const visible of main.querySelectorAll('[data-row]')) {
      const badge = visible.querySelector('.pr-badge');
      if (records?.has(visible.dataset.row)) {
        if (!badge) visible.querySelector('.set-marks').insertAdjacentHTML('afterbegin', prBadge());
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
function resetViewAfterImport(next) {
  closeUndo();
  state = next; stopRestIfSessionRemoved(); savedProfile = next.profile; base = next; behind = saveFailed = false;
  machineDraft.clear(); expandedCards.clear(); chartMetrics.clear();
  activeSession = null; planDraft = null; progressionDraft = undefined; savedPlan = null; selectedPlanDay = 1;
  setSaveStatus('本機已存');
}

// P320：把其他分頁存好的資料換到畫面上，保留正在看的頁面、開著的訓練與未存的課表草稿。
function showLatest(next) {
  closeUndo();
  const before = state, draft = planHasEdits(), plan = planFingerprint(program().days, program().progressionDefaults);
  state = next; savedProfile = next.profile; base = next; behind = saveFailed = false;
  stopRestIfSessionRemoved();
  if (!draft) { dropPlanDraft(); }
  else if (plan !== planFingerprint(program().days, program().progressionDefaults)) draftOutdated = true;
  if (!draft && selectedPlanDay > program().days.length) selectedPlanDay = 1;
  if (exerciseList?.detailId && !exercise(exerciseList.detailId)) exerciseList.detailId = null;
  setSaveStatus('本機已存');
  let redraw = !sameData({ ...before, meta: null }, { ...next, meta: null });
  if (activeSession?.counted) {
    const { id } = activeSession, find = source => source.sessions.find(session => session.id === id);
    if (!find(next)) {
      activeSession = null; redraw = true;
      notify('這場訓練已在另一個分頁刪除或封存。', true);
    } else if (!sameData(find(before), find(next))) loadSavedSession(id);
    else if (tab === 'training') redraw = false;
  }
  if (!redraw) return;
  const top = scroller.scrollTop;
  render();
  scroller.scrollTo({ top, behavior: 'instant' });
}
// 有任何還沒存的輸入就先不換畫面，等離開欄位、儲存或關閉視窗後再試。
function screenReady() {
  if (saveFailed || noteTimer !== null || pendingInputMessage() || document.querySelector('dialog[open]')) return false;
  if (document.activeElement?.matches('textarea, select, input:not([type=checkbox], [type=radio])')) return false;
  return ![...main.querySelectorAll('form:not(#profile-form) :is(input, textarea, select)')].some(input =>
    input.type === 'file' ? input.files.length
      : input.matches('select') ? input.selectedIndex !== Math.max(0, [...input.options].findIndex(option => option.defaultSelected))
      : input.value !== input.defaultValue);
}
let readingOtherTabs = null, readAgain = false;
function readOtherTabs() {
  readAgain = true;
  readingOtherTabs ??= (async () => {
    while (readAgain && store && base) {
      readAgain = false;
      await saveQueue.catch(() => {});
      const version = localEditVersion, latest = await store.load();
      if (version !== localEditVersion) { readAgain = true; continue; }
      if (store.isCurrent(base, latest)) behind = false;
      else if (screenReady()) showLatest(latest);
      else behind = true;
    }
  })().catch(error => notify(error.message, true)).finally(() => { readingOtherTabs = null; });
  return readingOtherTabs;
}
for (const type of ['focusout', 'click', 'close']) {
  document.addEventListener(type, () => setTimeout(() => { if (behind && screenReady()) void readOtherTabs(); }), true);
}

document.addEventListener('keydown', event => {
  if (event.key === 'Tab') document.documentElement.classList.add('keyboard-focus');
}, true);
document.addEventListener('pointerdown', event => {
  document.documentElement.classList.remove('keyboard-focus');
  // Touch can wake the audio output before the later click handler runs.
  if (restTimer.endsAt <= Date.now() && event.target.closest('[data-action="confirm-row"]') && !restAlarm.hasStarted(restTimer.endsAt)) {
    pendingImmediateSound = undefined;
    discardExpiredSound();
  }
}, { capture: true, passive: true });
// P310：記住「過去的訓練」上次是展開或收合。
function historyListOpen() { try { return timerSourceStorage?.getItem('training-notebook-history-list-open') === '1'; } catch { return false; } }
// 選單整張留在看得到的範圍，不捲動也不撐長頁面：先往下、再往上，都放不下就疊在卡片上；比畫面還高時在選單內捲動。
function placeMenu(menu) {
  const list = menu.querySelector('div'), viewport = window.visualViewport;
  const docks = [bottomNav, restBar, main.querySelector('.plan-save')]
    .filter(dock => dock?.offsetHeight && getComputedStyle(dock).position !== 'static');
  const top = visibleTop() + parseFloat(getComputedStyle(list).scrollMarginTop) + 8;
  const limit = Math.min(viewport ? visibleTop() + viewport.height : innerHeight, ...docks.map(dock => dock.getBoundingClientRect().top)) - 8;
  list.style.maxHeight = `${limit - top}px`;
  const height = list.offsetHeight;
  const { top: start, bottom: end } = menu.getBoundingClientRect();
  const above = Math.min(start, limit) - height;
  const place = end >= top && end + height <= limit ? end : above >= top ? above : limit - height;
  list.style.top = `${place - start}px`;
}
// 一次只開一張選單；選單和鍵盤不同時佔畫面。
function openMenu(menu) {
  for (const other of main.querySelectorAll(FLOATING_MENUS_OPEN)) if (other !== menu) other.open = false;
  if (document.activeElement?.matches('input, textarea')) document.activeElement.blur();
  placeMenu(menu);
}
function closeMenu(menu) {
  if (menu.querySelector('div').contains(document.activeElement)) menu.querySelector('summary').focus({ preventScroll: true });
  menu.open = false;
}
// 選單開著時點旁邊只收起選單，不會誤觸底下的按鈕或輸入格；滑動頁面時選單不收。
// iPhone 點空白處不會產生 click，所以用 pointer 事件判斷。底部列與其他選單的按鈕照常作用。
let dismissedMenu = null;
document.addEventListener('pointerdown', event => {
  const menu = main.querySelector(FLOATING_MENUS_OPEN);
  const elsewhere = menu && !menu.contains(event.target) &&
    !event.target.closest('.bottom-nav, .plan-menu > summary, .plan-tools > summary');
  dismissedMenu = elsewhere ? menu : null;
}, { capture: true, passive: true });
document.addEventListener('mousedown', event => { if (dismissedMenu) event.preventDefault(); }, true);
document.addEventListener('pointerup', () => { if (dismissedMenu) closeMenu(dismissedMenu); }, true);
document.addEventListener('pointercancel', () => { dismissedMenu = null; }, true);
document.addEventListener('click', event => {
  // detail 為 0 是鍵盤或輔助工具觸發，不是剛才那一下。
  const swallow = dismissedMenu && event.detail > 0;
  dismissedMenu = null;
  if (swallow) { event.preventDefault(); event.stopImmediatePropagation(); return; }
  const chosen = event.target.closest(`${FLOATING_MENUS_OPEN} > div button`);
  if (chosen) closeMenu(chosen.closest('details'));
}, true);
document.addEventListener('keydown', event => {
  const menu = event.key === 'Escape' && !document.querySelector('dialog[open]') && main.querySelector(FLOATING_MENUS_OPEN);
  if (menu) { closeMenu(menu); menu.querySelector('summary').focus({ preventScroll: true }); }
});
main.addEventListener('toggle', event => {
  if (event.target.matches(FLOATING_MENUS_OPEN)) openMenu(event.target);
  if (event.target.id === 'plan-overview') planOverviewOpen = event.target.open;
  if (event.target.id === 'history-list') { try { timerSourceStorage?.setItem('training-notebook-history-list-open', event.target.open ? '1' : '0'); } catch {} }
  if (tab === 'plan' && event.target.id === 'plan-export' && event.target.open) {
    main.querySelector('#plan-markdown').value = visiblePlanMarkdown();
  }
}, true);

// 貼回 AI 的課表修改：先列出每一項的前後差異，勾選後只改課表草稿，按「儲存課表」才生效。
let replyEntries = [], replyChanges = [];
function describeSets(card, move, group) {
  const rest = effectiveRest(card, move, group);
  const sets = card.sets.filter(set => !set.warmup);
  const list = values => [...new Set(values)].join('／');
  const values = list(sets.map(set => set.value ?? '—'));
  return { sets: `${t('{count} 組', { count: sets.length })} × ${values} ${t(sessionUnits[move.mode])}`,
    weight: move.mode === 'time' || move.weightBasis === 'bodyweight' ? '' : list(sets.map(set => setWeight(move, set) ?? blankWeight(move))),
    rest: rest.grouped ? t('組合') : t('休 {time}', { time: restClock(rest.set) }) };
}
const changedKeys = (now, next) => Object.keys(now).filter(key => now[key] !== next[key]);
function describeChange(change) {
  const { nearest, restIgnored } = change;
  return describeEdit(change) + (restIgnored ? `<small class="near-load">⚠ ${esc(t('此動作在組合內，請改組合的輪間休息'))}</small>` : '') + (nearest ? `<small class="near-load">⚠ ${esc(t('配不出 {weight}，最接近 {nearest}', nearest))}</small>` : '');
}
function describeEdit({ action, status, error, values, move, card, after, group, cardGroup }) {
  if (error) return `<span class="error">${esc(t(error, values))}</span>`;
  if (action === 'remove') return `<em class="removal">${t('移除動作')}</em>`;
  const next = describeSets(after, move, group);
  if (action === 'add') return `<em>${t('新增')} · ${esc([next.sets, next.weight, next.rest].filter(Boolean).join(' · '))}</em>`;
  if (status === 'same') return `<span class="muted">${t('和目前課表相同')}</span>`;
  const now = describeSets(card, move, cardGroup);
  return changedKeys(now, next).map(key => `<span><s>${esc(now[key])}</s> → <em>${esc(next[key])}</em></span>`).join('');
}
function showReplyInput() {
  modalContext = { type: 'plan-reply-input' };
  dialog.innerHTML = `${closeButton()}
    <h2 id="exercise-dialog-title">${t('匯入課表修改')}</h2><form id="plan-reply-input">
    <textarea id="plan-reply" rows="6" aria-labelledby="exercise-dialog-title" placeholder="${t('貼上 AI 回覆的課表修改')}" spellcheck="false">
${esc(replyText)}</textarea>
    <p class="error" role="alert" data-dialog-error hidden></p>
    <button type="submit" class="primary">${t('查看修改')}</button></form>`;
  showDialog(dialog);
}
function showPlanReply() {
  replyEntries = parsePlanReply(replyText);
  if (!replyEntries.length) {
    if (!saysNoChanges(replyText)) throw new Error(t('找不到課表修改。請貼上 AI 回覆裡「【課表修改】」那一段。'));
    replyText = ''; dialog.close(); notify('AI 認為這次不用修改課表。'); return;
  }
  ensureDraft();
  requireCurrentDraft();
  // 自動帶入的升降重先放進草稿，前後差異才和課表頁看到的一致。
  for (const day of planDraft) if (replyEntries.some(entry => entry.day === day.day)) for (const card of day.items) stageAutomaticSuggestion(day.day, card);
  modalContext = { type: 'plan-reply', draft: planDraft };
  renderPlanReply();
  showDialog(dialog);
}
function renderPlanReply(skipped = new Set()) {
  replyChanges = planReplyChanges(replyEntries, { days: planDraft, state, exerciseOf: draftExercise, newId: uid, defaults: progressionDraft });
  dialog.innerHTML = `${closeButton()}
    <h2 id="exercise-dialog-title">${t('確認課表修改')}</h2><form id="plan-reply-form">${replyChanges.map((change, index) => {
      const ready = change.status === 'ready';
      const title = change.move ? displayExerciseName(change.move) : change.name ?? change.line;
      const row = `<label class="reply-change${change.error ? ' failed' : ''}"><input type="checkbox" name="change" value="${index}" ${ready ? skipped.has(index) ? '' : 'checked' : 'disabled'}>
        <span><b>${esc(title)}</b>${change.day ? `<small>${dayName(change.day)}</small>` : ''}${describeChange(change)}</span></label>`;
      if (!change.options?.length) return row;
      return `<div class="reply-choice">${row}<label class="field"><span>${esc(t('「{name}」相近的動作', { name: change.name }))}</span><select name="similar" data-index="${index}"><option value="">${t('請選擇動作')}</option>${change.options.map(move =>
        `<option value="${esc(move.id)}" ${move.id === change.exerciseId ? 'selected' : ''}>${esc(displayExerciseName(move))}</option>`).join('')}</select></label></div>`;
    }).join('')}
      <div class="actions end">${cancelButton()}<button type="submit" class="primary"></button></div></form>`;
  countReplyChanges();
}
// 動作清單沒有同名的，從相近的動作挑一個；其他項的勾選不變。
function chooseSimilar(select) {
  const index = Number(select.dataset.index), scroll = dialog.scrollTop;
  const skipped = new Set([...dialog.querySelectorAll('[name=change]:not(:checked):not(:disabled)')].map(input => Number(input.value)).filter(entry => entry !== index));
  replyEntries[index] = { ...replyEntries[index], exerciseId: select.value || undefined };
  renderPlanReply(skipped);
  dialog.scrollTop = scroll;
  dialog.querySelector(`[name=similar][data-index="${index}"]`)?.focus({ preventScroll: true });
}
// 這一版後來改了什麼，讓同一天的幾版分得出來。
function versionSummary(id, nextId) {
  const [days, nextDays] = [id, nextId].map(key => core.clearedProgram(state.programs.find(entry => entry.id === key)).days);
  const [first, ...others] = planDifferences(days, nextDays, item => core.planExercise(exercise(item.exerciseId), item, state));
  if (!first) return '';
  const { action, card, cardMove, move, after, group, cardGroup } = first, name = move ? displayExerciseName(move) : dayName(first.day);
  let text = { order: t('動作順序'), add: t('新增'), remove: t('移除動作'), name: t('名稱') }[action];
  if (action === 'change') {
    const now = describeSets(card, cardMove, cardGroup), next = describeSets(after, move, group);
    text = changedKeys(now, next).map(key => `${now[key] || '—'} → ${next[key] || '—'}`).join(' · ') || t('其他設定');
  }
  const change = `${name} ${text}`;
  return `<small class="version-change">${esc(others.length ? t('後來改了 {change}，共 {count} 項', { change, count: others.length + 1 }) : t('後來改了 {change}', { change }))}</small>`;
}
// 以前的課表：選一版，看和目前草稿差在哪，再整份放進草稿；按「儲存課表」才生效。
function showPlanVersions() {
  const versions = planVersions(state, archiveBefore(localDate())), active = program();
  const line = ({ date, days, sets, id, nextId }) => `<span><b>${esc(formatDate(date))}</b><small>${esc([dayCount(days), t('{count} 組', { count: sets })].join(' · '))}</small>${nextId ? versionSummary(id, nextId) : ''}</span>`;
  modalContext = { type: 'plan-versions' };
  dialog.innerHTML = `${closeButton()}
    <h2 id="exercise-dialog-title">${t('以前的版本')}${hasPlans(state) ? ` · ${esc(planLabel())}` : ''}</h2><div class="version-list">
    <div class="version-row">${line({ date: active.effectiveDate, days: active.days.length, sets: formalSetCount(active.days) })}<span class="muted">${t('目前')}</span></div>
    ${versions.map(version => `<button type="button" class="version-row" data-action="show-plan-version" data-id="${esc(version.id)}">${line(version)}<span aria-hidden="true">›</span></button>`).join('')}</div>
    ${versions.length ? '' : `<p class="empty">${t('沒有以前的版本')}</p>`}`;
  showDialog(dialog);
}
function describeDifference({ action, card, cardMove, move, after, from, to, group, cardGroup }) {
  if (action === 'order') return `<em>${t('動作順序')}</em>`;
  if (action === 'name') return `<span><s>${esc(from || t('沒有名稱'))}</s> → <em>${esc(to || t('沒有名稱'))}</em></span>`;
  if (action !== 'change') return describeChange({ action, card, move, after, group });
  const now = describeSets(card, cardMove, cardGroup), next = describeSets(after, move, group);
  const lines = changedKeys(now, next).map(key => `<span><s>${esc(now[key] || '—')}</s> → <em>${esc(next[key] || '—')}</em></span>`);
  return lines.join('') || `<em>${t('其他設定')}</em>`;
}
const differenceRow = (day, title, body, error = false) => `<div class="reply-change plain${error ? ' failed' : ''}"><span><b>${esc(title)}</b>${day ? `<small>${dayName(day)}</small>` : ''}${body}</span></div>`;
const differenceLine = change => change.move ? differenceRow(change.day, displayExerciseName(change.move), describeDifference(change)) : differenceRow(null, dayName(change.day), describeDifference(change));
// 訓練日改名，或整天複製到另一天；都只改草稿，按「儲存課表」才生效。
function showDayEditor() {
  ensureDraft();
  requireCurrentDraft();
  const { day, name = '' } = selectedDraftDay(), added = planDraft.length + 1;
  modalContext = { type: 'day-editor', draft: planDraft, day };
  dialog.innerHTML = `${closeButton()}
    <h2 id="exercise-dialog-title">${dayName(day)}</h2><form id="day-name-form"><label class="field"><span>${t('名稱（可留白）')}</span>
      <input name="name" maxlength="${DAY_NAME_LENGTH}" autocomplete="off" value="${esc(name)}"></label>
      <div class="actions end"><button type="submit" class="primary">${t('套用')}</button></div></form>
    <form id="day-copy-form"><label class="field"><span>${t('複製到')}</span><select name="day">${planDraft.filter(entry => entry.day !== day).map(entry =>
      `<option value="${entry.day}">${esc(t('{day}（目前 {count} 個動作）', { day: dayTitle(entry.day, entry.name), count: entry.items.length }))}</option>`).join('')}
      ${added <= 7 ? `<option value="${added}">${t('新增{day}', { day: dayName(added) })}</option>` : ''}</select></label>
      <p class="hint" ${planDraft.length > 1 ? '' : 'hidden'}>${t('會取代那天目前的動作和名稱。')}</p>
      <div class="actions end"><button type="submit">${t('複製')}</button></div></form>`;
  showDialog(dialog);
}
function requireDayEditor() {
  const { type, draft, day } = modalContext;
  if (type !== 'day-editor' || draft !== planDraft) throw new Error(t('資料已變更，請重新核對課表。'));
  return planDraft.findIndex(entry => entry.day === day);
}
// 換掉整個物件而不是改內容，拖曳前順序要跟著搬過去。
function applyDayName(value) {
  const index = requireDayEditor(), previous = planDraft[index], next = renamedDay(previous, value);
  if (orderBeforeDrag.has(previous)) orderBeforeDrag.set(next, orderBeforeDrag.get(previous));
  planDraft[index] = next;
  dialog.close(); closeUndo(); render();
}
function copyDayTo(target) {
  const source = planDraft[requireDayEditor()], draft = planDraft, index = target - 1, replaced = draft[index];
  const copy = copiedDay(source, target, uid), after = JSON.stringify(copy);
  draft[index] = copy;
  selectedPlanDay = target;
  dialog.close(); render(); scroller.scrollTo(0, 0);
  offerUndo('已複製到{day}', () => {
    if (planDraft !== draft || draft[index] !== copy || JSON.stringify(copy) !== after || !replaced && draft.length !== target) return false;
    if (replaced) draft[index] = replaced; else draft.pop();
    tab = 'plan'; exerciseList = null; settingsPage = null; selectedPlanDay = source.day;
    render();
  }, { day: dayName(target) });
}
// 整份課表一次少一組或乘上百分比；先列差異，放進草稿後照常儲存。
function showPlanAdjust() {
  ensureDraft();
  requireCurrentDraft();
  // 自動帶入的升降重先放進草稿，前後差異才和課表頁看到的一致。
  for (const day of planDraft) for (const card of day.items) stageAutomaticSuggestion(day.day, card);
  modalContext = { type: 'plan-adjust', draft: planDraft, days: null };
  dialog.innerHTML = `${closeButton()}
    <h2 id="exercise-dialog-title">${t('整份調整')}</h2><form id="plan-adjust-form">
      <label class="adjust-choice"><input type="radio" name="type" value="sets" checked><span>${t('每個動作少 1 組')}</span></label>
      <label class="adjust-choice"><input type="radio" name="type" value="weight"><span>${t('重量乘上')}</span><input name="percent" type="number" inputmode="numeric" min="10" max="200" step="1" aria-label="${t('重量百分比')}"><span>%</span></label>
      <div id="adjust-changes" class="adjust-changes"></div>
      <div class="actions end"><button type="submit" class="primary">${t('放進課表草稿')}</button></div></form>`;
  showDialog(dialog);
  previewPlanAdjust(dialog.querySelector('form'));
}
function previewPlanAdjust(form) {
  const type = form.elements.type.value, percent = Number(form.elements.percent.value), ready = type === 'sets' || validPercent(percent);
  const days = ready ? adjustedDays(planDraft, { type, percent }, { state, exerciseOf: draftExercise, defaults: progressionDraft }) : null;
  const changes = days ? planDifferences(planDraft, days, draftMove) : [];
  modalContext.days = changes.length ? days : null;
  form.elements.percent.required = type === 'weight';
  const empty = type === 'weight' && !hasScalableWeight(planDraft, { state, exerciseOf: draftExercise }) ? '課表還沒填可以調整的重量。輔助與徒手動作不會調整。'
    : ready || percent === 100 ? '和目前課表相同' : '請填 10–200 的整數';
  form.querySelector('#adjust-changes').innerHTML = changes.map((change, index) => (change.day === changes[index - 1]?.day ? '' : `<h3>${dayName(change.day)}</h3>`) + differenceRow(null, displayExerciseName(change.move), describeDifference(change))).join('') || `<p class="empty">${t(empty)}</p>`;
  form.querySelector('[type=submit]').hidden = !changes.length;
}
function showPlanVersion(id) {
  ensureDraft();
  requireCurrentDraft();
  const version = state.programs.find(entry => entry.id === id);
  const { days, failed } = restoredDays(state, id, planDraft, localDate());
  const changes = planDifferences(planDraft, days, draftMove);
  modalContext = { type: 'plan-version', draft: planDraft, days };
  const lines = [
    ...(planDraft.length === days.length ? [] : [differenceRow(null, t('每週訓練天數'), `<span><s>${dayCount(planDraft.length)}</s> → <em>${dayCount(days.length)}</em></span>`)]),
    ...failed.map(({ day, move }) => differenceRow(day, displayExerciseName(move), `<span class="error">${t('器材設定已改版，無法還原')}</span>`, true)),
    ...changes.map(differenceLine),
  ];
  dialog.innerHTML = `${closeButton()}
    <p class="hint">${t('以前的版本')}</p><h2 id="exercise-dialog-title">${esc(t('改回 {date} 的課表', { date: shortDate(version.effectiveDate) }))}</h2>
    ${lines.join('') || `<p class="empty">${t('和目前課表相同')}</p>`}
    <div class="actions end"><button type="button" data-action="plan-versions">${t('返回')}</button>${changes.length || planDraft.length !== days.length ? `<button type="button" class="primary" data-action="restore-plan-version">${t('放進課表草稿')}</button>` : ''}</div>`;
  dialog.scrollTop = 0;
}
function restorePlanVersion() {
  const { draft, days } = modalContext;
  if (draft !== planDraft) throw new Error(t('資料已變更，請重新核對課表。'));
  planDraft = days;
  claims.claim('undo', state.profile);
  selectedPlanDay = Math.min(selectedPlanDay, planDraft.length);
  dialog.close(); closeUndo();
  render(); scroller.scrollTo(0, 0);
  notify('已放進課表草稿，按「儲存課表」後生效。');
}
function countReplyChanges() {
  const form = dialog.querySelector('#plan-reply-form'), count = form.querySelectorAll('[name=change]:checked').length;
  const submit = form.querySelector('[type=submit]');
  submit.textContent = t('套用 {count} 項', { count });
  submit.hidden = !count;
}
function applyPlanReply(form) {
  if (modalContext.draft !== planDraft) throw new Error(t('資料已變更，請重新核對課表。'));
  const chosen = [...form.querySelectorAll('[name=change]:checked')].map(input => replyChanges[Number(input.value)]);
  if (!chosen.length) return;
  for (const { day: number, action, card, after } of chosen) {
    const day = planDraft.find(entry => entry.day === number);
    const orders = [day.items, orderBeforeDrag.get(day)].filter(Boolean);
    if (action === 'add') orders.forEach((items, index) => items.push(index ? { ...card } : card));
    else if (action === 'remove') for (const items of orders) removeGroupMember(items, items.findIndex(item => item.id === card.id), true);
    else {
      card.sets = after.sets;
      if (after.restSeconds === undefined) delete card.restSeconds; else card.restSeconds = after.restSeconds;
      expandedCards.add(card.id);
    }
    if (action === 'add') expandedCards.add(card.id);
  }
  replyEntries = []; replyChanges = [];
  selectedPlanDay = Math.min(...chosen.map(change => change.day));
  dialog.close();
  replyText = '';
  render(); scroller.scrollTo(0, 0);
  notify('已放進課表草稿，按「儲存課表」後生效。');
}

async function copyText(text, message) {
  try { await navigator.clipboard.writeText(text); notify(message); claims.claim('ai', state.profile); }
  catch { notify('無法自動複製，請再按一次。', true); }
}
const FLASH_MS = 2000;
let flashTimer;
function flash(message) {
  const box = document.querySelector('#flash');
  clearTimeout(flashTimer);
  box.textContent = t(message); box.hidden = false;
  flashTimer = setTimeout(() => { box.hidden = true; }, FLASH_MS);
}
async function copyExport(plan) {
  const output = main.querySelector(plan ? '#plan-markdown' : '#weekly-markdown');
  output.value = plan ? visiblePlanMarkdown() : weeklyMarkdown();
  try {
    await navigator.clipboard.writeText(output.value);
    if (plan) notify('課表已複製。'); else flash('已複製目前完成的訓練資料');
    claims.claim('ai', state.profile);
  } catch {
    const preview = output.closest('details');
    preview.hidden = false; preview.open = true;
    output.focus();
    output.select();
    output.setSelectionRange(0, output.value.length);
    notify('無法自動複製，已選取下方純文字，請長按或使用複製快捷鍵。');
  }
}

document.addEventListener('click', async event => {
  const button = event.target.closest('button, [data-action="chart-point"]'); if (!button || !state) return;
  try {
    if (button.dataset.action === 'cloud-sync' && profileHasEdits()) { notify('請先儲存這一頁'); return; }
    // 從三選一登入時先收起彈窗，不算已選過；帳號裡沒有課表的人回來仍會再問。
    if (button.dataset.action === 'cloud-google' && dialog.contains(button)) { modalContext = null; dialog.close(); }
    if (button.dataset.action === 'cloud-google' && pendingInputMessage()) {
      notify('請先儲存目前的修改，再用 Google 登入。', true); return;
    }
    if (button.dataset.action === 'cloud-google') rememberLoginPage(Boolean(button.closest('#home-login')));
    if (button.dataset.action?.startsWith('cloud-')) { await cloudUI.handleClick(button); return; }
    if (button.dataset.tab) { if (!mayLeaveSettings()) return; reportDate = null; replyText = ''; settingsPage = null; tab = button.dataset.tab; exerciseList = null; render(); if (tab === 'plan') askPlanChoice(); return; }
    const action = button.dataset.action, id = button.dataset.id;
    if (button.dataset.progressionPath) {
      if (button.getAttribute('aria-pressed') !== 'true') selectProgressionPath(button.form, button.dataset.progressionPath);
      return;
    }
    if (action === 'choose-plan') { showPlans(); return; }
    if (action === 'new-plan') { showPlanName(); return; }
    if (action === 'pick-template') {
      if (modalContext.type === 'plan-templates') await changePlans(source => startWithTemplate(source, id, localDate()), '已選好課表');
      else if (planEditsDropped()) await changePlans(source => addTemplatePlan(source, id, localDate()), '已加入，正在使用這一份。');
      return;
    }
    if (action === 'edit-plan-name') { showPlanName(id); return; }
    if (action === 'switch-plan') {
      if (planEditsDropped()) await changePlans(source => switchPlan(source, id, localDate()), '已切換課表');
      return;
    }
    if (action === 'remove-plan') {
      const next = planAfterRemoval(state, id), inUse = id === activePlanId(state);
      if (inUse && !planEditsDropped()) return;
      const question = t('要刪除「{name}」這份課表嗎？過去的訓練紀錄會保留。', { name: planNameOf(id) });
      if (confirm(inUse ? question + '\n' + t('刪除後改用「{name}」。', { name: planLabel(next) }) : question)) {
        await changePlans(source => removePlan(source, id, localDate()), '已刪除這份課表');
      }
      return;
    }
    if (action === 'target-basis') { selectTargetBasis(button.dataset.basis); return; }
    if (action === 'edit-target') { showTarget(id, Number(button.dataset.series)); return; }
    if (action === 'remove-target') { await saveTargets((targets, exerciseId, { lines, all, shown }) => removeTarget(targets, exerciseId, lines, targetStatus(targets[exerciseId], lines, all, shown).active)); return; }
    if (action === 'remove-past-target') {
      const target = modalContext.past[Number(button.dataset.index)];
      if (confirm(t('要刪除已達成的目標「{target}」嗎？訓練紀錄會保留。', { target: targetText(target, t) }))) {
        await saveTargets((targets, exerciseId, { lines }) => removeTarget(targets, exerciseId, lines, target));
      }
      return;
    }
    if (action === 'chart-metric') {
      chartMetrics.set(id,button.dataset.metric);main.querySelector('.history-charts').innerHTML=historyChartCards();showLatestPoints();
      main.querySelector(`[data-action=chart-metric][data-id="${CSS.escape(id)}"][aria-pressed=true]`)?.focus({preventScroll:true});return;
    }
    if (action === 'card-measure') {
      if (!(button.dataset.scope === 'plan' ? validPlan() : valid(main,invalidSessionFields))) return;
      showMeasure(id,button.dataset.scope,button.dataset.measure); return;
    }
    if (action === 'select-measure') {
      if (dialog.inert) return;
      dialog.inert=true;
      try { await selectMeasure(button.dataset.value); } finally {dialog.inert=false;}
      return;
    }
    if (action === 'measure-once') {
      if (dialog.inert) return;
      dialog.inert=true; modalContext.once = true;
      try { await selectMeasure(button.dataset.value); } finally {dialog.inert=false;}
      return;
    }
    if (action === 'open-unit-fix') { showUnitFix(modalContext.move, button.dataset.value); return; }
    if (action === 'unit-fix-direction') {
      showUnitFix(modalContext.move, button.dataset.value);
      dialog.querySelector(`[data-action=unit-fix-direction][data-value=${button.dataset.value}]`).focus(); return;
    }
    if (action === 'session-unit-fix') { openUnitFix(sessionItemExercise(modalContext.itemId)); return; }
    if (action === 'plan-unit-fix') { openUnitFix(draftMove(draftItem(id))); return; }
    if (action === 'rpe-help') {
      dialog.innerHTML = `<h2 id="exercise-dialog-title">${t('什麼是 RPE？')}</h2>${[10,9,8,7,6].map(n => `<p class="rpe-level"><b>RPE ${n}</b> ${n === 10 ? t('已無法再做') : t('還能做 {count} 次',{count:10-n})}</p>`).join('')}<p class="hint">${t('可留白或填半分。點組號可標記或取消失敗。')}</p><p class="hint">${t('步數、秒數與距離型動作，填寫主觀吃力程度。')}</p><button class="primary" data-action="close-dialog">${t('知道了')}</button>`;
      showDialog(dialog);return;
    }
    if (action === 'keep-awake') {
      void keepAwake.set(!keepAwake.enabled());
      button.setAttribute('aria-checked', String(keepAwake.enabled()));
      return;
    }
    if (action === 'set-theme' || action === 'toggle-theme') {
      setDark(action === 'set-theme' ? button.dataset.themeValue === 'dark' : !isDark());
      if (isDark()) claims.claim('dark', state.profile);
      return;
    }
    if (action === 'achievement') { showGrowthDialog(action, achievementDialog(achievements(), id)); return; }
    if (action === 'growth-history') { tab = 'history'; render(); scroller.scrollTo(0, 0); return; }
    if (action === 'growth-lifts') { showGrowthDialog(action, liftsDialog(strengthModel(state))); return; }
    if (action === 'growth-mode') { showGrowthDialog(action, modeDialog()); return; }
    if (action === 'growth-body') { showGrowthDialog(action, bodyDialog(state.profile.sex, strengthModel(state).bodyweight)); return; }
    if (action === 'growth-ranks') { showGrowthDialog(action, ranksDialog(strengthModel(state))); return; }
    if (action === 'growth-machine') { await saveGrowth({ profilePatch: { growthMode: 'machine' } }); return; }
    // 課表由使用者自己選，不自動換掉現在這一份。
    if (action === 'growth-barbell') { if (await saveGrowth({ profilePatch: { growthMode: 'barbell' } })) showPlans(); return; }
    if (action === 'open-home-guide') { homeGuide.open(); return; }
    if (action === 'set-language') { setLanguage(button.dataset.lang); return; }
    if (action === 'preview-rest-sound') {
      const sound = button.form.elements.restSound.value;
      const context = await prepareRestTone();
      if (!button.isConnected || document.hidden || button.form.elements.restSound.value !== sound) return;
      if (context?.state !== 'running') { notify('無法播放音效，請再按一次試聽。', true); return; }
      stopSoundPreview?.();
      stopSoundPreview = playRestBell(context, sound);
      return;
    }
    if (action === 'open-setting' || action === 'close-setting') {
      if (!mayLeaveSettings()) return;
      const closingLibrary = action === 'close-setting' && settingsPage === 'exercises';
      settingsPage = action === 'close-setting' ? null : button.dataset.section;
      if (settingsPage === 'exercises') startExerciseList();
      if (closingLibrary) exerciseList = null;
      if (settingsPage === 'backups') await loadBackups();
      render(); scroller.scrollTo(0, 0);
      if (closingLibrary) main.querySelector('[data-section=exercises]').focus({ preventScroll: true });
      return;
    }
    if (action === 'extend-rest') {
      const previous = restTimer.endsAt;
      const timer = restTimer.add30();
      if (timer && !timer.finished) {
        prepareRestTone();
        const owner = cloudApi.getSession()?.user.id;
        if (restTimer.pushOwner === undefined || restTimer.pushOwner === owner) {
          void prepareRestPush(restTimer.pushOwner, true);
          void restPush.schedule(timer.endsAt, previous);
        }
      }
      refreshRest(); return;
    }
    if (action === 'skip-rest') { skipRest(); return; }
    if (action === 'open-plates') {
      if (unknownBarWeight(sessionItemExercise(id), state) || !valid(main, invalidSessionFields)) return;
      const card = button.closest('.session-heading');
      const weight = card.querySelector(`[data-row="${CSS.escape(button.dataset.plateRow)}"] [data-actual="weight"]`);
      plateDialog.dataset.itemId = id;
      const equipment = sessionEquipment(sessionItemExercise(id), id);
      plateDialog.querySelector('[data-zone-field]').innerHTML = equipment ? equipmentZoneField(equipment) : '';
      plateDialog.querySelector('[name=plateTarget]').value = weight?.value ?? '';
      renderPlateResult(); showDialog(plateDialog); claims.claim('plates', state.profile); return;
    }
    if (action === 'open-dumbbell') {
      const scope = button.dataset.scope;
      if (!(scope === 'plan' ? validPlan() : valid(main,invalidSessionFields))) return;
      Object.assign(dumbbellDialog.dataset,{scope, rowId:id, itemId:scope === 'plan' ? button.closest('[data-item]').dataset.item : button.closest('[data-item-id]').dataset.itemId});
      renderDumbbellPicker(); showDialog(dumbbellDialog);return;
    }
    if (action === 'close-dumbbell') { dumbbellDialog.close(); return; }
    if (action === 'manual-dumbbell' || action === 'new-stock-weight') {
      const form = dumbbellDialog.querySelector('[data-stock-entry]'), {unit} = stockContext();
      form.hidden=false;form.dataset.add = String(action === 'new-stock-weight');
      form.elements.weight.value='';form.elements.weight.min = action === 'new-stock-weight' ? '0.000001' : '0';
      form.querySelector('[data-unit-label]').textContent = t('重量')+' '+unit;
      form.elements.weight.focus();return;
    }
    if (action === 'choose-dumbbell') {
      if (dumbbellDialog.inert) return;
      dumbbellDialog.inert=true;
      try { await chooseStockWeight(Number(button.dataset.weight)); } finally {dumbbellDialog.inert=false;}
      return;
    }
    if (action === 'toggle-weight') {
      if (!valid(main, invalidSessionFields)) return;
      weightColumns.set(id, button.getAttribute('aria-expanded') !== 'true');
      render();
      main.querySelector(`[data-action="toggle-weight"][data-id="${CSS.escape(id)}"]`).focus({ preventScroll: true });
      return;
    }
    if (action === 'remove-session-set') {
      await applySessionEdit(core.removeExtraSet(activeSession, id));
      render(); return;
    }
    if (action === 'add-session-set') {
      if (!valid(main, invalidSessionFields)) return;
      await applySessionEdit(core.addSetToItem(activeSession, id, state));
      render(); return;
    }
    if (action === 'close-plates') { plateDialog.close(); return; }
    if (action === 'add-plate') {
      const inventory = main.querySelector('#plate-inventory');
      inventory.insertAdjacentHTML('beforeend', plateFields({ weight: null, pairs: 1 }));
      inventory.lastElementChild.querySelector('input').focus();
    }
    if (action === 'remove-plate') button.closest('[data-plate]').remove();
    if (action === 'add-dumbbell' || action === 'add-kettlebell') addStockInput(button.closest('[data-stock-kind]'));
    if (action === 'remove-dumbbell' || action === 'remove-kettlebell') button.remove();
    if (action === 'chart-point') { showChartPoint(button); return; }
    if (action === 'ask-delete-point') { askDeletePoint(); return; }
    if (action === 'delete-point') { await deletePoint(); return; }
    if (action === 'close-chart') { document.querySelector('#chart-point-dialog').close(); return; }
    if (action === 'go-plan') { selectedPlanDay = Number(main.querySelector('#start-form [name=day]')?.value) || core.nextDay(state); tab = 'plan'; render(); askPlanChoice(); }
    if (action === 'choose-plan-exercise') {
      startExerciseList(true);
      render(); scroller.scrollTo(0, 0);
    }
    if (action === 'pick-exercise') addPlanItem(exercise(id));
    if (action === 'exercise-detail') {
      exerciseList.detailId = id;
      render();
      main.focus({ preventScroll: true });
      scroller.scrollTo(0, 0);
    }
    if (action === 'back-to-exercises') {
      const previousId = exerciseList.detailId;
      exerciseList.detailId = null;
      render();
      const previousButton = main.querySelector(`[data-action="exercise-detail"][data-id="${CSS.escape(previousId)}"]`);
      (previousButton ?? main.querySelector('#exercise-search')).focus();
    }
    if (action === 'create-plan-exercise') await addByName(exerciseSearch, { type: 'plan' });
    if (action === 'close-exercises') { exerciseList = null; render(); }
    if (action === 'expand-card') {
      const card = button.closest('[data-item]');
      if (expandedCards.has(id)) expandedCards.delete(id); else expandedCards.add(id);
      card.classList.toggle('expanded',expandedCards.has(id));
      for (const toggle of card.querySelectorAll('[data-action=expand-card]')) toggle.setAttribute('aria-expanded',String(expandedCards.has(id)));
      card.querySelector('.plan-card-body').hidden = !expandedCards.has(id);
      fitPlanSuggestionTitles(card); return;
    }
    if (action === 'select-plan-day') { selectedPlanDay = Number(button.dataset.day); render(); }
    if (action === 'undo-auto-progression') {
      undoAutomaticSuggestion(draftItem(id), true);
      render(); return;
    }
    if (['progression-item', 'progression-defaults', 'progression-preview', 'progression-preferences'].includes(action)) {
      if (!validPlan()) return;
      ensureDraft();
      const item = action === 'progression-defaults' ? null : draftItem(id);
      if (button.closest('details')) button.closest('details').open = false;
      if (action === 'progression-preferences') showProgressionPreferences(selectedPlanDay, item);
      else if (action === 'progression-preview') showProgressionPreview(selectedPlanDay, id);
      else {
        modalContext = { type: 'progression-rule', item };
        const move = item ? core.planExercise(exercise(item.exerciseId), item, state) : null;
        dialog.innerHTML = ruleEditor(progressionDraft, item, esc(displayExerciseName(move)), move, tab === 'profile', state);
        if (item) dialog.querySelector('h2').insertAdjacentHTML('afterend', ruleNotes(selectedPlanDay, item));
        showDialog(dialog);
      }
      return;
    }
    if (action === 'inherit-progression') {
      for (const input of button.form.querySelectorAll('[data-rule-field]:enabled')) input.value = '';
      button.form.querySelector('[data-dialog-error]').hidden = true;
      return;
    }
    if (action === 'skip-suggestion') { await skipSuggestion(); return; }
    if (action === 'mute-load-prompt') { await applyProgressionPreview(button.form, true); return; }
    if (action === 'convert-card-equipment' && validPlan()) {
      showCardEquipment(draftCard(button));
      return;
    }
    if (action === 'plan-weight-basis' && validPlan()) {
      const item = draftCard(button);
      const basis = button.dataset.basis, original = exercise(item.exerciseId);
      if (basis === (item.weightBasis ?? defaultPlanEquipment(original))) { button.closest('details').open = false; return; }
      if (item.sets.some(set => !set.warmup && set.weight < 0)) throw new Error(t('請先調整目前課表中的負數目標重量，再變更記錄方式或重量口徑'));
      if (basis === 'assisted') { showAssistanceTarget(item); return; }
      if (basis === 'machine' && newCardEquipment(original, state).loadEquipment) { showCardEquipment(item); return; }
      const isLegacy = !Object.hasOwn(core.planEquipmentChoices(original, item, state), item.weightBasis ?? original.weightBasis);
      if ((isLegacy || item.sets.some(set => !set.warmup && set.weight != null)) && !confirm(t('更換記法後，請重新填寫正式組重量。原有熱身組會保留。要套用嗎？'))) return;
      const patch = {};
      if (basis === 'weighted') patch.externalUnit = original.externalUnit ?? 'kg';
      changePlanEquipment(item, basis, patch);
      return;
    }
    if (action === 'add-set') { draftItem(id).sets.push(blankPlanSet()); render(); }
    if (action === 'link-next' || action === 'unlink-card') {
      const [current, previous] = editableItemOrders();
      const following = current[current.findIndex(item => item.id === id) + 1];
      for (const items of [current, previous].filter(Boolean)) {
        const index = items.findIndex(item => item.id === id);
        if (index < 0) continue;
        const next = items[index + 1];
        if (action === 'unlink-card') removeGroupMember(items, index);
        else if (next && next.id === following?.id) linkNext(items, index, following.restSeconds ?? exercise(following.exerciseId).restSeconds);
      }
      render(); return;
    }
    if (action === 'plan-drops' || action === 'edit-group-rest') {
      const item = draftItem(id);
      if (action === 'plan-drops') showPlanDrops(item);
      else showPlanRestDialog(item, item[button.dataset.key], button.dataset.key);
      return;
    }
    if (action === 'plan-rest-edit' || action === 'plan-side-edit') {
      const item = draftCard(button);
      const side = action === 'plan-side-edit';
      showPlanRestDialog(item, side ? item.sideRestSeconds ?? 0 : item.restSeconds ?? exercise(item.exerciseId).restSeconds, side ? 'sideRestSeconds' : 'restSeconds');
      return;
    }
    if (action === 'select-plan-rest') {
      const input = button.form.elements[modalContext.key];
      input.value = button.dataset.seconds;
      input.dispatchEvent(new Event('input', {bubbles:true}));
      return;
    }
    if (action === 'remove-set') removeFromPlan('已刪除這一組', () => {
      const item = draftItem(button.dataset.itemId);
      item.sets = item.sets.filter(set => set.id !== id);
    });
    if (action === 'remove-item') removeFromPlan('已移除這個動作', orders => {
      for (const items of orders) removeGroupMember(items, items.findIndex(item => item.id === id), true);
    });
    if (action === 'discard-plan') {
      if (!planHasEdits()) { notify('課表沒有未儲存的修改。'); return; }
      if (!confirm(t('要放棄課表所有未儲存的修改嗎？'))) return;
      dropPlanDraft(); closeUndo();
      ensureDraft();
      selectedPlanDay = Math.min(selectedPlanDay, planDraft.length);
      render(); notify('已放棄未儲存的修改');
    }
    if (action === 'undo-removal') {
      const restore = undoRemoval;
      closeUndo();
      if (restore) notify(await restore() === false ? '內容已再改過，沒有復原。' : '已復原');
    }
    if (action === 'move-item') {
      for (const items of editableItemOrders()) {
        const from = items.findIndex(item => item.id === id);
        moveGroupMember(items, from, from + Number(button.dataset.direction));
      }
      render();
    }
    if (action === 'save-plan') {
      if (button.disabled || !validPlan()) return;
      for (const day of planDraft) for (const card of day.items) {
        const pending = automaticDrafts.get(card);
        if (pending && !pending.undone && pending.stamp !== previewStamp(savedProgressionPreview(day.day, card.id))) {
          undoAutomaticSuggestion(card); render(); notify('資料已變更，請重新核對課表。', true); return;
        }
      }
      requireCurrentDraft();
      const previous = state;
      let source = state;
      for (const [id,patch] of machineDraft) source = core.updateExercise(source,id,patch,planDraft);
      const next = core.saveProgramDraft(source, planDraft, localDate(), progressionDraft);
      for (const day of core.currentProgram(next).days) for (const item of day.items) {
        if (machineDraft.has(item.exerciseId) && item.progression && !item.loadEquipment && ['machine','assisted'].includes(item.weightBasis ?? exercise(item.exerciseId).weightBasis)) item.progressionSince = next.currentProgramId;
      }
      const shell = main.closest('.app-shell');
      button.disabled = true;
      shell.inert = true;
      try {
        const profilePatch = rolesPatch(previous, next);
        const saving = persist(next, { expectedState: previous, profilePatch }), version = localEditVersion;
        try { await saving; }
        catch (error) {
          if (version === localEditVersion) state = previous;
          if (error.code === 'STALE_DOCUMENT') { await refreshConflictedPlan(); return; }
          throw error;
        }
        machineDraft.clear(); planDraft = null; ensureDraft(); closeUndo();
        notify('已儲存'); render(); showSaved(main.querySelector('[data-action="save-plan"]'));
      } finally { shell.inert = false; button.disabled = false; }
    }
    if (action === 'edit-exercise') showExerciseDialog(exercise(id), { type: 'edit', id });
    if (action === 'plan-exercise-settings' && validPlan()) {
      button.closest('details').open = false;
      showExerciseDialog(exercise(id), { type: 'edit', id });
    }
    if (action === 'delete-exercise') {
      const next = core.deleteExercise(state, id, { planDraft, activeSession });
      button.disabled = true;
      try { await persistExerciseList(next); }
      catch (error) {
        button.disabled = false;
        throw error;
      }
      if (exerciseList?.detailId === id) exerciseList.detailId = null;
      dialog.close(); render();
    }
    if (action === 'session-options' || action === 'edit-rest' || action === 'edit-side-rest') {
      if (!valid(main, invalidSessionFields)) return;
      showSessionOptions(id,action === 'session-options' ? 'main' : 'rest');
      if (action === 'edit-rest') dialog.querySelector('[name="restSeconds"]').focus();
      if (action === 'edit-side-rest') dialog.querySelector('[name="sideRestSeconds"]').focus();
    }
    if (action === 'adjust-seconds') {
      const field=button.form.elements[button.dataset.key]; field.value=Math.max(0,Math.min(Number.MAX_SAFE_INTEGER,Number(field.value)+Number(button.dataset.delta))); return;
    }
    if (action === 'advanced-page') {showSessionOptions(modalContext.itemId,button.dataset.page);return;}
    if (action === 'swap-exercise' || action === 'revert-swap') {
      if (dialog.inert) return;
      dialog.inert = true;
      try {
        if (action === 'swap-exercise') {
          const next = core.swapExercise(activeSession, modalContext.itemId, exercise(id), state);
          const swapId = next.rows.findLast(row => isSwapped(row) && !activeSession.rows.some(entry => entry.id === row.id))?.itemId;
          if (!swapId) return;
          next.rows = fillFromPrevious(next.rows, swapId);
          await applySessionEdit(next);
          dialog.close(); render();
          main.querySelector(`[data-item-id="${CSS.escape(swapId)}"]`)?.scrollIntoView({ block: 'center', behavior: 'instant' });
        } else { await applySessionEdit(core.revertSwap(activeSession, id)); render(); }
      } finally { dialog.inert = false; }
      return;
    }
    if (action === 'advanced-plan') {
      const key=modalContext.itemId; ensureDraft();
      const day=planDraft.find(day=>day.items.some(item=>item.id===key));
      if (!day) return;
      selectedPlanDay=day.day; expandedCards.add(key); tab='plan'; exerciseList=null; dialog.close();render();
      main.querySelector(`[data-item="${CSS.escape(key)}"]`)?.focus(); return;
    }
    if (action === 'session-link' || action === 'session-unlink') {
      if (dialog.inert) return;
      dialog.inert=true;
      const key=modalContext.itemId;
      try {await applySessionEdit(editSessionGroup(activeSession,key,action==='session-link' ? 'link' : 'unlink'));render();showSessionOptions(key,'group');}
      finally {dialog.inert=false;} return;
    }
    if (action === 'append-drop') {
      const sessionId = activeSession.id, endsAt = restTimer.endsAt;
      if (dialog.inert || latestDropParent(activeSession, modalContext.itemId)?.id !== id) return;
      dialog.inert = true;
      try {
        const next = core.appendDrop(activeSession, id);
        next.rows = fillDropsFromPrevious(next, dropsOf(next.rows, id).at(-1).id);
        await applySessionEdit(next);
        if (restTimer.owns(sessionId, id, endsAt)) skipRest();
        dialog.close(); render();
        if (activeSession?.id === sessionId) revealWorkoutRow(dropsOf(next.rows, id).at(-1).id);
      } finally { dialog.inert = false; }
      return;
    }
    if (action === 'skip-drops') {
      const session = activeSession, parent = session.rows.find(row => row.id === id);
      const rows = session.rows.filter(row => row.dropOf !== id || core.rowStatus(row).done);
      const position = restAfterRow({ ...session, rows }, rows.findLast(row => row.dropOf === id) ?? parent);
      restedParents.add(id);
      if (position) {
        const pushOwner = cloudApi.getSession()?.user.id;
        const soundReady = position.seconds > 0 || position.kind === 'set' ? prepareRestTone() : null;
        if (position.seconds > 0) void prepareRestPush(pushOwner, true);
        startRestAfterSave({ confirmedAt: new Date().toISOString() }, session.id, position, soundReady, pushOwner);
      }
      render();
      if (position) revealWorkoutRow(position.nextRowId);
      return;
    }
    if (action === 'edit-rack' || action === 'edit-set-rack') {
      if (!valid(main, invalidSessionFields)) return;
      const perSet = action === 'edit-set-rack';
      const position = perSet ? core.rowRackPosition(activeSession, activeSession.rows.find(row => row.id === id)) : core.rackPosition(activeSession, id);
      modalContext = { type: action, id };
      const title = perSet ? t('第 {set} 組槓位', { set: button.dataset.setLabel })
        : t(core.supportsSetRack(sessionItemExercise(id), state) ? '整張卡的預設架位' : '記錄架位');
      dialog.innerHTML = `<h2 id="exercise-dialog-title">${esc(title)}</h2>
        <form id="rack-form" class="stack">${field(perSet ? '槓位（孔）' : '架位', 'rack', position, `type="number" inputmode="numeric" min="0" max="${Number.MAX_SAFE_INTEGER}" step="1"`)}
          <p class="error" data-dialog-error role="alert" hidden></p>
          <div class="actions end">${cancelButton()}<button type="submit" class="primary">${t('儲存')}</button></div></form>`;
      showDialog(dialog);
      dialog.querySelector('[name=rack]').select();
    }
    if (action === 'close-dialog' && !dialogBusy()) dialog.close();
    if (action === 'open-session') openSavedSession(id);
    if (action === 'use-previous-all') {
      if (!valid(main, invalidSessionFields)) return;
      activeSession.rows = fillFromPrevious(activeSession.rows, id);
      await saveActive();
      render();
    }
    if (action === 'use-previous' || action === 'toggle-failed') {
      const index = activeSession.rows.findIndex(row => row.id === id);
      const row = activeSession.rows[index];
      if (action === 'use-previous') {
        const previous = core.previousExercise(state.sessions, activeSession, row.exercise)?.byRowId.get(id);
        if (!previous) return;
        activeSession.rows[index] = core.updateRow(row, previousActual(row, previous), false);
      } else {
        activeSession.rows[index] = { ...row, failed: !row.failed };
        if (row.confirmed) editedRows.add(id);
      }
      await saveActive();
      render();
    }
    if (action === 'confirm-row') {
      // 剛把錯誤的數字恢復成原值時，同一下點擊不能算成取消。
      if (rejectedEdit?.id === id && event.timeStamp - rejectedEdit.at < repeatTapMs) { rejectedEdit = null; return; }
      const element = button.closest('[data-row]'); if (!valid(element) || !acceptUnusualBodyweight()) return;
      const sessionId = activeSession.id;
      const row = activeSession.rows.find(item => item.id === id);
      const updated = core.updateRow(row, readRowActual(element, row), true);
      const wasDone = core.rowStatus(row).done, repeated = lastTick?.id === id && event.timeStamp - lastTick.at < repeatTapMs;
      const edited = editedRows.delete(id), undo = wasDone && !edited && sameActual(row, updated);
      // 連點只算第一下，避免剛勾好又取消、剛取消又勾回。
      if (repeated && (undo || lastTick.undo)) { lastTick.at = event.timeStamp; return; }
      lastTick = { id, at: event.timeStamp, undo };
      if (undo) {
        await applySessionEdit({ ...activeSession, rows: activeSession.rows.map(item => item.id === id ? core.unconfirmRow(row, activeSession.ended) : item) });
        if (restTimer.owns(sessionId, row.dropOf ?? id, restTimer.endsAt)) skipRest();
        render(); return;
      }
      if (!acceptUnusualWeight(updated)) {
        if (wasDone) {
          await applySessionEdit({ ...activeSession, rows: activeSession.rows.map(item => item.id === id ? core.unconfirmRow(updated, activeSession.ended) : item) });
          render();
        }
        return;
      }
      const beginRest = firstEffectiveConfirmation(row, updated);
      const next = { ...activeSession, rows: carryWeight(activeSession.rows.map(item => item.id === id ? updated : item), updated) };
      const position = beginRest ? restAfterRow(next, updated) : null;
      const soundReady = position && (position.seconds > 0 || position.kind === 'set') ? prepareRestTone() : null;
      const pushOwner = cloudApi.getSession()?.user.id;
      if (position?.seconds > 0 && !position.preserveRest) void prepareRestPush(pushOwner, true);
      await applySessionEdit(next);
      if (!core.rowStatus(updated).done) notify('主要數值尚未填寫，這組不算有做。');
      if (position && activeSession?.id === sessionId) startRestAfterSave(updated, sessionId, position, soundReady, pushOwner);
      render();
      if (position && activeSession?.id === sessionId && (position.kind !== 'set' || updated.side || !isMainRow(updated))) revealWorkoutRow(position.nextRowId);
    }
    if (action === 'delete-session') await deleteActiveSession();
    if (action === 'end-session' && activeSession) {
      if (!valid(main, invalidSessionFields) || !acceptUnusualBodyweight()) return;
      if (!activeSession.ended && activeSession.plannedItems.some(item => item.progression) && activeSession.rows.some(row => core.rowStatus(row).done)) {
        const count = core.sessionSummary(activeSession).incomplete;
        if (count > 0 && !confirm(t('還有 {count} 組未完成，要結束訓練嗎？', { count }))) return;
      }
      const id = activeSession.id;
      button.disabled = true;
      try { await applySessionEdit({ ...activeSession, ended: true }); }
      finally { button.disabled = false; }
      if (restTimer.sessionId === id) skipRest();
      if (activeSession?.id !== id) return;
      const summary = core.endSummary(state.sessions, activeSession, archivedRecordRows(state));
      if (summary) { showSessionSummary(summary); return; }
      activeSession = null; render();
    }
    if (['leave-session', 'close-summary', 'summary-plan'].includes(action)) {
      const { day } = activeSession;
      if (action !== 'leave-session') {
        if (!validSummary()) return;
        await saveQueue;
        summaryDialog.close();
      }
      activeSession = null; tab = 'training';
      if (action === 'summary-plan') { tab = 'plan'; exerciseList = null; selectedPlanDay = day; }
      render(); scroller.scrollTo({ top: 0 });
    }
    if (action === 'plan-versions') { showPlanVersions(); return; }
    if (action === 'show-plan-version') { showPlanVersion(id); return; }
    if (action === 'clear-history-filter') {
      for (const select of main.querySelectorAll('[data-history-filter]')) { select.value = ''; historyFilter[select.dataset.historyFilter] = ''; }
      updateHistoryResults(); main.querySelector('[data-history-filter]').focus({ preventScroll: true }); return;
    }
    if (action === 'edit-day') { showDayEditor(); return; }
    if (action === 'adjust-plan') { showPlanAdjust(); return; }
    if (action === 'restore-plan-version') { restorePlanVersion(); return; }
    if (action === 'import-plan-reply') { if (validPlan()) showReplyInput(); return; }
    if (action === 'review-weeks') {
      reviewWeeks = Number(button.dataset.weeks);
      for (const choice of main.querySelectorAll('[data-action=review-weeks]')) choice.setAttribute('aria-pressed', String(choice === button));
      main.querySelector('.history-charts').innerHTML = historyChartCards(); showLatestPoints();
      return;
    }
    if (action === 'copy-review') { await copyText(reviewMarkdown(currentReview()), '長期訓練紀錄已複製。'); return; }
    if (action === 'edit-history-charts') historyEditor.open(state, chartCandidates, button);
    if (action === 'copy-week' || action === 'copy-plan') await copyExport(action === 'copy-plan');
    if (action === 'export-json') {
      download(exportJSON(state, { compact: true }), t('健身紀錄備份-{date}.json', {date:localDate()}), 'application/json');
      claims.claim('backup', state.profile);
    }
    if (action === 'export-damaged') download(damagedFile(damagedCopy), 'training-notebook-original.json', 'application/json');
    if (action === 'export-login-log') download(JSON.stringify(loginDiagnostics(localStorage), null, 2), 'login-diagnostics.json', 'application/json');
    if (action === 'refresh-backups') { await loadBackups(); document.querySelector('#backup-list').innerHTML = renderBackups(); }
    if (action === 'restore-backup') { await saveQueue; const next = await store.restoreBackup(Number(id)); resetViewAfterImport(next); syncSaved(); await loadBackups(); notify('已還原這份資料；還原前的資料也已自動備份。'); render(); }
  } catch (error) { notify(error.message, true); }
});

function dialogBusy() {
  if (dialog.querySelector('#progression-apply-form')) return dialog.inert;
  return dialog.inert || Boolean(dialog.querySelector('form button[type=submit]:disabled'));
}
dialog.addEventListener('cancel', event => { if (dialogBusy()) event.preventDefault(); });
dialog.addEventListener('close', () => {
  if (modalContext?.type === 'plan-templates') rememberPlanChoice();
  const opener = document.activeElement;
  if (tab === 'profile' && opener?.matches('[data-action="progression-defaults"]') && !document.documentElement.classList.contains('keyboard-focus')) {
    opener.blur();
  }
});
for (const picker of [plateDialog, dumbbellDialog]) {
  picker.addEventListener('cancel', event => { if (picker.inert) event.preventDefault(); });
}
main.addEventListener('focusout', event => {
  const input = event.target;
  if (!input.matches('.dumbbell-cell input') || !input.validity.valid) return;
  const button = input.closest('.dumbbell-cell').querySelector('button');
  const row = activeSession?.rows.find(item => item.id === button.dataset.id);
  if (!row) return;
  const weight = displayDumbbell(row.actual, input.dataset.unit);
  input.value = weight ?? '';
  const label = weight == null ? t('重量未填') : `${weight} ${input.dataset.unit}`;
  button.textContent = label;
  button.setAttribute('aria-label', input.closest('label').textContent.trim() + ' · ' + label);
  input.closest('label').hidden = true;
  button.hidden = false;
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
    if (form.id === 'growth-body-form') { await saveGrowthBody(form); return; }
    if (form.id === 'plan-reply-input') { showPlanReply(); return; }
    if (form.id === 'plan-reply-form') { applyPlanReply(form); return; }
    if (form.id === 'progression-form') {
      const config = readRuleEditor(form, progressionDraft, planDraft);
      const item = modalContext.item;
      if (item) {
        for (const [key, value] of Object.entries(bodyweightEditorChanges(form, item))) {
          if (value === undefined) delete item[key];
          else item[key] = value;
        }
      }
      if (!item) {
        if (config?.enabled === false) for (const day of planDraft) day.items.forEach(card => undoAutomaticSuggestion(card));
        progressionDraft = config;
      } else if (config) item.progression = config;
      else {
        undoAutomaticSuggestion(item);
        delete item.progression; delete item.autoProgression; delete item.autoProgressionSession;
      }
      if (tab === 'profile') tab = 'plan';
      dialog.close(); render();
      return;
    }
    if (form.id === 'progression-preferences-form') {
      const card = planItem(planDraft, modalContext.day, modalContext.id);
      const path = form.elements.autoProgression.checked ? form.elements.preferredPath.value : null;
      if (path !== (card.autoProgression ?? null)) {
        undoAutomaticSuggestion(card);
        if (path) card.autoProgression = path;
        else delete card.autoProgression;
        delete card.autoProgressionSession;
      }
      dialog.close(); render(); return;
    }
    if (form.id === 'progression-apply-form') { await applyProgressionPreview(form); return; }
    if (form.matches('[data-stock-entry]')) {
      if (dumbbellDialog.inert || !form.reportValidity()) return;
      const {move,unit} = stockContext(), value=Number(values.get('weight'));
      dumbbellDialog.inert=true;
      try {
        if (form.dataset.add === 'true') {
          const bell = usesKettlebell(move), key = bell ? 'kettlebellWeights' : 'equipmentZones';
          const zones = bell ? {kg:kettlebellWeights(state.profile,'kg'), lb:kettlebellWeights(state.profile,'lb')} : profileZones(state.profile);
          const stock = bell ? zones[unit] : dumbbellWeights(state.profile,unit);
          const list = [...new Set([...stock,value])].sort((a,b)=>a-b);
          await persist(state,{expectedState:state,profilePatch:{[key]:{...zones,[unit]:list}}});
        }
        await chooseStockWeight(value);
      } finally { dumbbellDialog.inert=false; }
      return;
    }
    if (form.id === 'start-form') {
      // P318：訓練日期最晚是實際今天，直接塞值也擋下。
      if (String(values.get('date')) > localDate()) throw new Error('訓練日期不能晚於今天。');
      if (askPlanChoice()) return;
      weightColumns.clear(); activeSession = core.startSession(state, Number(values.get('day')), String(values.get('date')), uid('session')); activeSession.rows = fillDropsFromPrevious(activeSession); startedAs = JSON.stringify(activeSession); render(); }
    if (form.id === 'extra-form') await addByName(String(values.get('exerciseName')), { type: 'extra' });
    if (form.id === 'exercise-match-form') {
      const submit = form.querySelector('[type=submit]');
      if (submit.disabled) return;
      const move = exercise(values.get('exerciseId'));
      if (!move) throw new Error(t('找不到動作'));
      submit.disabled = true;
      try {
        await addExistingExercise(move, modalContext);
        dialog.close();
      } finally { submit.disabled = false; }
    }
    if (form.id === 'rack-form') {
      const submit = form.querySelector('[type=submit]');
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        const { type, id } = modalContext;
        const position = number(values.get('rack'));
        const next = type === 'edit-set-rack'
          ? core.setRowRackPosition(activeSession, id, position, state)
          : core.setRackPosition(activeSession, id, position);
        await applySessionEdit(next);
        dialog.close(); render();
        main.querySelector(`[data-action="${type}"][data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
      } finally { submit.disabled = false; }
    }
    if (form.id === 'session-options-form') {
      if (dialog.inert) return;
      dialog.inert = true;
      try {
        const key=modalContext.itemId, move=sessionItemExercise(key);
        const { side }=effectiveRest(activeSession.plannedItems.find(item=>item.id===key),move);
        await saveSessionOptions(key,values.has('note') ? String(values.get('note')).trim() : move.note,Number(values.get('restSeconds') ?? move.restSeconds),Number(values.get('sideRestSeconds') ?? side));
        dialog.close(); render();
      } finally { dialog.inert = false; }
    }
    if (form.id === 'session-today-form') {
      if (dialog.inert) return;
      dialog.inert = true;
      try {
        await applySessionEdit(core.setMoveNote(activeSession, modalContext.itemId, String(values.get('note'))));
        dialog.close(); render();
      } finally { dialog.inert = false; }
    }
    if (['session-group-form','session-write-form','session-drops-form'].includes(form.id)) {
      if (dialog.inert || !form.reportValidity()) return;
      const key=modalContext.itemId; dialog.inert=true;
      try {
        if (form.id === 'session-group-form') await applySessionEdit(editSessionGroup(activeSession,key,'timing',[Number(values.get('transitionSeconds')),Number(values.get('roundRestSeconds'))]));
        if (form.id === 'session-drops-form') {
          const counts=Object.fromEntries([...form.querySelectorAll('[data-drop-set]')].map(el=>[el.dataset.dropSet,Number(el.value)]));
          await applySessionEdit(planSessionDrops(activeSession,key,counts));
        }
        if (form.id === 'session-write-form') {
          if (![...values.keys()].length) return;
          const previous=state;
          const days=writebackDays(previous,activeSession,key,planHasEdits(),{rest:values.has('rest'),group:values.has('group'),drops:values.getAll('drop')});
          const next=core.reviseProgram(previous,days,localDate(),core.currentProgram(previous).progressionDefaults);
          if (!await persistPlan(next, { expectedState: previous })) return;
          planDraft=null;notify('已儲存');
        }
        dialog.close();render();
      } finally {dialog.inert=false;} return;
    }
    if (form.id === 'unit-fix-form') {
      if (dialog.inert) return;
      dialog.inert = true;
      try { await saveUnitFix(values.getAll('session').map(String)); } finally { dialog.inert = false; }
      return;
    }
    if (form.id === 'card-equipment-form') {
      const { item } = modalContext;
      const id = libraryEquipmentId(exercise(item.exerciseId), state);
      const unit = String(values.get('unit')), step = number(values.get('step'));
      if (!id || !['kg','lb'].includes(unit)) throw new Error(t('動作設定不完整'));
      if (step != null && (!Number.isFinite(step) || step <= 0)) throw new Error(t('器材級距須為正數'));
      dialog.close();
      changePlanEquipment(item, 'machine', { loadEquipment: { id, unit, ...(step == null ? {} : {step}) } });
      return;
    }
    if (form.id === 'plan-assistance-form') {
      const machine = { unit: String(values.get('unit')) }, step = number(values.get('step'));
      if (step != null) {
        if (step <= 0) throw new Error(t('器材級距須為正數'));
        machine.step = step;
      }
      const load = Number(values.get('load'));
      dialog.close();
      changePlanEquipment(modalContext.item, 'assisted', { assistanceMachine: machine }, load);
      return;
    }
    if (form.id === 'plan-rest-form') {
      const { item, key } = modalContext, seconds = Number(values.get(key));
      if (key === 'restSeconds') setPlanRest(item, seconds);
      else if (key === 'sideRestSeconds') {
        if ((item[key] ?? 0) !== seconds) item[key] = seconds;
        render();
      } else {
        for (const items of editableItemOrders()) {
          const head = items.find(card => card.group === item.group);
          if (head) head[key] = seconds;
        }
        render();
      }
      dialog.close();
    }
    if (form.id === 'plan-drops-form') {
      for (const set of modalContext.item.sets.filter(set => !set.warmup)) {
        const count = Number(values.get(set.id));
        if (count) set.dropCount = count;
        else delete set.dropCount;
      }
      dialog.close();
      render();
    }
    if (form.id === 'exercise-form') {
      const data = { name: String(values.get('name')).trim(), muscle: String(values.get('muscle')), mode: String(values.get('mode')), weightBasis: String(values.get('weightBasis')), unilateral: values.has('unilateral'),
        note: String(values.get('note')).trim(), restSeconds: Number(values.get('restSeconds')), trackRack: values.has('trackRack') };
      if (values.has('equipmentZone')) data.equipmentZone = String(values.get('equipmentZone'));
      if (values.get('equipmentOrigin')) data.equipmentOrigin = String(values.get('equipmentOrigin'));
      if (values.has('machineUnit')) {
        data.machineUnit = String(values.get('machineUnit'));
        data.machineStep = number(values.get('machineStep'));
      }
      if (!data.name) return;
      const { type, id } = modalContext;
      const existing = type === 'edit' ? exercise(id) : null;
      if (existing && data.name === displayExerciseName(existing)) data.name = existing.name;
      if (data.name !== existing?.name.trim() && state.exercises.some(move => matchesExerciseName(move, data.name, true) && move.id !== id)) {
        throw new Error(t('這個名稱已存在，請使用原有動作或選擇其他名稱。'));
      }
      const submit = form.querySelector('[type=submit]');
      if (submit.disabled) return;
      const next = existing ? core.updateExercise(state, id, data, planDraft) : core.addExercise(state, { ...data, id: uid('exercise') });
      if (existing && !confirm(t('要更新這個動作的共用設定嗎？各訓練日會沿用新設定，已在課表卡上指定的器材或休息時間優先。'))) return;
      submit.disabled = true;
      try {
        await persistExerciseList(next);
        dialog.close();
        if (existing) render();
        else if (type === 'plan') addPlanItem(next.exercises.at(-1));
        else await addExtra(next.exercises.at(-1));
      } finally { submit.disabled = false; }
    }
    if (form.id === 'plan-name-form') {
      const { planId } = modalContext, name = form.elements.name.value;
      if (planId) await changePlans(source => renamePlan(source, planId, name), '已儲存');
      else if (planEditsDropped()) await changePlans(source => copyPlan(source, name, localDate()), '已建立新課表，正在使用這一份。');
    }
    if (form.id === 'day-name-form') applyDayName(form.elements.name.value);
    if (form.id === 'day-copy-form') copyDayTo(Number(form.elements.day.value));
    if (form.id === 'plan-adjust-form' && modalContext.days) restorePlanVersion();
    if (form.id === 'target-form') {
      const weight = Number(form.elements.weight?.value), value = Number(form.elements.value.value);
      const { basis: weightBasis } = modalContext, unit = form.elements.unit?.value;
      await saveTargets((targets, exerciseId, { lines, all, shown }) => setTarget(targets, exerciseId, lines, { weightBasis, unit, weight, value }, localDate(), all, shown));
    }
    if (form.id === 'profile-form') {
      for (const input of form.querySelectorAll('[data-stock-kind] input')) {
        if (input.value !== '') addStockInput(input.closest('[data-stock-kind]'));
      }
      const patch = readProfilePatch(form, savedProfile);
      if (patch.specialBarWeights && !validSpecialBarWeights(patch.specialBarWeights)) throw new Error(t('特殊槓的空槓重量須大於零，未知可留白。'));
      if (patch.shortcutName !== undefined && !patch.shortcutName.trim()) throw new Error(t('請填捷徑名稱。'));
      if (patch.plates?.some(plate => !(plate.weight > 0) || !Number.isSafeInteger(plate.pairs))) throw new Error(t('槓片重量須大於零，庫存對數須為非負整數。'));
      if (patch.plates && new Set(patch.plates.map(plate => plate.weight)).size !== patch.plates.length) throw new Error(t('同重量的槓片請合併填寫庫存對數。'));
      await persist(state, { profilePatch: patch });
      showSaved(form.querySelector('[type="submit"]')); notify('已儲存');
    }
    if (form.id === 'import-form') { const file = values.get('backup'); await saveQueue; const next = await store.importJSON(await file.text()); resetViewAfterImport(next); syncSaved(); await loadBackups(); notify('匯入完成；原本的資料可在自動備份中找回。'); render(); }
  } catch (error) {
    const message = form.querySelector('[data-dialog-error]');
    if (message) { message.hidden = false; message.textContent = error.message; }
    else notify(error.message, true);
  }
});

main.addEventListener('toggle', event => {
  const group = event.target;
  if (!group.matches('details.exercise-group') || !group.isConnected || exerciseSearch.trim()) return;
  if (group.open) openMuscles.add(group.dataset.muscle);
  else openMuscles.delete(group.dataset.muscle);
}, true);

// 畫面開著跨過午夜時，日期上限跟著更新。
function refreshTrainingDateLimit() {
  const input = main.querySelector('#start-form [name=date]');
  if (input) input.max = localDate();
}
document.addEventListener('pointerdown', refreshTrainingDateLimit, { capture: true, passive: true });
document.addEventListener('focusin', refreshTrainingDateLimit);
document.addEventListener('focusin', event => {
  if (activeSession && event.target.matches('[data-bodyweight-reference], [data-session-field="bodyweight"]'))
    bodyweightBeforeEdit = { id: activeSession.id, value: activeSession.bodyweight };
});

document.addEventListener('input', event => {
  const input = event.target;
  if (input.id === 'plan-reply') { replyText = input.value; return; }
  if (input.form?.id === 'plan-adjust-form') {
    if (input.name === 'percent') input.form.elements.type.value = 'weight';
    previewPlanAdjust(input.form); return;
  }
  if (input.id === 'swap-search') { dialog.querySelector('#swap-choices').innerHTML = swapChoices(modalContext.itemId, input.value); return; }
  if (input.id === 'exercise-search') {
    exerciseSearch = input.value;
    document.querySelector('#exercise-groups').innerHTML = exerciseGroups();
    return;
  }
  if (input.name === 'plateTarget') { renderPlateResult(); return; }
  if (input.name === 'manualDuration' && summaryDialog.contains(input) && input.validity.valid && activeSession) {
    activeSession.manualDuration = number(input.value);
    const duration = core.sessionDuration(activeSession);
    summaryDialog.querySelector('#summary-duration').textContent = durationText(duration);
    summaryDialog.querySelector('#summary-minutes').textContent = duration ?? '—';
    saveActive().catch(() => {});
  }
  if (input.matches('[data-load-step]')) {
    const item = draftCard(input);
    const value = number(input.value);
    input.setCustomValidity(value != null && value <= 0 ? t('器材級距須為正數') : '');
    if (input.validity.valid) {
      if (value == null) delete item.loadEquipment.step;
      else item.loadEquipment.step = value;
      input.closest('details').querySelector('summary').textContent = loadEquipmentSummary(item.loadEquipment);
      updatePlanSuggestion(input.closest('[data-item]'), item);
      updatePlanSaveNote();
    }
    return;
  }
  if (input.dataset.planField && input.type !== 'checkbox') {
    const card = input.closest('[data-item]');
    const item = draftItem(card.dataset.item);
    if (!input.validity.valid) { updatePlanSuggestion(card, item); updatePlanSaveNote(); return; }
    const set = inputSet(item, input);
    if (input.dataset.planField === 'rackPosition' && !input.value) delete set.rackPosition;
    else if (input.dataset.planField === 'weight') {
      const weights = nativeWeightFields(number(input.value), input.dataset.unit, item.weightBasis ?? exercise(item.exerciseId).weightBasis);
      set.weight = weights.weight;
      if (physicalStock(draftMove(item))) set.stockUnit = input.dataset.unit;
      if (weights.weightLb == null) delete set.weightLb;
      else set.weightLb = weights.weightLb;
      delete set.weightUnit;
      delete set.inputWeightBasis;
      if (weights.weightUnit) Object.assign(set, { weightUnit: weights.weightUnit, inputWeightBasis: weights.inputWeightBasis });
    } else set[input.dataset.planField] = number(input.value);
    stopFollowing(set, input.dataset.planField);
    const hint = card.querySelector('.old-weight-hint');
    if (input.dataset.planField === 'weight' && hint) {
      const hasWeight = item.sets.some(set => !set.warmup && set.weight != null);
      hint.hidden = !hasWeight;
      card.querySelector('.plan-grid-head').children[2].textContent = hasWeight ? 'kg' : '';
    }
    updatePlanSuggestion(card, item);
    updatePlanSaveNote();
  }
  if (input.dataset.actual) saveActualInput(input).catch(error => notify(error.message, true));
  if (input.dataset.sessionField === 'notes' && activeSession) changeNote(input.value);
  if ((input.dataset.sessionField === 'bodyweight' || input.dataset.bodyweightReference) && activeSession && input.validity.valid) {
    activeSession = core.updateSessionBodyweight(activeSession, number(input.value) || null);
    showSessionBodyweight(input);
    saveActive().catch(() => {});
  }
  if (input.dataset.sessionField === 'manualDuration' && activeSession && input.validity.valid) {
    activeSession.manualDuration = number(input.value);
    refreshSessionTotals();
    saveActive().catch(() => {});
  }
});
dialog.addEventListener('change', event => {
  if (['autoProgression','preferredPath'].includes(event.target.name)) updateAutomaticControl(event.target.form);
  if (event.target.name === 'change') countReplyChanges();
  if (event.target.name === 'similar') chooseSimilar(event.target);
});
document.addEventListener('change', async event => {
  const input = event.target;
  try {
    if (input.id === 'rank-style') { await saveRankStyle(input); return; }
    if (input.name === 'progressionRole') { changeRuleRole(input.form); return; }
    if (['hasAssistanceEquipment', 'equipmentAssistUnit', 'applyAssistanceToCard'].includes(input.name)) {
      updateAssistanceEditor(input.form, input);
      return;
    }
    if (input.name === 'rackProgression') { input.form.querySelector('[data-hole-order]').hidden = !input.checked; return; }
    if (input.matches('[data-load-unit],[data-external-unit]')) {
      const item = draftCard(input);
      setPlanWeightUnit(item,draftMove(item),input.value,false);
      render();return;
    }
    if (input.name === 'progressionChoice') {
      if (modalContext.preview.choices.some(choice => choice.kind)) { updateTransitionPreview(input.form, true); return; }
      updateChoicePreview(input.form);
      return;
    }
    if (input.dataset.sessionField === 'lightDay' && activeSession) {
      if (input.checked) activeSession.lightDay = true;
      else delete activeSession.lightDay;
      await saveActive();
      return;
    }
    if ((input.dataset.bodyweightReference || input.dataset.sessionField === 'bodyweight') && activeSession) {
      if (!input.validity.valid) { if (input.dataset.sessionField) return; notify('這個數字不能用，已恢復成原本的數字。', true); }
      else acceptUnusualBodyweight();
      showSessionBodyweight(); // 清空時顯示沿用的體重。
      return;
    }
    if (input.dataset.actual && activeSession && !restoreInvalidEdit(input, event)) refreshEditedRow(input);
    if (input.form?.id === 'exercise-form' && input.name === 'mode') {
      const basis = input.form.elements.weightBasis;
      basis.innerHTML = weightBasisOptions(input.value, basis.value, exercise(modalContext.id));
    }
    if (input.form?.id === 'exercise-form' && ['mode', 'weightBasis', 'machineUnit'].includes(input.name)) {
      const form = input.form;
      const enabled = supportsMachineUnit({ mode: form.elements.mode.value, weightBasis: form.elements.weightBasis.value });
      if (input.name === 'machineUnit') form.elements.machineStep.value = '';
      form.elements.machineStep.required = enabled && form.elements.machineUnit.value === 'lb';
      for (const label of form.querySelectorAll('[data-machine-setting]')) {
        label.hidden = !enabled;
        label.querySelector('input,select').disabled = !enabled;
      }
      form.querySelector('[data-machine-step-label]').textContent = t('器材級距（{unit}）', { unit: form.elements.machineUnit.value });
    }
    if (input.form?.id === 'exercise-form' && ['mode', 'weightBasis', 'name'].includes(input.name)) {
      const form = input.form;
      const live = exercise(modalContext.id);
      const currentZone = form.elements.equipmentZone;
      const selected = currentZone?.dataset.chosen ? currentZone.value : live?.equipmentZone;
      const original = exercise(modalContext.id);
      const name = original && form.elements.name.value === displayExerciseName(original) ? original.name : form.elements.name.value;
      const draft = { weightBasis: form.elements.weightBasis.value, name, equipmentZone: selected };
      const slot = form.querySelector('[data-zone-field]');
      slot.innerHTML = equipmentZoneField(draft);
      slot.hidden = !slot.firstElementChild;
      if (currentZone?.dataset.chosen && form.elements.equipmentZone?.value === selected) form.elements.equipmentZone.dataset.chosen = 'true';
    }
    if (input.name === 'equipmentZone') {
      const picker = input.closest('dialog');
      if (picker === dialog) { input.dataset.chosen = 'true'; return; }
      const snapshot = sessionItemExercise(picker.dataset.itemId);
      const move = sessionEquipment(snapshot,picker.dataset.itemId);
      const oldZone = equipmentZone(move);
      picker.inert = true;
      try {
        if (move.weightBasis === exercise(move.id).weightBasis) {
          await persistExerciseList(core.updateExercise(state, move.id, { equipmentZone: input.value }));
        } else {
          const session = clone(activeSession);
          const planned = session.plannedItems.find(item => item.id === picker.dataset.itemId);
          if (planned) planned.exercise.equipmentZone = input.value;
          for (const row of session.rows) {
            if (row.itemId === picker.dataset.itemId) row.exercise.equipmentZone = input.value;
          }
          await applySessionEdit(session);
        }
        render();
        renderPlateResult();
      } catch (error) {
        input.value = oldZone;
        throw error;
      } finally { picker.inert = false; }
      return;
    }
    if (['value', 'weight'].includes(input.dataset.planField) && input.validity.valid) {
      const card = input.closest('[data-item]');
      const item = draftItem(card.dataset.item);
      const source = inputSet(item, input);
      const filled = fillBlankSets(item, source, input.dataset.planField);
      for (const set of filled) {
        const target = card.querySelector(`[data-set="${CSS.escape(set.id)}"] [data-plan-field="${input.dataset.planField}"]`);
        if (target) target.value = input.value;
      }
      if (filled.length) { updatePlanSuggestion(card, item); updatePlanSaveNote(); }
    }
    if (input.dataset.planField === 'weight' && input.value === '' && input.closest('.plan-item').querySelector('.old-weight-hint')) {
      const spacer = document.createElement('span');
      spacer.setAttribute('aria-hidden', 'true');
      input.closest('label').replaceWith(spacer);
    }
    if (input.dataset.historyFilter) {
      historyFilter[input.dataset.historyFilter] = input.value;
      updateHistoryResults(); return;
    }
    if (input.id === 'day-count') {
      const count = Number(input.value);
      if (!Number.isInteger(count) || count < 1 || count > 7) return;
      const existing = planDraft;
      planDraft = Array.from({ length: count }, (_, i) => existing[i] || { day: i + 1, items: [] });
      selectedPlanDay = Math.min(selectedPlanDay, count); render();
    }
    if (input.form?.id === 'start-form') {
      const caption = input.closest('.picker-pill')?.querySelector('.pill-caption');
      if (input.name === 'date' && input.value > localDate()) {
        input.value = localDate();
        notify('訓練日期不能晚於今天。', true);
      }
      if (input.name === 'date') caption.textContent = trainingDateCaption(input.value);
      if (input.name === 'day') {
        const day = Number(input.value), data = program().days[day - 1];
        input.form.querySelector('h2').textContent = dayTitle(day, data.name);
        input.form.querySelector('.home-exercises').textContent = dayExercises(data);
        input.form.querySelector('.home-preview summary').innerHTML = homeOverview(data);
        const newTraining = input.closest('.new-training');
        if (newTraining) newTraining.querySelector('summary').textContent = t('改開新的訓練（{day}）',{day:dayTitle(day, data.name)});
      }
    }
    if (input.id === 'report-date' && input.reportValidity()) {
      reportDate = input.value;
      input.closest('label').querySelector('.pill-caption').textContent = reportWeekRange(input.value);
      main.querySelector('#week-export').hidden = true;
    }
    if (input.dataset.actual && !input.validity.valid) input.reportValidity();
  } catch (error) { notify(error.message, true); }
});

document.addEventListener('input', event => {
  const input = event.target;
  if (modalContext?.type === 'progression-preview' && ['externalUnit','externalLoad','nextHole','assistanceStep'].includes(input.name)) {
    if (input.name === 'externalUnit' && !input.form.elements.assistanceStep.disabled) {
      input.form.elements.externalLoad.value = '';
      input.form.elements.assistanceStep.value = '';
    }
    updateTransitionPreview(input.form, false);
  }
});

async function readReturnedData(userId) {
  if (!userId) return false;
  const version = localEditVersion;
  const bundle = await store.loadBundle();
  if (bundle.sync.accountId !== userId || !cloudApi.matchesStoredAccount(userId)) return false;
  if (version === localEditVersion && screenReady() && !store.isCurrent(base, bundle.state)) { backups = []; showLatest(bundle.state); }
  return true;
}

async function onlyOpenTab(locks = navigator.locks) {
  if (!locks?.query) return true;
  const name = 'training-notebook-open-tab';
  try {
    const { held } = await locks.query();
    void locks.request(name, { mode: 'shared' }, () => new Promise(() => {})).catch(() => {});
    return !held.some(lock => lock.name === name);
  } catch { return true; }
}
// 以前或在別台裝置做過的操作類成就直接記下，不跳提示。
function noteDoneActions() {
  if (!state) return;
  claims.noteState(state);
  if (isDark()) claims.note(['dark'], state.profile);
}
async function initialize() {
  let firstLogin;
  let syncResult = 'interrupted', choice = false;
  const fromHome = googleExchange && takeLoginFromHome();
  try {
    store = await openStore();
    // 在背景的分頁也先換上最新資料；同步狀態等回到這一頁再更新。
    store.subscribe(() => { if (!starting) void readOtherTabs(); scheduleResume(false, true); });
    storagePersistence().then(updatePersistence);
    const initial = await store.initialize(createStartState(localDate()));
    startup?.mark('database');
    state = base = initial.state;
    // 還有其他分頁開著時，倒數由那一頁負責，不重複接續。
    const recovered = await onlyOpenTab() && restTimer.recover();
    restTimer.restoreSessionId(state.sessions);
    stopRestIfSessionRemoved();
    if (recovered) refreshRest();
    savedProfile = state.profile;
    if (googleExchange) {
      if (!fromHome) { tab = 'profile'; settingsPage = 'cloud'; }
      cloudUI.setLoginState(true);
      if (!initial.sync.accountId && navigator.onLine && loginReturn?.confirmFirst()) firstLogin = progress.open('login');
      else loginReturn?.finish();
    }
    bindingReady?.();
    const draftNotice = await claimDrafts();
    setSaveStatus('本機已存'); render();
    if (draftNotice) notify(draftNotice);
    startup?.pageReady?.();
    let loginError = await googleExchange;
    if (loginError) {
      firstLogin?.close();
      cloudUI.setLoginState(false, loginError);
      loginReturn?.finish();
    }
    let lastPushAccount;
    syncController = createSyncController({
      store, api: cloudApi, createDefaultState: () => { rememberPlanChoice(false); return createStartState(localDate()); },
      onFirstLogin: () => progress.open('login'),
      beforeLogout: () => restPush.disable(),
      beforeReplace: async () => {
        flushNote();
        await saveQueue;
        const message = pendingInputMessage();
        if (message) throw new Error(message);
        const version = localEditVersion;
        return () => version === localEditVersion && !pendingInputMessage();
      },
      onStatus: value => {
        cloudUI.onStatus(value);
        const account = value.account?.id ?? null;
        if (lastPushAccount !== account) {
          lastPushAccount = account;
          refreshPushSettings();
          void refreshRestPush();
        }
      },
      onConflict: value => { if (starting && value) { choice = true; loginReturn?.mark('conflict'); } cloudUI.onConflict(value); },
      onAccountSwitch: value => { if (starting && value) { choice = true; loginReturn?.mark('accountChoice'); }
        if (fromHome && starting && value && tab === 'training' && !activeSession) { tab = 'profile'; settingsPage = 'cloud'; render(); }
        cloudUI.onAccountSwitch(value); },
      onData: next => {
        const kept = draftsUntouched() ? currentDrafts() : null;
        resetViewAfterImport(next); backups = [];
        noteDoneActions();
        if (kept) attachDrafts(kept);
        render();
      },
    });
    try {
      let syncCloud = !loginError && !loginReturn?.failed;
      const cleanReturn = !googleCallback && navigator.onLine && cloudApi.pendingGoogleSync();
      if (syncCloud && (duplicateReturn || cleanReturn)) {
        firstLogin?.advance(25, 60);
        const userId = cloudApi.getSession().user.id;
        if (cleanReturn) await syncController.start({ syncCloud: false });
        const ownerResult = await cloudApi.waitForGoogleSync(() => loginReturn?.failed, loginReturn?.deadline);
        cloudApi.reloadSession();
        const sameAccount = cloudApi.getSession()?.user.id === userId;
        syncCloud = sameAccount && (ownerResult === 'choice' || (cleanReturn && ownerResult === 'interrupted'));
        if (ownerResult === 'complete' && await readReturnedData(userId)) {
          startup?.mark('peerComplete');
          await firstLogin?.finish();
        } else if (duplicateReturn && !syncCloud) {
          loginError = '同步失敗，本機資料仍保留，請稍後再試。';
        }
        firstLogin?.close();
      }
      const completed = await syncController.start({ syncCloud: syncCloud && !loginReturn?.failed,
        firstLogin: syncCloud && !duplicateReturn ? firstLogin : null });
      syncResult = choice ? 'choice' : completed ? 'complete' : 'interrupted';
      if (fromHome && syncController.getSnapshot().emptyCloud && !state.sessions.length && !state.archive) notify('登入時這個帳號的雲端沒有紀錄。如果以前用過，可能是用別的帳號登入。');
      if (googleExchange && syncResult === 'interrupted' && !duplicateReturn && !loginError) loginReturn?.mark('syncError');
    }
    catch (error) { loginReturn?.mark('syncError'); notify(error.message, true); }
    finally { if (googleExchange) cloudUI.setLoginState(false, loginError); }
  } catch (error) { startup?.fail('databaseError'); setSaveStatus('讀取失敗', true); await showRescue(main, { error, store, api: cloudApi, download }); }
  finally {
    bindingReady?.(); firstLogin?.close();
    if (googleExchange) {
      loginReturn?.mark('syncEnd'); loginReturn?.finish();
      void googleExchange.then(() => cloudApi.finishGoogleSync(syncResult));
    }
    starting = false;
    noteDoneActions();
    showGrowthMoment();
    if (readSharedData) scheduleResume(false, true);
  }
}
// R6：還沒計次的訓練與還沒儲存的課表。內容只存在這台裝置，重新整理或 App 被關閉後接回。
const drafts = createDrafts({ storage: timerSourceStorage, tabStorage: timerStorage });
let draftsReady = false, draftTimer, attachedDrafts = null, startedAs = null; // startedAs：剛開始、還沒動過的訓練內容。
// 自動帶入的建議每次打開課表都會重新算，不算使用者的修改。keepUndone 保留使用者按過的「還原這次調整」。
function planWithoutSuggestions(keepUndone) {
  return planDraft.map(day => ({ ...day, items: day.items.map(card => {
    const pending = automaticDrafts.get(card);
    if (!pending || pending.undone && keepUndone || JSON.stringify(card.sets) !== (pending.undone ? JSON.stringify(pending.before) : pending.stagedSets)) return card;
    const original = { ...card, sets: pending.before };
    if (pending.previousSession) original.autoProgressionSession = pending.previousSession;
    else delete original.autoProgressionSession;
    return original;
  }) }));
}
function currentDrafts() {
  const owner = { schemaVersion: core.SCHEMA_VERSION, accountId: store.accountOf(base) };
  const session = activeSession && !activeSession.counted && JSON.stringify(activeSession) !== startedAs ? { ...owner, session: activeSession } : null;
  const note = unsavedNote && { ...owner, ...unsavedNote };
  if (!planDraft) return { session, plan: null, note };
  const edited = machineDraft.size || planFingerprint(planWithoutSuggestions(false), progressionDraft) !== savedPlan;
  return { session, note, plan: edited ? { ...owner, base: savedPlan, days: planWithoutSuggestions(true), defaults: progressionDraft ?? null, machines: [...machineDraft], day: selectedPlanDay } : null };
}
function storeDrafts() {
  clearTimeout(draftTimer);
  if (!draftsReady || !state) return;
  for (const [kind, value] of Object.entries(currentDrafts())) drafts.save(kind, value);
}
function scheduleDrafts() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(storeDrafts, 300);
}
for (const type of ['input', 'change', 'click', 'close']) document.addEventListener(type, scheduleDrafts, true);
window.addEventListener('pagehide', () => { flushNote(); storeDrafts(); });
// 換過帳號或格式的草稿不接回，避免把別人的內容放進這份紀錄。
function draftFits(draft) {
  return draft?.schemaVersion >= core.ARCHIVE_VERSION && draft.schemaVersion <= core.SCHEMA_VERSION && (draft.accountId === null || draft.accountId === store.accountOf(base));
}
function attachSession(draft) {
  if (!draftFits(draft) || state.sessions.some(session => session.id === draft.session.id)) return false;
  activeSession = core.replaceZeroBodyweight(draft.session, state);
  return true;
}
function attachPlan(draft) {
  if (!draftFits(draft)) return false;
  const known = new Set(state.exercises.map(move => move.id));
  if (!draft.days.every(day => day.items.every(item => known.has(item.exerciseId))) || !draft.machines.every(([id]) => known.has(id))) return false;
  planDraft = null; ensureDraft();
  if (planFingerprint(draft.days, draft.defaults) === savedPlan && !draft.machines.length) return false;
  draftOutdated = draft.base !== savedPlan;
  planDraft = clone(draft.days); progressionDraft = draft.defaults ?? undefined;
  machineDraft.clear();
  for (const [id, patch] of draft.machines) machineDraft.set(id, patch);
  selectedPlanDay = Math.min(draft.day, planDraft.length);
  return true;
}
function attachDrafts({ session, plan }) {
  const attached = { session: Boolean(session) && attachSession(session), plan: Boolean(plan) && attachPlan(plan) };
  attachedDrafts = attached.session || attached.plan ? JSON.stringify(currentDrafts()) : null;
  return attached;
}
// 接回後還沒再動過的草稿不擋同步；換上雲端資料後會重新接回。
const draftsUntouched = () => attachedDrafts !== null && JSON.stringify(currentDrafts()) === attachedDrafts;
// 上次沒來得及寫入的備註。那場的備註之後若已改過，就以改過的為準。
async function attachNote(draft) {
  const session = draftFits(draft) && state.sessions.find(entry => entry.id === draft.id);
  if (!session || session.notes !== draft.before || draft.notes === draft.before) return;
  try { await persist(core.saveSession(state, { ...session, notes: draft.notes })); }
  catch { unsavedNote = { id: draft.id, before: draft.before, notes: draft.notes }; }
}
async function claimDrafts() {
  try {
    await drafts.open();
    await attachNote(await drafts.claim('note'));
    const session = await drafts.claim('session'), plan = await drafts.claim('plan');
    const attached = attachDrafts({ session, plan });
    draftsReady = true;
    const mismatch = [session, plan].some(draft => draft && !draftFits(draft)) || plan && !attached.plan && plan.base !== savedPlan;
    storeDrafts();
    return attached.plan && draftOutdated ? '課表在別處更新過。上次沒儲存的修改仍保留，請先核對。'
      : attached.session && attached.plan ? '已接回上次沒確認的訓練與沒儲存的課表。'
      : attached.session ? '已接回上次還沒確認的訓練，確認一組後才會計次。'
      : attached.plan ? '已接回上次沒儲存的課表修改，請到課表頁儲存。'
      : mismatch ? '上次沒存的內容和目前的資料不符，沒有接回。' : '';
  } catch {
    // 草稿壞掉不影響開啟；清掉後照常使用。
    activeSession = null; planDraft = null; progressionDraft = undefined; machineDraft.clear(); attachedDrafts = null;
    draftsReady = true;
    storeDrafts();
    return '';
  }
}
function pendingInputMessage() {
  if (summaryDialog.open) return t('請先完成訓練摘要，再立即同步。');
  if (dialog.open || dumbbellDialog.open || plateDialog.open) return t('請先完成動作編輯，再立即同步。');
  if (main.querySelector(invalidSessionFields)) return t('請先修正訓練中的輸入，再立即同步。');
  const untouched = draftsUntouched();
  if (!untouched && planHasEdits()) return t('請先儲存課表，再立即同步。');
  if (historyChartDialog.open || profileHasEdits()) return t('請先儲存這一頁');
  if (!untouched && activeSession && !activeSession.counted) return t('請先確認已做的組，或離開這次訓練，再立即同步。');
  return '';
}
document.querySelector('#sync-alert').addEventListener('click', async () => {
  if (!state) return;
  if (cloudUI.scrollToConflict()) return;
  if (!mayLeaveSettings()) return;
  tab = 'profile'; settingsPage = 'cloud'; render();
});
window.addEventListener('online', () => { void refreshRestPush(); scheduleResume(true, true); });
navigator.serviceWorker?.addEventListener('controllerchange', () => { void refreshRestPush(); });
window.addEventListener('google-return-failed', () => {
  syncController?.interruptFirstLogin(); progress.closeLogin(); cloudUI.setLoginState(false);
});
window.addEventListener('offline', () => { if (starting) { loginReturn?.mark('offline'); loginReturn?.finish(); } progress.closeLogin(); refreshPushSettings(); });
let resumeTimer, resuming = false, checkRemote = false, readSharedData = false;
function scheduleResume(remote = false, shared = false) {
  if (document.hidden || loginReturn?.failed) return;
  if (savedProfile && main.querySelector('#startup-message')) {
    setSaveStatus('本機已存'); render();
    startup?.pageReady?.();
  }
  if (starting || !syncController) return;
  checkRemote ||= remote; readSharedData ||= shared;
  clearTimeout(resumeTimer);
  if (resuming) return;
  resumeTimer = setTimeout(async () => {
    if (document.hidden) return;
    const check = checkRemote, read = readSharedData;
    checkRemote = readSharedData = false; resuming = true;
    try {
      cloudUI.resumeLogin();
      await syncController.resume(check);
      if (read && !cloudApi.pendingGoogleSync()) await readOtherTabs();
    } catch (error) { notify(error.message, true); }
    finally { resuming = false; if (checkRemote || readSharedData) scheduleResume(); }
  }, 75);
}
window.addEventListener('focus', () => scheduleResume(false, true));
window.addEventListener('pageshow', event => { if (event.persisted) scheduleResume(true, true); });
window.addEventListener('storage', event => {
  if (event.key !== ATTEMPT_KEY && event.key !== SESSION_KEY && event.key !== null) return;
  if (starting) readSharedData = true;
  else scheduleResume(false, true);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { flushNote(); storeDrafts(); clearTimeout(restRefresh); pauseRestAudio(); }
  else {
    // A rest that ended while locked already belongs to the system notification.
    const endsAt = restTimer.endsAt;
    const endedWithPush = endsAt <= Date.now() && restPush.deliveryStatus(endsAt) === 'ready';
    refreshRest({ notifyElapsed: !endedWithPush });
    if (endsAt > Date.now()) void prepareRestTone(false);
    void refreshRestPush();
  }
  // 背景只盡力嘗試一次，沒有背景服務或重試迴圈。
  if (!document.hidden) scheduleResume(true, true);
  else saveQueue.then(async () => {
    if (!store || starting || loginReturn?.failed || cloudApi.pendingGoogleSync()) return;
    const bundle = await store.loadBundle();
    if (bundle.sync.editSeq > bundle.sync.syncedSeq) return syncController?.sync();
  }).catch(() => {});
});
export async function waitForFirstLogin() {
  if (googleExchange) { await googleBinding; await googleExchange; }
  await syncController?.waitForFirstLogin();
  await progress.waitForLogin();
}
// 等目前排隊的存檔與封存完成。
export function whenIdle() { flushNote(); return saveQueue.catch(() => {}); }
export async function prepareForUpdate() {
  await waitForFirstLogin();
  flushNote();
  try { await saveQueue; }
  catch { notify('本機資料尚未成功保存，請先匯出 JSON 備份，再重試更新。', true); return false; }
  const invalidRow = main.querySelector(invalidSessionFields);
  if (invalidRow) { invalidRow.reportValidity(); notify(invalidRow.validationMessage, true); return false; }
  if (summaryDialog.open && !validSummary()) return false;
  if (dialog.open || dumbbellDialog.open || plateDialog.open) {
    notify('請先完成動作設定，再套用更新。'); return false;
  }
  if (planHasEdits()) {
    notify('課表還有未儲存的變更，請先到課表頁儲存，再套用更新。'); return false;
  }
  if (activeSession && !activeSession.counted && (activeSession.rows.some(row => row.actual.value != null || row.actual.rpe != null || Object.hasOwn(row.actual, 'rackPosition') || (row.actual.weight != null && !core.usesBodyweightReference(row))) || activeSession.notes || activeSession.moveNotes || activeSession.bodyweight != null || Object.keys(activeSession.rackPositions).length)) {
    notify('這次訓練還沒計次，請先確認已做的組，或返回離開這次訓練，再套用更新。'); return false;
  }
  if (historyChartDialog.open || profileHasEdits()) {
    notify('請先儲存這一頁'); return false;
  }
  return true;
}
function translateShell() {
  document.title = t('健身紀錄');
  document.querySelector('[name="apple-mobile-web-app-title"]').content = document.title;
  document.querySelector('[name=description]').content = t('自己的課表、逐組記錄與每週整理。資料保存在這台裝置。');
  for (const element of document.querySelectorAll('[data-i18n]')) element.textContent = t(element.dataset.i18n);
  for (const element of document.querySelectorAll('[data-i18n-aria]')) element.setAttribute('aria-label', t(element.dataset.i18nAria));
  const embedded = document.querySelector('#embedded-browser');
  embedded.hidden = !embeddedBrowser(navigator.userAgent);
  embedded.textContent = embedded.hidden ? '' : t('這是其他 App 內建的瀏覽器，紀錄會和 Chrome、Safari 分開存，也可能無法用 Google 登入。請改用 Chrome 或 Safari 開啟。');
  const saved = document.querySelector('#save-status');
  saved.textContent = t(saved.dataset.label || '正在讀取本機資料');
  const notice = document.querySelector('#notice');
  if (!notice.hidden && noticeMessage) notice.textContent = t(noticeMessage.key, noticeMessage.values);
  refreshRest();
  refreshRestPushState();
}
window.addEventListener('ui-language-change', () => {
  translateShell();
  if (state) render();
  homeGuide.refreshLanguage();
});
translateShell();
initialize();
