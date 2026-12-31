import { currentProgram, initializeActivePlan, nextProgramId } from './core.mjs';
import { t } from './i18n.mjs';
import { FIRST_PLAN, PLANS_VERSION, activePlanId, planList, planName, planProgram } from './plans.mjs';

export const PLAN_NAME_LENGTH = 30;

function cleanName(state, name, own) {
  const text = String(name ?? '').trim().slice(0, PLAN_NAME_LENGTH);
  if (!text) throw new Error(t('請填課表名稱'));
  if (planList(state).some(plan => plan.id !== own && t(planName(state, plan)) === text)) throw new Error(t('已經有這個名稱的課表'));
  return text;
}
const withPlans = (state, plans) => ({ ...state, schemaVersion: Math.max(state.schemaVersion, PLANS_VERSION), plans });
const stored = state => state.plans ?? [{ id: FIRST_PLAN, name: '' }];

// 把某一版內容接在最後，成為正在用的課表；原本那一份記住停在哪一版。
function activate(state, planId, program, date) {
  const previous = activePlanId(state);
  const { autoClearedRpe, planId: old, ...content } = structuredClone(program);
  const next = { ...content, id: nextProgramId(state.programs), effectiveDate: date, ...(planId === FIRST_PLAN ? {} : { planId }) };
  const plans = stored(state).map(({ programId, ...plan }) => plan.id === planId ? plan
    : plan.id === previous ? { ...plan, programId: state.currentProgramId } : programId ? { ...plan, programId } : plan);
  return { state: withPlans({ ...state, programs: [...state.programs, next], currentProgramId: next.id }, plans), program: next };
}

export function switchPlan(state, planId, date) {
  if (planId === activePlanId(state)) return state;
  const program = planProgram(state, planId);
  if (!program) throw new Error(t('找不到這份課表'));
  return initializeActivePlan(activate(state, planId, program, date).state, date);
}

// 卡片換新編號，兩份的升降重才不會互相算進去。
export function copyPlan(state, name, date) {
  const label = cleanName(state, name), used = new Set(stored(state).map(plan => plan.id));
  let number = used.size + 1;
  while (used.has(`plan-${number}`)) number++;
  const id = `plan-${number}`;
  const base = withPlans(state, [...stored(state), { id, name: label }]);
  const next = activate(base, id, currentProgram(state), date);
  for (const day of next.program.days) day.items.forEach((item, index) => {
    item.id = `${id}-item-${day.day}-${index + 1}`;
    if (item.progression) item.progressionSince = next.program.id;
    delete item.autoProgressionSession;
    for (const set of item.sets) set.rpe = null;
  });
  return next.state;
}

export function renamePlan(state, planId, name) {
  const label = cleanName(state, name, planId);
  return withPlans(state, stored(state).map(plan => plan.id === planId ? { ...plan, name: label } : plan));
}

// 刪除後要用哪一份：刪的是備用的就不變，刪正在用的就換到清單上另一份；只剩一份時沒有。
export function planAfterRemoval(state, planId) {
  const active = activePlanId(state);
  return planList(state).find(plan => planId === active ? plan.id !== planId : plan.id === active) ?? null;
}
// 只從清單拿掉；過去的訓練和當時的課表都還在。
export function removePlan(state, planId, date) {
  const next = planAfterRemoval(state, planId);
  if (!next) throw new Error(t('至少要留一份課表'));
  const switched = switchPlan(state, next.id, date);
  return withPlans(switched, stored(switched).map(({ programId, ...plan }) => plan.id === planId ? { ...plan, deleted: true }
    : programId ? { ...plan, programId } : plan));
}
