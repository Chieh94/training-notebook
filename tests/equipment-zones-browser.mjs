import assert from 'node:assert/strict';
import { createState, currentProgram } from '../src/core.mjs';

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
  const initial = await readState();
  const legacy = createState(date);
  const moves = ['低背槓深蹲', '槓鈴臥推', '上斜啞鈴臥推'].map(name => legacy.exercises.find(move => move.name === name));
  const [squat, bench, db] = ['squat48', 'bench48', 'db48'].map(item);
  currentProgram(legacy).days[0].items = moves.map((move, index) => {
    move.restSeconds = 0;
    const id = ['squat48', 'bench48', 'db48'][index];
    return {id, exerciseId:move.id, sets:[1, 2].map(n => ({
      id:`${id}-${n}`, weight:index === 2 ? null : 100, value:5, rpe:null, warmup:false,
    }))};
  });
  const content = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).textContent.trim()`);
  const weights = selector => evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(selector)}), el => Number(el.dataset.weight))`);
  const dbRows = () => evaluate(`Array.from(document.querySelectorAll('${db} [data-row]'), el => el.dataset.row)`);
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
  await check('啞鈴清單與手打按所選分區顯示，25 lb 保存 11.34 kg、12 kg 原值往返歷史及週報', async () => {
    const rows = (await dbRows()).map(id => `[data-row="${id}"]`);
    const pick = ' [data-action=open-dumbbell]';
    await click(rows[0] + pick);
    assert.equal(await evaluate(`document.querySelector('${sheet} [name=equipmentZone]').value`), 'lb');
    assert.ok(!(await weights(sheet + ' [data-action=choose-dumbbell]')).includes(30));
    await click(choose(25));
    await waitFor(`!document.querySelector('${sheet}').open`);
    assert.equal(await content(rows[0] + pick), '25 lb');
    await click(rows[0] + ' [data-action=confirm-row]'); await saved();
    const actual = async () => (await readState()).sessions.at(-1).rows
      .filter(row => row.exercise.id === moves[2].id).map(row => row.actual.weight);
    assert.deepEqual(await actual(), [11.34, null]);
    await click(rows[1] + pick);
    await fill(sheet + ' [name=equipmentZone]', 'kg');
    await waitFor(`document.querySelector('${choose(7.5)}')`);
    await click(choose(12));
    await waitFor(`!document.querySelector('${sheet}').open`);
    assert.equal(await content(rows[1] + pick), '12 kg');
    assert.equal(await content(rows[0] + pick), '11.34 kg');
    await click(rows[1] + ' [data-action=confirm-row]'); await saved();
    assert.deepEqual(await actual(), [11.34, 12]);
    await click(rows[1] + pick);
    await click(sheet + ' [data-action=manual-dumbbell]');
    await fill(rows[1] + ' [data-actual=weight]', 12.75); await saved();
    assert.deepEqual(await actual(), [11.34, 12.75]);
    await click(rows[1] + ' [data-action=confirm-row]'); await saved();
    await click(rows[1] + pick); await click(choose(12));
    await waitFor(`!document.querySelector('${sheet}').open`);
    await click('[data-action=end-session]');
    await waitFor("document.querySelector('#session-summary').open");
    await click('[data-action=close-summary]');
    await click('[data-tab=history]'); await fill('#week-date', date);
    await click('[data-action=open-history-ai]');
    const report = await evaluate("document.querySelector('#weekly-markdown').value");
    await click('#settings-back');
    assert.match(report, /11\.34 kg/);
    assert.match(report, /12 kg/);
    assert.doesNotMatch(report, /25 lb/);
    await click('#history-list > summary');
    await click('#history-list [data-action=open-session]');
    assert.equal(await content(db + ' .set-columns .col-weight'), '單顆 kg');
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('${db} [data-actual=weight]'), e => e.valueAsNumber)`), [11.34, 12]);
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
    assert.equal(exported.schemaVersion, 5);
    assert.equal(exported.exercises.find(move => move.id === moves[2].id).equipmentZone, 'kg');
    assert.deepEqual(exported.profile.equipmentZones.squat, [20,10,5,2.5]);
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
