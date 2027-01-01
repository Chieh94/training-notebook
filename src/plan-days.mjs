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
