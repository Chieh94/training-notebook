import assert from 'node:assert/strict';
import {cardControls} from './beginner-controls-browser.mjs';
import { currentProgram } from '../src/core.mjs';
import { legacyState } from './fixtures.mjs';

const date = '2026-12-03';
const item = id => `[data-item-id="${id}"]`;
const sheet = '#dumbbell-picker';
const choose = weight => `${sheet} [data-action=choose-dumbbell][data-weight="${weight}"]`;

async function importFile(evaluate, waitFor, openSetting, backup) {
  await openSetting('backups');
  await evaluate(`(() => {
    const form = document.querySelector('#import-form');
    const transfer = new DataTransfer();
    transfer.items.add(new File([${JSON.stringify(JSON.stringify(backup))}], 'zones.json', {type:'application/json'}));
    form.elements.backup.files = transfer.files;
    document.querySelector('#notice').textContent = '';
    form.requestSubmit();
  })()`);
  await waitFor("document.querySelector('#notice').textContent.includes('匯入完成')");
}

export async function checkEquipmentWorkout({check, evaluate, send, waitFor, click, fill, saved, readState, openSetting}) {
  const controls=cardControls({click,fill,waitFor});
  const initial = await readState();
  const legacy = legacyState(date);
  const exercises = [
    {id:'squat48', name:'低背槓深蹲', weights:[100, 100]},
    {id:'bench48', name:'槓鈴臥推', weights:[100, 100]},
    {id:'db48', name:'胸靠划船', weights:[null, null]},
    {id:'incline48', name:'上斜啞鈴臥推', weights:[9.07, 11.34], zone:'lb'},
  ];
  const [squat, bench, db, incline] = exercises.map(({id}) => item(id));
  currentProgram(legacy).days[0].items = exercises.map(({id, name, weights, zone}) => {
    const move = legacy.exercises.find(exercise => exercise.name === name);
    move.restSeconds = 0;
    if (zone) move.equipmentZone = zone;
    return {id, exerciseId:move.id, sets:weights.map((weight, n) => ({
      id:`${id}-${n + 1}`, weight, value:5, rpe:null, warmup:false,
    }))};
  });
  const content = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).textContent.trim()`);
  const weights = selector => evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(selector)}), el => Number(el.dataset.weight))`);
  const rowSelectors = card => evaluate(`Array.from(document.querySelectorAll('${card} [data-row]'), el => '[data-row="' + el.dataset.row + '"]')`);
  let exported;
  await check('舊格式 5 匯入後使用預設架區，器材勾選與動作設定立即套用到訓練卡和試算', async () => {
    await importFile(evaluate, waitFor, openSetting, legacy);
    await click('[data-tab=training]');
    await fill('#start-form [name=day]', 1);
    await fill('#start-form [name=date]', date);
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    const plate = ' .plate-toggle';
    assert.equal(await content(squat + plate), '每邊 25＋15');
    assert.equal(await content(bench + plate), '每邊 25＋15');
    await openSetting('equipment');
    await evaluate(`(() => {
      for (const row of document.querySelectorAll('[data-plate]')) {
        const weight = Number(row.querySelector('[name=plateWeight]').value);
        if (![20, 10, 5, 2.5].includes(weight)) row.querySelector('[name=squat]').click();
      }
    })()`);
    const lb = '[data-dumbbell-zone=lb]';
    const kg = '[data-dumbbell-zone=kg]';
    assert.deepEqual(await weights(lb + ' [data-weight]'), Array.from({length:20}, (_, i) => 5 * (i+1)));
    assert.deepEqual(await weights(kg + ' [data-weight]'), Array.from({length:25}, (_, i) => 2 * (i+1)));
    await click(lb + ' [data-weight="30"]');
    await fill(kg + ' [name=newDumbbell]', 7.5);
    await click(kg + ' [data-action=add-dumbbell]');
    await click('#profile-form [type=submit]'); await saved();
    await click('[data-tab=training]');
    assert.equal(await content(squat + plate), '每邊 20×2');
    assert.equal(await content(bench + plate), '每邊 25＋15');
    await fill(squat + ' [data-actual=weight]', 105);
    assert.equal(await content(squat + plate), '每邊 20×2＋2.5');
    await click(squat + plate);
    assert.deepEqual(await weights('#plate-result [data-weight]'), [20,2.5]);
    await fill('#plate-calculator [name=equipmentZone]', 'bench');
    await waitFor("document.querySelector('#plate-result [data-weight=\"25\"]')");
    await click('[data-action=close-plates]');
    await click('[data-tab=plan]');
    await click('[data-item="squat48"] .plan-menu summary');
    await click('[data-item="squat48"] [data-action=plan-exercise-settings]');
    assert.equal(await evaluate("document.querySelector('#exercise-form [name=equipmentZone]').value"), 'bench');
    await fill('#exercise-form [name=equipmentZone]', 'squat');
    await click('#exercise-form [type=submit]');
    await waitFor("!document.querySelector('#exercise-dialog').open");
    await click('[data-tab=training]');
    assert.equal(await content(squat + plate), '每邊 20×2＋2.5');
  });
  await check('上斜啞鈴臥推以磅顯示，另一動作可切公斤，結束摘要、歷史及週報依各自訓練分區顯示', async () => {
    const rows = await rowSelectors(db);
    const inclineRows = await rowSelectors(incline);
    const pick = ' [data-action=open-dumbbell]';
    assert.equal(await content(incline + ' .set-columns .col-weight'), '啞鈴 lb ⌄');
    assert.equal(await content(inclineRows[0] + pick), '20 lb ⌄');
    assert.equal(await content(inclineRows[1] + pick), '25 lb ⌄');
    for (const row of inclineRows) {
      await click(row + ' [data-action=confirm-row]'); await saved();
    }
    await click(rows[0] + pick);
    assert.match(await content(sheet+' [data-zone-field]'),/lb$/);
    assert.ok(!(await weights(sheet + ' [data-action=choose-dumbbell]')).includes(30));
    await click(choose(25));
    await waitFor(`!document.querySelector('${sheet}').open`);
    assert.equal(await content(rows[0] + pick), '25 lb ⌄');
    await click(rows[0] + ' [data-action=confirm-row]'); await saved();
    const actual = async () => (await readState()).sessions.at(-1).rows
      .filter(row => row.itemId === 'db48').map(row => row.actual.weight);
    assert.deepEqual(await actual(), [11.34, 11.34], 'P303 確認後帶入下一組');
    await controls.unit(db,'kg'); await click(rows[1]+pick);
    await waitFor(`document.querySelector('${choose(7.5)}')`);
    await click(choose(12));
    await waitFor(`!document.querySelector('${sheet}').open`);
    assert.equal(await content(rows[1] + pick), '12 kg ⌄');
    assert.equal(await content(rows[0] + pick), '25 lb ⌄');
    await click(rows[1] + ' [data-action=confirm-row]'); await saved();
    assert.deepEqual(await actual(), [11.34, 12]);
    await controls.manual(rows[1],12.75); await saved();
    assert.deepEqual(await actual(), [11.34, 12.75]);
    await click(rows[1] + ' [data-action=confirm-row]'); await saved();
    await click(rows[1] + pick); await click(choose(12));
    await waitFor(`!document.querySelector('${sheet}').open`);
    await click('[data-action=end-session]');
    await waitFor("document.querySelector('#session-summary').open");
    const summary = await content('#session-summary');
    assert.match(summary, /上斜啞鈴臥推.*25 lb/);
    assert.doesNotMatch(summary, /胸靠划船/, '25 lb 與 12 kg 各是該分區的第一筆，不能跨分區標 PR');
    await click('[data-action=close-summary]');
    await click('[data-tab=plan]');
    await click('[data-item="incline48"] .plan-menu summary');
    await click('[data-item="incline48"] [data-action=plan-exercise-settings]');
    await fill('#exercise-form [name=equipmentZone]', 'kg');
    await click('#exercise-form [type=submit]');
    await waitFor("!document.querySelector('#exercise-dialog').open");
    assert.equal((await readState()).exercises.find(move => move.name === '上斜啞鈴臥推').equipmentZone, 'kg');
    await click('[data-tab=history]'); await fill('#week-date', date);
    await click('[data-action=open-history-ai]');
    const report = await evaluate("document.querySelector('#weekly-markdown').value");
    await click('#settings-back');
    assert.match(report, /胸靠划船[^\n]*25 lb/);
    assert.match(report, /胸靠划船[^\n]*12 kg/);
    assert.match(report, /上斜啞鈴臥推[^\n]*20 lb/);
    assert.match(report, /上斜啞鈴臥推[^\n]*25 lb/);
    await waitFor("(d => d && (d.open = true))(document.querySelector('#history-list'))");
    await click('#history-list [data-action=open-session]');
    assert.equal(await content(db + ' .set-columns .col-weight'), '啞鈴 kg ⌄');
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('${db} [data-action=open-dumbbell]'), e => e.textContent.trim())`), ['25 lb ⌄', '12 kg ⌄']);
    assert.equal(await content(incline + ' .set-columns .col-weight'), '啞鈴 lb ⌄');
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('${incline} [data-action=open-dumbbell]'), e => e.textContent.trim())`), ['20 lb ⌄', '25 lb ⌄']);
    await fill(inclineRows[1] + ' [data-actual=value]', 6); await saved();
    const inclineKg = async () => (await readState()).sessions.at(-1).rows.filter(row => row.itemId === 'incline48').map(row => row.actual.weight);
    assert.deepEqual(await inclineKg(), [9.07, 11.34]);
    await controls.manual(inclineRows[1],27); await saved();
    assert.deepEqual(await inclineKg(), [9.07, 12.25]);
    await click('[data-tab=history]'); await click('[data-action=open-history-ai]');
    assert.match(await evaluate("document.querySelector('#weekly-markdown').value"), /上斜啞鈴臥推[^\n]*27 lb/);
    await openSetting('backups');
    // 讀取正式匯出按鈕建立的 Blob，保留測試在隔離的瀏覽器內。
    exported = await evaluate(`(async () => {
      const createURL = URL.createObjectURL;
      const downloadClick = HTMLAnchorElement.prototype.click;
      let backupFile;
      try {
        URL.createObjectURL = file => { backupFile = file; return createURL.call(URL, file); };
        HTMLAnchorElement.prototype.click = () => {};
        document.querySelector('[data-action=export-json]').click();
      } finally {
        URL.createObjectURL = createURL;
        HTMLAnchorElement.prototype.click = downloadClick;
      }
      return JSON.parse(await backupFile.text());
    })()`);
    assert.equal(exported.schemaVersion, 23, 'P302 下載備份省略組快照，格式 23');
    assert.equal(exported.sessions.at(-1).cardMeasures.db48.weightUnit,'kg');
    assert.equal(exported.exercises.find(move => move.name === '胸靠划船').equipmentZone,legacy.exercises.find(move=>move.name==='胸靠划船').equipmentZone);
    assert.deepEqual(exported.profile.equipmentZones.squat, [20,10,5,2.5]);
  });
  await check('舊版未結束的啞鈴訓練沿用可選分區，續練存檔後保留磅數', async () => {
    const backup = structuredClone(exported);
    const session = backup.sessions.at(-1);
    session.ended = false;
    backup.exercises.find(move => move.name === '上斜啞鈴臥推').equipmentZone = 'lb';
    for (const entry of [...session.plannedItems, ...session.rows]) {
      if (!entry.exercise) continue; // P302：省略的組快照讀取時由課表項目補回。
      delete entry.exercise.equipmentZone;
      delete entry.exercise.recordedDumbbellUnit;
    }
    await importFile(evaluate, waitFor, openSetting, backup);
    await click('[data-tab=training]'); await click('.home-hero [data-action=open-session]');
    assert.equal(await content(db + ' .set-columns .col-weight'), '啞鈴 kg ⌄');
    assert.equal(await content(incline + ' .set-columns .col-weight'), '啞鈴 lb ⌄');
    await click(incline + ' [data-action=confirm-row]'); await saved();
    const recorded = (await readState()).sessions.at(-1).rows.filter(row => row.itemId === 'incline48');
    assert.deepEqual(recorded.map(row => [row.exercise.equipmentZone, row.actual.weight]), [['lb', 9.07], ['lb', 12.25]]);
  });
  await check('離開進行中訓練後改共用啞鈴分區，續練更新選單與成績，課表覆寫的分區獨立', async () => {
    const backup = structuredClone(exported);
    backup.sessions.at(-1).ended = false;
    backup.exercises.find(move => move.name === '上斜啞鈴臥推').equipmentZone = 'lb';
    // 胸靠划船以槓鈴為共用器材，這天的課表則指定啞鈴，訓練中已選公斤。
    const rowMove = backup.exercises.find(move => move.name === '胸靠划船');
    Object.assign(rowMove, {weightBasis:'barbell', equipmentZone:'squat'});
    currentProgram(backup).days[0].items.find(item => item.id === 'db48').weightBasis = 'dumbbell';
    await importFile(evaluate, waitFor, openSetting, backup);
    await click('[data-tab=training]'); await click('.home-hero [data-action=open-session]');
    assert.equal(await content(incline + ' .set-columns .col-weight'), '啞鈴 lb ⌄');
    await click('[data-action=leave-session]');
    await click('[data-tab=plan]');
    await click('[data-item="incline48"] .plan-menu summary');
    await click('[data-item="incline48"] [data-action=plan-exercise-settings]');
    await fill('#exercise-form [name=equipmentZone]', 'kg');
    await click('#exercise-form [type=submit]'); await waitFor("!document.querySelector('#exercise-dialog').open");
    await click('[data-tab=training]'); await click('.home-hero [data-action=open-session]');
    assert.equal(await content(incline + ' [data-action=open-dumbbell]'), '20 lb ⌄');
    await click(incline + ' [data-action=open-dumbbell]');
    assert.match(await content('#dumbbell-picker [data-zone-field]'),/lb$/);
    await click('[data-action=close-dumbbell]');
    assert.equal(await content(db + ' .set-columns .col-weight'), '啞鈴 kg ⌄');
    await click(incline + ' [data-action=confirm-row]'); await saved();
    const savedSession = (await readState()).sessions.at(-1);
    assert.equal(savedSession.plannedItems.find(item => item.id === 'incline48').exercise.equipmentZone, 'lb');
    const sets = savedSession.rows.filter(row => row.itemId === 'incline48');
    assert.deepEqual(sets.map(row => [row.exercise.equipmentZone, row.actual.weight]), [['lb', 9.07], ['lb', 12.25]]);
    await importFile(evaluate, waitFor, openSetting, initial);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
  });
  return exported;
}

