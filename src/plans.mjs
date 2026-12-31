// 備用課表（格式 26）。每一版課表以 planId 標明屬於哪一份，沒有標的是第一份；這裡只讀資料，切換與增減在 plan-switch.mjs。
//
// state.plans = [{ id, name, programId?, deleted? }]
//   name 空白是預設名稱；programId 是備用中的那一份最後一版（正在用的看 currentProgramId）；
//   刪除的只留名稱，過去的訓練才認得出來。

export const PLANS_VERSION = 26;
export const FIRST_PLAN = 'plan-1';
export const planIdOf = program => program?.planId ?? FIRST_PLAN;
export const activePlanId = state => planIdOf(state.programs.find(program => program.id === state.currentProgramId));
// 正在用的在原位置；只有一份時也回傳一份。
export const planList = state => state.plans?.filter(plan => !plan.deleted) ?? [{ id: FIRST_PLAN, name: '' }];
export const hasPlans = state => Boolean(state.plans);

export function planProgram(state, planId) {
  const id = planId === activePlanId(state) ? state.currentProgramId : planList(state).find(plan => plan.id === planId)?.programId;
  return state.programs.find(program => program.id === id);
}

// 內建課表的卡片編號帶著種類（standard-1-1、plan-2-beginner-1-1）；使用者自己的課表與複製出來的沒有。
const TEMPLATE_CARD = /^(?:plan-\d+-)?(beginner|standard|advanced)-\d+-\d+$/;
const templates = new WeakMap(); // 紀錄頁每場訓練都會問一次，同一份資料只查一遍。
export function planTemplate(state, planId) {
  if (!templates.has(state.programs)) templates.set(state.programs, new Map());
  const known = templates.get(state.programs);
  if (!known.has(planId)) known.set(planId, findTemplate(state, planId));
  return known.get(planId);
}
function findTemplate(state, planId) {
  for (const program of state.programs) {
    if (planIdOf(program) !== planId) continue;
    for (const day of program.days) for (const item of day.items) {
      const key = TEMPLATE_CARD.exec(item.id)?.[1];
      if (key) return key;
    }
  }
  return null;
}
// 沒改過名的課表：內建標準叫「標準」，其他是使用者自己的，叫「自訂」。
export const planName = (state, plan) => plan.name || (planTemplate(state, plan.id) === 'standard' ? '標準' : '自訂');

// 每一份目前那一版的編號：正在用的與備用的。
export const livePrograms = state => new Set([state.currentProgramId, ...planList(state).filter(plan => plan.programId).map(plan => plan.programId)]);

// 這場訓練屬於哪一份。只有一份時不必查。
export function sessionPlans(state) {
  if (!hasPlans(state)) return () => FIRST_PLAN;
  const programs = new Map(state.programs.map(program => [program.id, planIdOf(program)]));
  return session => programs.get(session.programId) ?? FIRST_PLAN;
}

// 合併兩邊的修改後，讓每一份備用課表都指到自己的版本。
export function normalizePlans(state) {
  if (!hasPlans(state)) return state;
  const active = activePlanId(state), programs = new Map(state.programs.map(program => [program.id, program]));
  const plans = state.plans.flatMap(({ programId, deleted, ...plan }) => {
    if (plan.id === active) return [plan];
    if (deleted) return [{ ...plan, deleted }];
    if (programs.has(programId) && planIdOf(programs.get(programId)) === plan.id) return [{ ...plan, programId }];
    const last = state.programs.findLast(program => planIdOf(program) === plan.id && !program.autoClearedRpe);
    return last ? [{ ...plan, programId: last.id }] : [];
  });
  // 有訓練或版本屬於某一份，名單裡就要認得它。
  for (const id of new Set([active, ...state.programs.map(planIdOf)])) {
    if (!plans.some(plan => plan.id === id)) plans.push({ id, name: '', ...(id === active ? {} : { deleted: true }) });
  }
  return { ...state, plans };
}
