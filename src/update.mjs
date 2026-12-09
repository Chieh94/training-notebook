const unavailable = '暫時無法檢查更新，目前版本仍可繼續使用。';
const deadlines = { compare: 15000, install: 120000, takeover: 15000 };

export function createUpdates({ registration, workers, prepare, openProgress, checking, display, reload,
  waitForLogin = () => {}, online = () => navigator.onLine, timers = globalThis, limits = deadlines }) {
  let active;

  // Each phase owns its listeners. A late update, state change or controller change cannot finish a later attempt.
  function phase(owner, limit, subscribe) {
    return new Promise((resolve, reject) => {
      const scope = new AbortController();
      let timeout;
      function settle(callback, value) {
        if (scope.signal.aborted) return;
        scope.abort();
        timers.clearTimeout(timeout);
        callback(value);
      }
      const ok = value => settle(resolve, value);
      const fail = () => settle(reject, new Error('Update interrupted'));
      if (owner.aborted) { fail(); return; }
      owner.addEventListener('abort', fail, { once: true, signal: scope.signal });
      if (limit != null) timeout = timers.setTimeout(fail, limit);
      try { subscribe(ok, fail, scope.signal); } catch { fail(); }
    });
  }
  const ready = () => Boolean(workers.controller && registration?.waiting);
  function offer() { if (!active && ready()) display(null, true); }

  function compare(owner) {
    return phase(owner, limits.compare, (ok, fail, signal) => {
      const found = () => registration.waiting || registration.installing;
      registration.addEventListener('updatefound', () => { if (found()) ok(found()); }, { signal });
      if (found()) ok(found());
      else registration.update().then(() => ok(found()), fail);
    });
  }
  function installed(owner, worker) {
    return phase(owner, limits.install, (ok, fail, signal) => {
      const inspect = () => {
        if (worker.state === 'redundant') fail();
        else if (registration.waiting === worker) ok();
        else if (registration.installing !== worker) fail();
      };
      worker.addEventListener('statechange', inspect, { signal });
      registration.addEventListener('updatefound', inspect, { signal });
      inspect();
    });
  }
  function takeOver(owner, worker, progress) {
    return phase(owner, limits.takeover, (ok, fail, signal) => {
      workers.addEventListener('controllerchange', () => {
        if (workers.controller === worker) ok();
        else fail();
      }, { signal });
      worker.addEventListener('statechange', () => { if (worker.state === 'redundant') fail(); }, { signal });
      if (!online() || !workers.controller || registration.waiting !== worker) { fail(); return; }
      progress?.advance(95);
      worker.postMessage({ type: 'APPLY_UPDATE' });
    });
  }
  async function run(manual) {
    if (active) return;
    if (!registration || !online()) { display(unavailable, ready()); return; }
    const attempt = new AbortController();
    active = attempt;
    let progress;
    const wasControlled = Boolean(workers.controller);
    const waitingAtClick = registration.waiting;
    if (manual) checking(true);
    try {
      const worker = manual ? await compare(attempt.signal) : waitingAtClick;
      if (!worker) {
        if (manual) display('目前已是最新版本。', false);
        return;
      }
      if (!wasControlled || !workers.controller) return;
      if (worker !== waitingAtClick) {
        progress = openProgress();
        progress.advance(10, 85);
        await installed(attempt.signal, worker);
        progress.advance(85);
      }
      const allowed = await phase(attempt.signal, null, (ok, fail) => { Promise.resolve(prepare()).then(ok, fail); });
      if (!allowed) { display(null, ready()); return; }
      if (manual && !progress) progress = openProgress();
      await takeOver(attempt.signal, worker, progress);
      if (progress) await progress.finish();
      await waitForLogin();
      reload();
    } catch {
      display(unavailable, ready());
    } finally {
      progress?.close();
      active = null;
      if (manual) checking(false);
    }
  }
  registration?.addEventListener('updatefound', () => {
    const worker = registration.installing;
    if (!worker) return;
    const changed = () => {
      if (worker.state === 'installed') offer();
      if (['installed', 'activated', 'redundant'].includes(worker.state)) worker.removeEventListener('statechange', changed);
    };
    worker.addEventListener('statechange', changed);
    changed();
  });
  offer();
  return {
    check: () => run(true),
    apply: () => run(false),
    offline: () => active?.abort(),
    background() { if (registration && online() && !active) registration.update().then(offer, () => {}); },
  };
}
