import { t } from './i18n.mjs';

const messages = {
  login: '正在建立本機資料，第一次需要一點時間，請勿關閉 App。',
  update: '正在更新 App，需要一點時間，完成後會自動重新開啟。',
};

export function loginDiagnostics(storage) {
  const stages = ['html', 'first', 'modules', 'exchangeStart', 'authenticated', 'duplicate', 'authError', 'database',
    'cloudRead', 'localWrite', 'complete', 'conflict', 'accountChoice', 'syncError', 'syncEnd',
    'focus', 'pageshow', 'visible', 'timeout', 'moduleError', 'databaseError', 'offline', 'peerComplete', 'savedReturn', 'reopen', 'pageReady'];
  const records = [];
  for (const key of Object.keys(storage).filter(key => key.startsWith('training-notebook-login-log-')).sort().slice(-20)) {
    try {
      const record = JSON.parse(storage.getItem(key));
      if (!Number.isFinite(record.started)) continue;
      const steps = Object.fromEntries(stages.filter(step => Number.isFinite(record.steps?.[step])).map(step => [step, record.steps[step]]));
      records.push({ started: record.started, standalone: record.standalone === true, controlled: record.controlled === true, steps });
    } catch { /* Skip an incomplete record. */ }
  }
  return records;
}

export function createProgress(render, timers = globalThis) {
  const active = new Map();
  function paint() {
    const visible = active.get('login') ?? active.get('update');
    render(visible ? { kind: visible.kind, value: visible.value, next: visible.next } : null);
  }
  function open(kind) {
    active.get(kind)?.close();
    let resolve, timer;
    const closed = new Promise(done => { resolve = done; });
    const task = {
      kind, value: 0, next: kind === 'login' ? 25 : 0, closed,
      advance(value, next = value) {
        if (active.get(kind) !== task || value < task.value) return;
        task.value = value;
        task.next = next;
        paint();
      },
      finish() {
        if (active.get(kind) === task && timer === undefined) {
          task.advance(100);
          timer = timers.setTimeout(task.close, 400);
        }
        return closed;
      },
      close() {
        if (active.get(kind) !== task) return;
        timers.clearTimeout(timer);
        active.delete(kind);
        paint();
        resolve();
      },
    };
    active.set(kind, task);
    paint();
    return task;
  }
  async function waitForLogin() {
    while (active.has('login')) await active.get('login').closed;
  }
  return { open, waitForLogin, closeLogin: () => active.get('login')?.close() };
}

export function progressDialog(dialog, background) {
  const text = dialog.querySelector('[role=status]');
  const track = dialog.querySelector('[role=progressbar]');
  const fill = track.firstElementChild;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let current, animation;
  function draw() {
    animation?.cancel();
    if (!current) return;
    const { value, next } = current;
    const from = `${value}%`;
    fill.style.width = from;
    if (!reduced.matches && next > value + 2) {
      animation = fill.animate([{ width: from }, { width: `${next - 2}%` }],
        { duration: current.kind === 'update' ? 45000 : 12000, easing: 'ease-out', fill: 'forwards' });
    }
  }
  reduced.addEventListener('change', draw);
  dialog.addEventListener('cancel', event => event.preventDefault());
  document.addEventListener('keydown', event => {
    if (dialog.open) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, true);
  document.addEventListener('click', event => {
    if (dialog.open && !dialog.contains(event.target)) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, true);
  return state => {
    if (!state) {
      current = null;
      animation?.cancel();
      if (dialog.open) dialog.close();
      background.removeAttribute('aria-busy');
      return;
    }
    if (current?.kind === state.kind && current.value === state.value && current.next === state.next) return;
    if (current?.kind !== state.kind) text.textContent = t(messages[state.kind]);
    current = state;
    track.setAttribute('aria-valuenow', String(state.value));
    dialog.removeAttribute('data-early');
    background.setAttribute('aria-busy', 'true');
    if (!dialog.open) dialog.showModal();
    draw();
  };
}
