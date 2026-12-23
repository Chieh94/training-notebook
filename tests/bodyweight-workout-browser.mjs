import assert from 'node:assert/strict';
import { createState, currentProgram, saveSession, startSession, updateRow } from '../src/core.mjs';

export async function checkBodyweightWorkout({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot, openSetting }) {
  const original = await readState();
  const fixture = createState('2026-11-20');
  const pull = fixture.exercises.find(move => move.name === '引體向上');
  pull.weightBasis = 'bodyweight';
  const assisted = fixture.exercises.find(move => move.name === '反手引體向上');
  const timer = fixture.exercises.find(move => move.name === '棒式');
  const timedBody = fixture.exercises.find(move => move.name === 'L 坐撐');
  assisted.weightBasis = 'assisted';
  timer.weightBasis = 'machine';
  const moves = [pull, assisted, timer, timedBody];
  for (const move of moves) move.restSeconds = 0;
  const day = currentProgram(fixture).days[0];
  day.items = moves.map(move => ({
    id: 'bw-item-' + move.id, exerciseId: move.id,
    sets: [1, 2].map(index => ({
      id: `bw-${move.id}-${index}`, value: move.mode === 'time' ? 30 : 6,
      weight: move === assisted ? 15 : null, rpe: null, warmup: false,
    })),
  }));
  const [bodyCard, assistedCard, timerCard, timedBodyCard] = day.items.map(item => `[data-item-id="${item.id}"]`);
  const load = async state => {
    await evaluate(`(async () => {
      const store = await (await import('./src/storage.mjs')).openStore();
      try { await store.save(${JSON.stringify(state)}); } finally { store.close(); }
    })()`);
    await send('Page.reload');
    await waitFor("document.querySelector('#start-form')");
  };
  const start = async date => {
    await click('[data-tab=training]');
    await fill('#start-form [name=day]', 1);
    await fill('#start-form [name=date]', date);
    await click('#start-form [type=submit]');
    await waitFor("document.querySelector('.session-row')");
  };
  const finish = async () => {
    await click('[data-action=end-session]');
    await waitFor("document.querySelector('#session-summary').open");
    await click('[data-action=close-summary]');
    await waitFor("document.querySelector('#start-form')");
  };
  const logWeight = async (date, weight) => {
    const state = await readState();
    state.bodyweights.push({id:'manual-'+date, date, value:weight, createdAt:date+'T08:00:00Z'});
    await load(state);
  };
  const reference = async (selector, expected, count) => {
    const cells = await evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(selector + ' [data-bodyweight-reference]')}), cell => ({
      label: cell.value,
      editable: cell.matches('input') && !cell.readOnly && !cell.disabled, placeholder: cell.placeholder,
    }))`);
    assert.equal(cells.length, count);
    for (const cell of cells) {
      const match = cell.label.match(/\d+(?:\.\d+)?/);
      assert.equal(match ? Number(match[0]) : null, expected, cell.label);
      if (expected === null) assert.deepEqual([cell.label, cell.placeholder], ['', '—']);
      assert.equal(cell.editable, true);
    }
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(selector + ' [data-actual=weight]')})`), null);
  };
  const confirm = async card => {
    await click(card + ' [data-action=confirm-row]');
    await saved();
    await waitFor(`document.querySelector(${JSON.stringify(card + ' .session-row.done')})`);
  };
  const latest = async () => (await readState()).sessions.at(-1);
  await check('徒手缺少體重仍可記次數、RPE；輔助保留公斤輸入、舊純計時沒有體重欄', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:1, mobile:true });
    await load(fixture); await start('2026-11-20');
    await reference(bodyCard, null, 2);
    await fill(bodyCard + ' [data-actual=value]', 7);
    await fill(bodyCard + ' [data-actual=rpe]', 7.5);
    await confirm(bodyCard);
    const body = (await latest()).rows[0];
    assert.deepEqual(body.actual, { weight:null, value:7, rpe:7.5 });
    assert.equal(body.confirmed, true);
    assert.equal(await evaluate(`document.querySelectorAll('${assistedCard} .session-row .set-rack-button').length`), 0);
    await fill(assistedCard + ' [data-actual=weight]', 0);
    await confirm(assistedCard);
    assert.equal((await latest()).rows.find(row => row.exercise.id === assisted.id).actual.weight, 0);
    assert.equal(await evaluate(`document.querySelector('${assistedCard} [data-bodyweight-reference]')`), null);
    assert.equal(await evaluate(`document.querySelector('${timerCard} :is([data-bodyweight-reference], [data-actual=weight])')`), null);
    await confirm(timerCard);
    assert.equal((await latest()).rows.find(row => row.exercise.id === timer.id).actual.weight, null);
    await finish();
  });
  await check('舊手動體重可供開訓帶入，變更本次體重、加組及臨時加做都沿用本場徒手體重', async () => {
    await logWeight('2026-11-21', 72.5); await start('2026-11-22');
    await reference(bodyCard, 72.5, 2);
    assert.equal(await evaluate(`document.querySelector('${bodyCard} .set-columns .col-weight').textContent`), '體重 kg');
    await reference(timedBodyCard, null, 0);
    assert.equal(await evaluate(`document.querySelector('${timedBodyCard} .col-weight')`), null);
    assert.equal(await evaluate(`document.querySelector('${timedBodyCard} .set-columns .col-value').textContent`), '秒');
    await fill(bodyCard + ' [data-actual=value]', 9);
    await fill(bodyCard + ' [data-actual=rpe]', 8.5);
    await confirm(bodyCard);
    assert.deepEqual((await latest()).rows[0].actual, { weight:72.5, value:9, rpe:8.5 });
    await finish();

    await logWeight('2026-11-23', 73.5); await start('2026-11-24');
    await reference(bodyCard, 73.5, 2);
    await fill('[data-session-field=bodyweight]', 74);
    await reference(bodyCard, 74, 2);
    await click(bodyCard + ' [data-action=use-previous]');
    await waitFor(`document.querySelector('${bodyCard} [data-actual=value]').value === '9'`);
    await reference(bodyCard, 74, 2);
    assert.equal(await evaluate(`document.querySelector('${bodyCard} [data-actual=rpe]').value`), '');
    await confirm(bodyCard);
    assert.deepEqual((await latest()).rows[0].actual, { weight:74, value:9, rpe:null });
    await click(bodyCard + ' [data-action=add-session-set]');
    await waitFor(`document.querySelectorAll('${bodyCard} .session-row').length === 3`);
    await reference(bodyCard, 74, 3);
    await fill('#extra-form [name=exerciseName]', pull.name);
    await click('#extra-form [type=submit]');
    await waitFor("document.querySelectorAll('.session-heading').length === 5");
    const extraCard = '.session-heading:nth-of-type(5)';
    await reference(extraCard, 74, 1);
    await fill(extraCard + ' [data-actual=value]', 5); await confirm(extraCard);
    const latestBodyRows = (await latest()).rows.filter(row => row.exercise.id === pull.id);
    assert.equal(latestBodyRows.length, 4);
    assert.ok(latestBodyRows.every(row => row.actual.weight === 74));
    assert.equal((await readState()).sessions[1].rows[0].actual.weight, 72.5);
    assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
    if (await evaluate("!document.querySelector('#rest-bar').hidden")) await click('[data-action=skip-rest]');
    await evaluate('window.scrollTo(0, 0)');
    await screenshot('bodyweight-auto.png');
    await fill('[data-session-field=bodyweight]', ''); await saved();
    await reference(bodyCard, 73.5, 3);
    await reference(extraCard, 73.5, 1);
    await reference(timedBodyCard, null, 0);
    const cleared = await latest();
    assert.equal(cleared.bodyweight, null);
    assert.ok(cleared.rows.filter(row => row.exercise.id === pull.id).every(row => row.actual.weight === 73.5));
    assert.equal(cleared.rows.find(row => row.exercise.id === assisted.id).actual.weight, 15);
    assert.equal(cleared.rows.find(row => row.exercise.id === timer.id).actual.weight, null);
  });
  await check('P357 點徒手組的體重就能改，整場同步、已確認組一起更新，下一場沿用', async () => {
    await load(fixture); await logWeight('2026-11-21', 87); await start('2026-11-22');
    await reference(bodyCard, 87, 2);
    const cell = bodyCard + ' [data-bodyweight-reference]';
    await fill(bodyCard + ' [data-actual=value]', 9); await confirm(bodyCard);
    assert.equal((await latest()).bodyweight, null);
    await fill(cell, 84.5); await saved();
    await reference(bodyCard, 84.5, 2);
    assert.equal(await evaluate("document.querySelector('[data-session-field=bodyweight]').value"), '84.5');
    let current = await latest();
    assert.equal(current.bodyweight, 84.5);
    assert.deepEqual(current.rows[0].actual, { weight:84.5, value:9, rpe:null });
    assert.equal(current.rows[0].confirmed, true);
    assert.equal(current.rows.find(row => row.exercise.id === assisted.id).actual.weight, 15);
    await fill(cell, -3);
    await reference(bodyCard, 84.5, 2);
    assert.equal((await latest()).bodyweight, 84.5);
    await fill(cell, ''); await saved();
    await reference(bodyCard, 87, 2);
    assert.equal((await latest()).bodyweight, null);
    await fill(cell, 84); await saved();
    await finish(); await start('2026-11-24');
    await reference(bodyCard, 84, 2);
    for (const width of [320, 390]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height:844, deviceScaleFactor:1, mobile:true });
      assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
    }
    await evaluate('window.scrollTo(0, 0)');
    await screenshot('bodyweight-tap-edit.png');
  });
  await check('重開舊徒手紀錄，原有重量不會顯示為自動帶入的體重', async () => {
    const legacy = startSession(fixture, 1, '2026-11-20', 'legacy-workout');
    for (const row of legacy.rows) delete row.bodyweightReference;
    legacy.rows[0] = updateRow(legacy.rows[0], { value:8, weight:15 }, true);
    legacy.ended = true;
    await load(saveSession(fixture, legacy));
    await click('[data-tab=history]'); await waitFor("(d => d && (d.open = true))(document.querySelector('#history-list'))");
    await click('#history-list [data-action=open-session]');
    assert.equal(await evaluate(`document.querySelector('${bodyCard} [data-bodyweight-reference]')`), null);
    assert.equal(await evaluate(`document.querySelector('${bodyCard} [data-actual=weight]')`), null);
    const previous = (await latest()).rows[0];
    assert.equal(previous.actual.weight, 15);
    assert.equal(Object.hasOwn(previous, 'bodyweightReference'), false);
    await load(original);
  });
}