export async function checkEquipmentSync({check, evaluate, waitFor, openSetting, click, synced, cloudFixture, readState}, backup) {
  await check('分區備份檔匯入、上傳，再從不同本機內容下載，設定、動作分區及實際公斤全數保留', async () => {
    const blank = await readState();
    const roundTrip = data => ({
      zones:data.profile.equipmentZones,
      exercises:data.exercises.filter(move => move.equipmentZone).map(({id,equipmentZone}) => [id,equipmentZone]),
      weights:data.sessions.at(-1).rows.map(row => row.actual.weight),
    });
    const upload = async data => {
      await importFile(evaluate, waitFor, openSetting, data);
      await openSetting('cloud'); await click('[data-action=cloud-sync]'); await synced();
    };
    await upload(backup);
    const uploaded = cloudFixture.rows.get(cloudFixture.accounts.b.id).data;
    assert.deepEqual(roundTrip(uploaded), roundTrip(backup));
    await upload(blank);
    assert.equal((await readState()).sessions.length, 0);
    cloudFixture.seed('b', uploaded);
    await click('[data-action=cloud-sync]');
    await waitFor(async () => (await readState()).sessions.length === backup.sessions.length);
    await synced();
    assert.deepEqual(roundTrip(await readState()), roundTrip(backup));
  });
}
