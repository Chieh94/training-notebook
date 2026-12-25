export const DAY_NAME_LENGTH = 20;

// 名稱附在編號後面，空白就是沒有名稱。「|」是 AI 回覆格式的分隔符號，換成「/」。
export const cleanDayName = value => String(value ?? '').replace(/[|｜]/g, '/').replace(/\s+/g, ' ').trim().slice(0, DAY_NAME_LENGTH).trim();
export const validDayName = value => typeof value === 'string' && value !== '' && value === cleanDayName(value);

// 這個編號的訓練日在某一版課表裡的名稱；過去的訓練看它當時那一版。
export const dayNameIn = (program, day) => program?.days.find(entry => entry.day === day)?.name ?? '';
export const sessionDayName = (state, session) => dayNameIn(state.programs.find(program => program.id === session.programId), session.day);

export function renamedDay(day, value) {
  const { name, ...rest } = day, next = cleanDayName(value);
  return next ? { ...rest, name: next } : rest;
}

// 卡片和組都換新編號，兩天的升降重才不會互相算進去。
export function copiedDay(source, day, newId) {
  const copy = { ...structuredClone(source), day };
  for (const card of copy.items) {
    card.id = newId('item');
    delete card.progressionSince;
    delete card.autoProgressionSession;
    for (const set of card.sets) { set.id = newId('set'); set.rpe = null; }
  }
  return copy;
}
