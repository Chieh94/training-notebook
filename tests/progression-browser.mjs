import assert from 'node:assert/strict';
import { initializeActivePlan, createState, currentProgram, currentProgression, exportWeekly, reviseProgram, saveSession, sessionSummary, startSession, updateRow } from '../src/core.mjs';
import { bodyweightPlan, legacyState, recordBodyweightSets } from './fixtures.mjs';
import { dumbbellWeightFields } from '../src/plates.mjs';

export async function checkProgression({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot }) {
  const original = await readState();
  const load = async state => {
    await evaluate(`(async () => {const s=await (await import('./src/storage.mjs')).openStore();
      try {await s.save(${JSON.stringify(state)})} finally {s.close()}})()`);
    await send('Page.reload');
    await waitFor("document.querySelector('#start-form')");
  };
  const trigger = name => `[data-action="${name}"]`;
  const itemButton = (id, action) => `[data-item="${id}"] [data-action="${action}"]`;
  const initialized = initializeActivePlan(legacyState('2026-12-01'), '2026-12-01');
  const disabledDays = structuredClone(currentProgram(initialized).days);
  for (const day of disabledDays) for (const card of day.items) delete card.progression;
  const fixture = reviseProgram(initialized, disabledDays, '2026-12-01');
  const [first, second] = currentProgram(fixture).days[0].items;
  const firstCard = `[data-item="${first.id}"]`;
  const hint = firstCard + ' .plan-suggestion';
  const openReason = async id => {
    const card=`[data-item="${id}"]`;
    if (!await evaluate(`document.querySelector('${card} .plan-menu').open`)) await click(card+' .plan-menu summary');
    await click(card+' [data-action=progression-preferences]');
  };
  const openRule = async id => {
    const card=`[data-item="${id}"]`;
    if (!await evaluate(`document.querySelector('${card} .plan-menu').open`)) await click(card+' .plan-menu summary');
    await click(card+' .plan-menu [data-action=progression-item]');
  };
  const verifyHintContrast = async (selector = hint) => {
    const luminance = rgb => {
      const [r, g, b] = rgb.match(/[\d.]+/g).map(value => Number(value) / 255)
        .map(s => s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4);
      return .2126 * r + .7152 * g + .0722 * b;
    };
    for (const scheme of ['dark', 'light']) {
      await send('Emulation.setEmulatedMedia', { features:[{name:'prefers-color-scheme', value:scheme}] });
      // 按鈕背景有 120 ms 轉場；等轉場結束再量，才是使用者實際看到的配色。
      await evaluate(`Promise.all(document.querySelector('${selector}').getAnimations().map(a => a.finished)).then(() => true)`);
      const colors = await evaluate(`(() => {
        const style = getComputedStyle(document.querySelector('${selector}'));
        return [style.color, style.borderInlineStartColor, style.backgroundColor];
      })()`);
      const [ink, edge, background] = colors.map(luminance);
      const contrast = a => (Math.max(a, background) + .05) / (Math.min(a, background) + .05);
      assert.ok(contrast(ink) >= 4.5 && contrast(edge) >= 3, scheme + ': ' + colors.join(' '));
    }
  };
  try {
    const currentMachine = { unit: 'lb', step: 5 };
    const assistedPlan = () => bodyweightPlan('雙槓撐體（胸）', { weight: 20, target: 12, exercise: { restSeconds: 0 },
      card: { weightBasis: 'assisted', assistanceMachine: currentMachine, availableAssistance: currentMachine,
        progression: { role: 'accessory', overrides: { step: 5, failCount: 3 } } } });
    const openAssistance = async () => {
      await click('[data-item="bw-slot"] .plan-menu summary');
      await openRule('bw-slot');
    };
    const ruleSubmit = '#progression-form [type=submit]';
    const ruleClosed = "!document.querySelector('#exercise-dialog').open";
    const optIn = '[name=applyAssistanceToCard]';
    for (const applyNow of [false, true]) {
      const expected = applyNow ? 10 : 15;
      await check(`P199 ${applyNow ? '套用本卡新級距' : '只改下次轉入設定'}，開訓仍為輔助 20 lb，三組各 12 下 RPE 8 後建議 ${expected} lb`, async () => {
        const initial = assistedPlan();
        await load(initial); await click('[data-tab=plan]'); await openAssistance();
        assert.equal(await evaluate(`document.querySelector('${optIn}').checked`), false);
        await fill('[name=equipmentAssistStep]', 10);
        if (applyNow) await click(optIn);
        assert.equal(await evaluate("document.querySelector('[data-assistance-loads]').hidden"), true);
        await click(ruleSubmit); await waitFor(ruleClosed);
        assert.deepEqual(currentProgram(await readState()), currentProgram(initial));
        await click(trigger('save-plan')); await saved();
        const { days } = currentProgram(await readState());
        const card = days[0].items[0];
        assert.deepEqual(card.sets, currentProgram(initial).days[0].items[0].sets);
        assert.deepEqual(days[1], currentProgram(initial).days[1]);
        assert.equal(card.availableAssistance.step, 10);
        assert.equal(card.assistanceMachine.step, applyNow ? 10 : 5);
        assert.deepEqual(card.progression.overrides, applyNow ? { failCount: 3 } : { step: 5, failCount: 3 });
        await click('[data-tab=training]'); await fill('#start-form [name=day]', 1); await click('#start-form [type=submit]');
        const next = '[data-item-id="bw-slot"] .session-row:not(.done)';
        for (let i = 0; i < 3; i++) {
          assert.equal(await evaluate(`document.querySelector('${next} [data-actual=weight]').value`), '20');
          await fill(next + ' [data-actual=value]', 12); await fill(next + ' [data-actual=rpe]', 8);
          await click(next + ' [data-action=confirm-row]'); await saved();
          await waitFor(`document.querySelectorAll('[data-item-id="bw-slot"] .session-row.done').length === ${i + 1}`);
        }
        await click(trigger('end-session')); await waitFor("document.querySelector('#session-summary').open");
        await click(trigger('close-summary')); await waitFor("document.querySelector('#start-form')"); await click('[data-tab=plan]');
        assert.equal(await evaluate("document.querySelector('[data-item=\"bw-slot\"] .plan-suggestion strong').textContent"),
          `減少輔助量至 ${expected} lb`);
      });
    }
    await check('P199 換機台須重填實際量，取消可還原，套用 10 kg 後原 20 lb 紀錄與其他日保留', async () => {
      const initial = recordBodyweightSets(assistedPlan());
      await load(initial); await click('[data-tab=plan]'); await openAssistance();
      const newLoad = '[data-new-assistance]';
      const unit = '[name=equipmentAssistUnit]';
      await fill(unit, 'kg'); await fill('[name=equipmentAssistStep]', 2.5);
      assert.ok(await evaluate("document.querySelector('[data-assistance-loads]').hidden"));
      await click(optIn);
      assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-new-assistance]'), input => input.value)"), ['']);
      await click(ruleSubmit);
      assert.ok(await evaluate("document.querySelector('#exercise-dialog').open && document.querySelector('[data-new-assistance]').validity.valueMissing"));
      await fill(newLoad, 10); await fill(unit, 'lb'); await fill(unit, 'kg');
      assert.equal(await evaluate("document.querySelector('[data-new-assistance]').value"), '');
      await fill(newLoad, 13); await click('#progression-form [data-action=close-dialog]'); await waitFor(ruleClosed);
      await openAssistance();
      assert.equal(await evaluate("document.querySelector('[name=equipmentAssistUnit]').value"), 'lb');
      assert.equal(await evaluate("document.querySelector('[name=applyAssistanceToCard]').checked"), false);
      await fill(unit, 'kg'); await fill('[name=equipmentAssistStep]', 2.5);
      await click(ruleSubmit); await waitFor(ruleClosed);
      await click(trigger('save-plan')); await saved();
      const preset = currentProgram(await readState());
      assert.deepEqual(preset.days[0].items[0].availableAssistance, { unit: 'kg', step: 2.5 });
      assert.deepEqual(preset.days[0].items[0].assistanceMachine, currentMachine);
      await openAssistance(); await click(optIn); await fill(newLoad, 10);
      await click(ruleSubmit); await waitFor(ruleClosed);
      assert.deepEqual(currentProgram(await readState()), preset);
      await click(trigger('save-plan')); await saved();
      const changed = await readState(), plan = currentProgram(changed);
      assert.deepEqual(plan.days[0].items[0].assistanceMachine, { unit: 'kg', step: 2.5 });
      assert.deepEqual(changed.sessions, initial.sessions);
      assert.deepEqual(plan.days[1], currentProgram(initial).days[1]);
      await click('[data-tab=training]'); await fill('#start-form [name=day]', 1); await click('#start-form [type=submit]');
      assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.session-row [data-actual=weight]'), input => input.value)"), ['10','10','10']);
      await click(trigger('confirm-row')); await saved();
      const [oldSession, newSession] = (await readState()).sessions;
      assert.deepEqual(oldSession.rows.map(r => r.actual.weightLb), [20, 20, 20]);
      assert.deepEqual(newSession.plannedItems[0].progression.equipment, { kind: 'assisted', unit: 'kg', step: 2.5 });
      assert.deepEqual(newSession.rows.map(r => [r.target.weight, r.target.weightLb]), [[10,undefined],[10,undefined],[10,undefined]]);
    });
    await check('P197 雙槓器材只在本卡儲存後生效，預覽採機台單位，填實際輔助量才可套用', async () => {
      const initial = bodyweightPlan('雙槓撐體（胸）', {
        card: { weightBasis: 'weighted', externalUnit: 'lb', loadPrompt: false }, weight: 0, target: 9, warmup: 2.5,
      });
      const miss = { reps: [8, 8, 7] };
      const ready = recordBodyweightSets(recordBodyweightSets(initial, miss), { ...miss, date: '2026-12-02' });
      const open = '[data-item="bw-slot"] .plan-suggestion.reduce';
      const rule = () => openRule('bw-slot');
      const closed = "!document.querySelector('#exercise-dialog').open";
      await load(ready); await click('[data-tab=plan]'); await click(open);
      assert.equal(await evaluate("document.querySelector('[name=progressionChoice]').options.length"), 1);
      assert.match(await evaluate("document.querySelector('[name=progressionChoice]').textContent"), /減為 2 個正式組/);
      await evaluate("document.querySelector('#exercise-dialog').close()"); await waitFor(closed);
      await rule();
      assert.equal(await evaluate("document.querySelector('[name=hasAssistanceEquipment]').checked"), false);
      await click('[name=hasAssistanceEquipment]');
      await click('#progression-form [data-action=close-dialog]'); await waitFor(closed);
      await rule();
      assert.equal(await evaluate("document.querySelector('[name=hasAssistanceEquipment]').checked"), false);
      await click('[name=hasAssistanceEquipment]');
      await fill('[name=equipmentAssistUnit]', 'kg'); await fill('[name=equipmentAssistStep]', 2.5);
      await click('#progression-form [type=submit]'); await waitFor(closed);
      assert.equal((await readState()).schemaVersion, 19);
      assert.equal(currentProgram(await readState()).days[0].items[0].availableAssistance, undefined);
      await click(trigger('save-plan')); await saved();
      const configured = await readState();
      const days = currentProgram(configured).days;
      assert.equal(configured.schemaVersion, 19);
      assert.deepEqual(days[0].items[0].availableAssistance, { unit: 'kg', step: 2.5 });
      assert.equal(days[0].items[0].loadPrompt, false);
      assert.deepEqual(days[1], currentProgram(initial).days[1]);
      await click(open);
      const choices = await evaluate("Array.from(document.querySelector('[name=progressionChoice]').options, o => o.textContent)");
      assert.deepEqual(choices, ['轉為機台輔助', '減為 2 個正式組']);
      assert.equal(await evaluate("document.querySelector('[name=externalUnit]').value"), 'kg');
      assert.equal(await evaluate("document.querySelector('[name=assistanceStep]').value"), '2.5');
      assert.equal(await evaluate("document.querySelector('[name=externalLoad]').value"), '');
      const submit = '#progression-apply-form [type=submit]';
      assert.ok(await evaluate(`document.querySelector('${submit}').disabled`));
      await fill('[name=externalLoad]', 10);
      const diff = await evaluate("document.querySelector('[data-progression-diff]').textContent");
      assert.match(diff, /額外負重 0 lb/);
      assert.match(diff, /輔助 10 kg/);
      await evaluate("document.querySelector('#exercise-dialog').close()"); await waitFor(closed);
      assert.deepEqual(await readState(), configured);
      await click(open); await fill('[name=externalLoad]', 10); await click(submit); await saved(); await waitFor(closed);
      const after = await readState();
      const [warm, work] = currentProgram(after).days[0].items;
      assert.deepEqual(warm.sets[0], days[0].items[0].sets[0]);
      assert.deepEqual(work.assistanceMachine, { unit: 'kg', step: 2.5 });
      assert.deepEqual(work.sets.map(s => [s.weight, s.value]), [[10, 9], [10, 9], [10, 9]]);
      assert.deepEqual(after.sessions, ready.sessions);
    });
    await check('P197 純徒手首次使用須選機台單位，取消器材後只提示減組', async () => {
      const initial = bodyweightPlan('伏地挺身', { card: { availableAssistance: {} } });
      const miss = { reps: [8, 8, 7], bodyweight: 70 };
      const ready = recordBodyweightSets(recordBodyweightSets(initial, miss), { ...miss, date: '2026-12-02' });
      await load(ready); await click('[data-tab=plan]');
      const open = '[data-item="bw-slot"] .plan-suggestion.reduce';
      await click(open);
      assert.equal(await evaluate("document.querySelector('[name=externalUnit]').value"), '');
      await fill('[name=externalLoad]', 10);
      assert.ok(await evaluate("document.querySelector('#progression-apply-form [type=submit]').disabled"));
      await fill('[name=externalUnit]', 'lb'); await fill('[name=externalLoad]', 10);
      assert.match(await evaluate("document.querySelector('[data-progression-diff]').textContent"), /輔助 10 lb/);
      await evaluate("document.querySelector('#exercise-dialog').close()");
      await openRule('bw-slot');
      assert.ok(await evaluate("document.querySelector('[name=loadPrompt]').checked"));
      await click('[name=hasAssistanceEquipment]'); await click('#progression-form [type=submit]');
      await click(trigger('save-plan')); await saved(); await click(open);
      assert.deepEqual(await evaluate("Array.from(document.querySelector('[name=progressionChoice]').options, o => o.textContent)"), ['減為 2 個正式組']);
      assert.equal(currentProgram(await readState()).days[0].items[0].availableAssistance, undefined);
      await evaluate("document.querySelector('#exercise-dialog').close()");
    });
    await check('P195 徒手升孔使用土黃邊，預覽補較高孔位與減組，確認後只改本卡', async () => {
      const initial = bodyweightPlan('反向划船');
      const miss = { reps: [8, 8, 7], holes: [6, 6, 6] };
      const state = recordBodyweightSets(recordBodyweightSets(initial, miss), { ...miss, date: '2026-12-02' });
      await load(state);
      await click('[data-tab=plan]');
      const hint = '[data-item="bw-slot"] .plan-suggestion.reduce';
      assert.match(await evaluate(`document.querySelector('${hint}').textContent`), /升高一孔/);
      await click(hint);
      const submit = '#progression-apply-form [type=submit]';
      assert.equal(await evaluate("document.querySelector('[data-hole-input]').hidden"), false);
      assert.ok(await evaluate(`document.querySelector('${submit}').disabled`));
      await fill('[name=progressionChoice]', 1);
      assert.equal(await evaluate("document.querySelector('[data-hole-input]').hidden"), true);
      assert.equal(await evaluate(`document.querySelector('${submit}').disabled`), false);
      await fill('[name=progressionChoice]', 0);
      await fill('[name=nextHole]', 8);
      const diff = await evaluate("document.querySelector('[data-progression-diff]').textContent");
      assert.match(diff, /槓位 6/);
      assert.match(diff, /槓位 8/);
      await click(submit); await saved(); await waitFor("!document.querySelector('#exercise-dialog').open");
      const next = currentProgram(await readState());
      assert.ok(next.days[0].items[0].sets.every(s => s.rackPosition === 8 && s.value === 8));
      assert.deepEqual(next.days[1], currentProgram(initial).days[1]);
    });
    await check('P196 引體依序卸重、重新累計與切換機台，預覽取消和磅制原值', async () => {
      const initial = bodyweightPlan('反手引體向上', { card: { weightBasis: 'weighted', externalUnit: 'lb' }, weight: 5, warmup: 2.5 });
      const miss = { reps: [8, 8, 7] };
      const loaded = recordBodyweightSets(recordBodyweightSets(initial, miss), { ...miss, date: '2026-12-02' });
      const open = '[data-item="bw-slot"] .plan-suggestion.reduce';
      const submit = '#progression-apply-form [type=submit]';
      await load(loaded); await click('[data-tab=plan]'); await click(open);
      assert.match(await evaluate("document.querySelector('[data-progression-diff]').textContent"), /額外負重 0 lb/);
      assert.doesNotMatch(await evaluate("document.querySelector('[name=progressionChoice]').textContent"), /機台輔助/);
      await click(submit); await saved(); await waitFor("!document.querySelector('#exercise-dialog').open");
      const zero = await readState();
      const once = recordBodyweightSets(zero, { ...miss, date: '2026-12-03' });
      await load(once); await click('[data-tab=plan]');
      assert.equal(await evaluate(`document.querySelector('${open}')`), null);
      const ready = recordBodyweightSets(once, { ...miss, date: '2026-12-04' });
      await load(ready);
      const beforePreview = await readState();
      await click('[data-tab=plan]'); await click(open);
      assert.equal(await evaluate("document.querySelector('[name=externalUnit]').value"), 'lb');
      assert.equal(await evaluate("document.querySelector('[name=externalUnit]').disabled"), false);
      assert.ok(await evaluate(`document.querySelector('${submit}').disabled`));
      await fill('[name=externalLoad]', 10.125); await fill('[name=assistanceStep]', 5);
      assert.match(await evaluate("document.querySelector('[data-progression-diff]').textContent"), /輔助 10\.125 lb/);
      await fill('[name=externalUnit]', 'kg');
      assert.equal(await evaluate("document.querySelector('[name=externalLoad]').value"), '');
      await evaluate("document.querySelector('#exercise-dialog').close()");
      assert.deepEqual(await readState(), beforePreview);
      await click(open); await fill('[name=externalLoad]', 10.125); await fill('[name=assistanceStep]', 5);
      await click(submit); await saved(); await waitFor("!document.querySelector('#exercise-dialog').open");
      const result = await readState();
      const [warm, work] = currentProgram(result).days[0].items;
      assert.equal(result.schemaVersion, 19);
      assert.deepEqual([warm.weightBasis, warm.sets[0].weightLb], ['weighted', 2.5]);
      assert.deepEqual(work.assistanceMachine, { unit: 'lb', step: 5 });
      assert.ok(work.sets.every(s => s.inputWeightBasis === 'assisted' && s.weightLb === 10.125));
    });
    await check('零輔助以原磅數預覽，保留熱身、取消與連按確認只存一版', async () => {
      const state = recordBodyweightSets(bodyweightPlan('引體向上', {
        exercise: { machineUnit: 'lb', machineStep: 5 }, weight: 5, warmup: 15,
      }), { loads: [0, 0, 0] });
      await load(state);
      await click('[data-tab=plan]');
      const open = '[data-item="bw-slot"] .plan-suggestion';
      const form = '#progression-apply-form';
      await click(open);
      assert.equal(await evaluate("document.querySelector('[name=externalUnit]').value"), 'lb');
      assert.equal(await evaluate("document.querySelector('[name=externalUnit]').disabled"), true);
      assert.ok(await evaluate("document.querySelector('#progression-apply-form [type=submit]').disabled"));
      await evaluate("document.querySelector('#exercise-dialog').close()");
      await waitFor("!document.querySelector('#exercise-dialog').open");
      await click(open);
      for (const type of ['rawKeyDown', 'keyUp']) {
        await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      }
      await waitFor("!document.querySelector('#exercise-dialog').open");
      assert.equal((await readState()).programs.length, state.programs.length);
      await click(open);
      await fill('[name=externalLoad]', 5.125);
      const diff = await evaluate("document.querySelector('[data-progression-diff]').textContent");
      assert.match(diff, /額外負重 5.125 lb/);
      assert.match(diff, /輔助 15 lb/);
      await evaluate("document.querySelector('#exercise-dialog').close()");
      assert.equal((await readState()).programs.length, state.programs.length);
      await click(open); await fill('[name=externalLoad]', 5.125);
      await evaluate("(() => { const b = document.querySelector('#progression-apply-form [type=submit]'); b.click(); b.click(); })()");
      await saved(); await waitFor("!document.querySelector('#exercise-dialog').open");
      const after = await readState();
      assert.equal(after.programs.length, state.programs.length + 1);
      const [warm, work] = currentProgram(after).days[0].items;
      assert.equal(warm.sets[0].inputWeightBasis, 'assisted');
      assert.ok(work.sets.every(s => s.weightLb === 5.125 && s.value === 8));
      assert.deepEqual(currentProgram(after).days[1], currentProgram(state).days[1]);
    });
    await check('板凳撐體逐卡開啟、預覽停用與重開 App', async () => {
      const state = recordBodyweightSets(bodyweightPlan('板凳撐體'));
      const hint = '[data-item="bw-slot"] .plan-suggestion';
      await load(state); await click('[data-tab=plan]');
      assert.equal(await evaluate(`document.querySelector('${hint}')`), null);
      await openRule('bw-slot');
      assert.equal(await evaluate("document.querySelector('[name=loadPrompt]').checked"), false);
      await click('[name=loadPrompt]'); await click('#progression-form [type=submit]');
      await click(trigger('save-plan')); await saved();
      await click(hint);
      assert.equal(await evaluate("document.querySelector('[name=externalUnit]').disabled"), false);
      await fill('[name=externalLoad]', 2.5);
      assert.match(await evaluate("document.querySelector('[data-progression-diff] td').textContent"), /徒手 × 8 下/);
      await click('[data-action=mute-load-prompt]'); await saved();
      await waitFor("!document.querySelector('#exercise-dialog').open");
      await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
      await click('[data-tab=plan]');
      assert.equal(await evaluate(`document.querySelector('${hint}')`), null);
      assert.equal(currentProgram(await readState()).days[0].items[0].loadPrompt, false);
    });
    await check('新課表全域開關只在儲存後生效，暫停時加入清單動作仍保留角色，個別停用可跨開關保存', async () => {
      const fresh = createState('2026-12-06');
      const excluded = currentProgram(fresh).days[0].items[0];
      const chestRow = fresh.exercises.find(move => move.name === '胸靠划船');
      await load(fresh);
      await click('[data-tab=plan]');
      assert.equal(await evaluate("document.querySelector('.plan-suggestion')"), null);
      assert.equal(await evaluate("[...document.querySelectorAll('[data-action=progression-preview]')].some(button => button.checkVisibility())"), false);
      await openRule(excluded.id);
      await fill('[name=progressionRole]', 'off');
      await click('#progression-form [type=submit]');
      await click(trigger('save-plan')); await saved();

      const toggle = 'input[role=switch][name=progressionEnabled]';
      const open = async () => { await click('[data-tab=profile]'); await click(trigger('progression-defaults')); };
      const save = async () => { await click('#progression-form [type=submit]'); await click(trigger('save-plan')); await saved(); };
      await open();
      assert.ok(await evaluate(`document.querySelector('${toggle}').checked`));
      await screenshot('global-progression-on.png');
      await click(toggle);
      assert.ok(await evaluate("document.querySelector('#progression-switch-hint .when-off').getClientRects().length"));
      await screenshot('global-progression-off.png');
      await click('#progression-form [data-action=close-dialog]');
      await open();
      assert.ok(await evaluate(`document.querySelector('${toggle}').checked`));
      await click(toggle); await save();
      assert.equal(currentProgram(await readState()).progressionDefaults.enabled, false);
      assert.equal(await evaluate("document.querySelectorAll('[data-action=progression-preview]').length"), 0);

      await click(trigger('choose-plan-exercise')); await fill('#exercise-search', chestRow.name);
      await click(`[data-action=pick-exercise][data-id="${chestRow.id}"]`);
      const addedId = await evaluate('document.activeElement.dataset.item');
      await click(trigger('save-plan')); await saved();
      const paused = currentProgram(await readState());
      assert.equal(paused.days[0].items.find(item => item.id === addedId).progression.role, 'accessory');
      await open(); await click(toggle); await save();
      const resumed = currentProgram(await readState());
      assert.notEqual(resumed.progressionDefaults.enabled, false);
      assert.deepEqual(paused.days, resumed.days);
      assert.ok(!resumed.days[0].items.find(item => item.id === excluded.id).progression);
      assert.ok(await evaluate(`!!document.querySelector('${itemButton(addedId, 'progression-preferences')}')`));
    });

    await check('設定可直接開啟全域升降重規則，取消留在設定，確認後回課表儲存既有草稿', async () => {
      await load(fixture);
      await click('[data-tab=profile]');
      await click(trigger('progression-defaults'));
      assert.equal(await evaluate("document.querySelector('#progression-form [type=submit]').textContent"), '前往課表儲存');
      await fill('[name="main.increment"]', 4);
      await click('#progression-form [type=submit]');
      const draftReps = `[data-item="${first.id}"] [data-plan-field=value]`;
      await fill(draftReps, 14);
      await click('[data-tab=profile]');
      await click(trigger('progression-defaults'));
      await fill('[name="main.increment"]', 6);
      await click('#progression-form [data-action=close-dialog]');
      assert.ok(await evaluate("!!document.querySelector('.settings-list')"));
      await click(trigger('progression-defaults'));
      assert.equal(await evaluate(`document.querySelector('[name="main.increment"]').valueAsNumber`), 4);
      await fill('[name="main.increment"]', 5);
      await click('#progression-form [type=submit]');
      assert.equal(await evaluate("document.querySelector('[data-tab=plan]').getAttribute('aria-current')"), 'page');
      assert.notEqual(await evaluate('document.activeElement.dataset.action'), 'save-plan');
      assert.equal(await evaluate(`document.querySelector('${draftReps}').valueAsNumber`), 14);
      assert.deepEqual((await readState()).programs, fixture.programs);
      await click(trigger('save-plan')); await saved();
      const result = currentProgram(await readState());
      assert.equal(result.progressionDefaults.main.increment, 5);
      assert.equal(result.days[0].items[0].sets[0].value, 14);
    });

    for (const viewport of [{ width: 390, height: 844, mobile: true }, { width: 1024, height: 768, mobile: false }]) {
      const input = viewport.mobile ? '手機觸控' : '桌面鍵盤';
      await check('P198 ' + input + '從全域規則左上角關閉，表單捲到底仍可取消未存修改', async () => {
        await load(fixture); await click('[data-tab=profile]');
        const before = await readState();
        const opener = trigger('progression-defaults');
        const close = '.progression-dialog-heading [data-action=close-dialog]';
        const increment = '[name="main.increment"]';
        const closePosition = () => evaluate(`(() => {
          const dialog = document.querySelector('#exercise-dialog');
          const button = dialog.querySelector('${close}');
          const box = button.getBoundingClientRect(), frame = dialog.getBoundingClientRect();
          const x = box.left + box.width / 2, y = box.top + box.height / 2;
          return { x, y, width: box.width, height: box.height, left: box.left - frame.left, top: box.top - frame.top,
            reachable: button.contains(document.elementFromPoint(x, y)) };
        })()`);
        try {
          await send('Emulation.setDeviceMetricsOverride', { ...viewport, deviceScaleFactor: 1 });
          await evaluate(`document.querySelector('${opener}').focus()`);
          await click(opener);
          assert.equal(await evaluate(`document.querySelector('${close}').getAttribute('aria-label')`), '關閉');
          const start = await closePosition();
          assert.ok(start.reachable && start.width >= 44 && start.height >= 44);
          assert.ok(start.left >= 0 && start.left < 44 && start.top >= 0 && start.top < 44);
          if (viewport.mobile) await screenshot('p198-global-rules-close.png');
          const originalValue = await evaluate(`document.querySelector('${increment}').value`);
          await fill(increment, 6);
          const scroll = await evaluate(`(() => {
            const form = document.querySelector('#progression-form');
            form.scrollTop = form.scrollHeight;
            return form.scrollTop;
          })()`);
          assert.ok(scroll > 0);
          assert.deepEqual(await closePosition(), start);
          if (viewport.mobile) {
            await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
            await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start.x, y: start.y }] });
            await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          } else {
            await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', windowsVirtualKeyCode: 9 });
            await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', windowsVirtualKeyCode: 9 });
            await evaluate(`document.querySelector('${close}').focus()`);
            const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
            await send('Input.dispatchKeyEvent', { ...key, type: 'keyDown', text: '\r' });
            await send('Input.dispatchKeyEvent', { ...key, type: 'keyUp' });
          }
          await waitFor("!document.querySelector('#exercise-dialog').open");
          if (viewport.mobile) await waitFor("document.activeElement.dataset.action !== 'progression-defaults'");
          else assert.equal(await evaluate('document.activeElement.dataset.action'), 'progression-defaults');
          assert.ok(await evaluate("!!document.querySelector('.settings-list')"));
          await click(opener);
          assert.equal(await evaluate(`document.querySelector('${increment}').value`), originalValue);
          assert.equal(await evaluate("document.querySelector('#progression-form').scrollTop"), 0);
          await click(close);
          assert.deepEqual(await readState(), before);
        } finally {
          await send('Emulation.setTouchEmulationEnabled', { enabled: false });
          await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
        }
      });
    }

    await check('升降重全域與卡片覆寫可留在草稿、還原及儲存；只套用到指定訓練日', async () => {
      await load(fixture); await click('[data-tab=plan]');
      await click(trigger('progression-defaults'));
      await fill('[name="main.successCount"]', 3);
      await click('#progression-form [type=submit]');
      await openRule(first.id);
      await fill('[name=progressionRole]', 'main');
      assert.equal(await evaluate("document.querySelector('[name=\"main.successCount\"]').placeholder"), '3');
      await fill('[name="main.easyRpe"]', 9);
      await click('#progression-form [type=submit]');
      await waitFor("!document.querySelector('#progression-form [data-dialog-error]').hidden");
      await click(trigger('inherit-progression'));
      await fill('[name="main.increment"]', 5);
      await click('#progression-form [type=submit]');
      assert.deepEqual(currentProgram(await readState()).progressionDefaults, currentProgram(fixture).progressionDefaults);
      await click(trigger('save-plan')); await saved();
      const result = currentProgram(await readState());
      assert.equal(result.progressionDefaults.main.successCount, 3);
      assert.deepEqual(result.days[0].items[0].progression, {role:'main', overrides:{increment:5}});
      assert.ok(!result.days[0].items[1].progression);
      await openRule(first.id);
      await click(trigger('inherit-progression'));
      await click('#progression-form [type=submit]');
      await click(trigger('save-plan')); await saved();
      assert.deepEqual(currentProgram(await readState()).days[0].items[0].progression.overrides, {});
    });

    await check('舊肩推卡首次啟用直接沿用全域 2.5 kg，可取消、自訂或恢復全域', async () => {
      await load(fixture);
      await click('[data-tab=plan]');
      await click('[data-action=select-plan-day][data-day="4"]');
      const [bench, press] = currentProgram(fixture).days[3].items;
      const saveRule = async () => {
        await click('#progression-form [type=submit]');
        await click(trigger('save-plan'));
        await saved();
      };
      const increment = '#progression-form [data-rule-field=increment]:enabled';
      const fieldValue = () => evaluate(`document.querySelector('${increment}').value`);
      const cancel = '#progression-form [data-action=close-dialog]';

      await openRule(bench.id);
      await fill('[name=progressionRole]', 'main');
      assert.equal(await fieldValue(), '');
      await click(cancel);
      assert.equal(await evaluate(`document.querySelector('[data-item="${press.id}"] .plan-equipment')`), null);
      await openRule(press.id);
      await fill('[name=progressionRole]', 'main');
      assert.equal(await fieldValue(), '');
      await click(cancel);
      // Reopen the same fixed-barbell card with an accessory role.
      await openRule(press.id);
      await fill('[name=progressionRole]', 'accessory');
      assert.equal(await fieldValue(), '');
      await click(cancel);
      assert.deepEqual((await readState()).programs, fixture.programs);

      await openRule(press.id);
      await fill('[name=progressionRole]', 'main');
      assert.equal(await fieldValue(), '');
      assert.equal(await evaluate(`document.querySelector('${increment}').placeholder`), '2.5');
      await saveRule();
      await click('[data-tab=history]');
      await click(trigger('open-history-ai'));
      assert.match(await evaluate("document.querySelector('#weekly-markdown').value"), /加重幅度 2\.5 kg/);
      await click('[data-tab=plan]');
      await openRule(press.id);
      await fill(increment, 3);
      await saveRule();
      await openRule(press.id);
      assert.equal(await fieldValue(), '3');
      await click(trigger('inherit-progression'));
      await saveRule();
      await openRule(press.id);
      assert.equal(await fieldValue(), '');
      assert.equal(await evaluate(`document.querySelector('${increment}').placeholder`), '2.5');
      await click(cancel);
    });

    await check('器械與輔助機選 lb 時級距必填且須為正數，補填後可儲存', async () => {
      for (const [basis, day, id] of [['machine',3,'exercise-11'], ['assisted',2,'exercise-6']]) {
        const card = currentProgram(fixture).days[day-1].items.find(item => item.exerciseId === id);
        await load(fixture); await click('[data-tab=plan]');
        await click(`[data-action=select-plan-day][data-day="${day}"]`);
        await click(`[data-item="${card.id}"] .plan-menu summary`);
        await click(itemButton(card.id, 'plan-exercise-settings'));
        await fill('#exercise-form [name=weightBasis]', basis);
        await fill('#exercise-form [name=machineUnit]', 'lb');
        await evaluate('window.confirm = () => true');
        const before = await readState();
        for (const invalid of ['', 0]) {
          await fill('#exercise-form [name=machineStep]', invalid);
          await click('#exercise-form [type=submit]');
          assert.ok(await evaluate(`document.querySelector('#exercise-dialog').open && (
            document.querySelector('#exercise-form [name=machineStep]:invalid') !== null ||
            document.querySelector('#exercise-form [data-dialog-error]:not([hidden])') !== null)`));
          assert.deepEqual(await readState(), before);
        }
        await fill('#exercise-form [name=machineStep]', 5);
        await click('#exercise-form [type=submit]');
        await waitFor("!document.querySelector('#exercise-dialog').open");
        const move = (await readState()).exercises.find(entry => entry.id === id);
        assert.deepEqual([move.weightBasis, move.machineUnit, move.machineStep], [basis, 'lb', 5]);
      }
    });

    const days = structuredClone(currentProgram(fixture).days);
    days[0].items[0].progression = {role:'main'};
    days[0].items[1].progression = {role:'accessory'};
    days[0].items[0].sets.forEach(set => { set.weight = 60; });
    const configured = reviseProgram(fixture, days, '2026-12-02');
    const session = startSession(configured, 1, '2026-12-03');
    session.rows = session.rows.map(row => row.itemId === first.id ? updateRow(row, {rpe: 7}, true) : row);
    const complete = saveSession(configured, {...session, ended:true});
    let squatState = createState('2026-12-01');
    squatState.profile.plates = [{ weight:20, pairs:3 }, { weight:2.5, pairs:2 }, { weight:1.25, pairs:1 }];
    const squatDays = structuredClone(currentProgram(squatState).days);
    const squat = squatDays[0].items[0];
    for (const set of squat.sets) set.weight = 105;
    squatState = reviseProgram(squatState, squatDays, '2026-12-02');
    const squatSession = startSession(squatState, 1, '2026-12-03');
    squatSession.rows = squatSession.rows.map(row => row.itemId === squat.id ? updateRow(row, { rpe:7.5 }, true) : row);
    const finishedSquat = saveSession(squatState, { ...squatSession, ended:true });
    const squatCard = `[data-item="${squat.id}"]`;
    const squatHint = squatCard + ' .plan-suggestion';
    const pathButton = path => `[data-progression-path="${path}"]`;
    const pressPath = async path => {
      const point = await evaluate(`(() => {const r=document.querySelector('${pathButton(path)}').getBoundingClientRect();
        return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      for (const type of ['mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent', {type,...point,button:'left',clickCount:1});
    };
    const optionLabels = () => evaluate("Array.from(document.querySelectorAll('.progression-option span'), span => span.textContent)");
    const selectedLabel = () => evaluate("document.querySelector('.progression-option input:checked + span')?.textContent");
    const chooseOption = position => click(`.progression-option:nth-child(${position}) input`);
    await check('自動套用逐卡選加重或加反覆，可還原且儲存後同一場只採用一次', async () => {
      for (const path of ['weight','reps']) {
        await load(finishedSquat); await click('[data-tab=plan]');
        await click(squatHint);
        assert.equal(await evaluate("document.querySelector('[name=autoProgression]').checked"),false);
        await evaluate("document.querySelector('#exercise-dialog').close()");
        await openReason(squat.id); await click('[name=autoProgression]');
        await fill('[name=preferredPath]',path); await click('#progression-preferences-form [type=submit]');
        await click(trigger('save-plan')); await saved();
        const opted = await readState();
        const oldCard = currentProgram(opted).days[0].items[0];
        assert.equal(oldCard.autoProgression,path);
        assert.deepEqual(oldCard.sets,squat.sets);
        const undo = itemButton(squat.id,'undo-auto-progression');
        await waitFor(`document.querySelector('${undo}')`);
        await click(undo);
        assert.deepEqual((await readState()).programs,opted.programs);
        await send('Page.reload'); await waitFor("document.querySelector('#start-form')"); await click('[data-tab=plan]');
        await waitFor(`document.querySelector('${undo}')`);
        await click(trigger('save-plan')); await saved();
        const applied = await readState(), card=currentProgram(applied).days[0].items[0];
        assert.equal(card.autoProgressionSession,squatSession.id);
        assert.deepEqual(card.sets.map(set=>[set.weight,set.value]), path==='weight'
          ? Array(5).fill([110,3]) : [[105,4],[105,4],[105,4],[105,3]]);
        assert.deepEqual(applied.sessions,finishedSquat.sessions);
        await send('Page.reload'); await waitFor("document.querySelector('#start-form')"); await click('[data-tab=plan]');
        assert.equal(await evaluate(`document.querySelector('${undo}')`),null);
        await openReason(squat.id); await click('[name=autoProgression]'); await click('#progression-preferences-form [type=submit]');
        await click(trigger('save-plan')); await saved();
        assert.equal(currentProgram(await readState()).days[0].items[0].autoProgression,undefined);
        await load(opted); await click('[data-tab=plan]'); await click(undo); await click(trigger('save-plan')); await saved();
        const skipped=currentProgram(await readState()).days[0].items[0];
        assert.deepEqual(skipped.sets,oldCard.sets);
        assert.equal(skipped.autoProgressionSession,squatSession.id);
        assert.equal(await evaluate(`document.querySelector('${undo}')`),null);
      }
    });
    await check('105 kg 深蹲兩邊切換均預選第一項，四個選項的對照與套用處方逐組相符', async () => {
      await send('Emulation.setEmulatedMedia', { features:[{name:'prefers-color-scheme',value:'light'}] });
      for (const [path, position, weight, reps] of [
        ['weight', 1, 110, [3,3,3,3,3]], ['weight', 2, 107.5, [3,3,3,3,3]],
        ['reps', 1, 105, [4,4,4,3]], ['reps', 2, 105, [4,4,4,4]],
      ]) {
        await load(finishedSquat); await click('[data-tab=plan]');
        assert.equal(await evaluate(`document.querySelector('${squatHint} strong').textContent`), '加重至 110 kg，或增加反覆');
        await click(squatHint);
        assert.deepEqual(await optionLabels(), ['110 kg，5 × 3', '107.5 kg，5 × 3']);
        assert.equal(await selectedLabel(), '110 kg，5 × 3');
        await chooseOption(2); await pressPath('reps');
        assert.deepEqual(await optionLabels(), ['105 kg，4／4／4／3 下','105 kg，4 × 4']);
        assert.equal(await selectedLabel(), '105 kg，4／4／4／3 下');
        if (path === 'weight') {
          await pressPath('weight');
          assert.equal(await selectedLabel(), '110 kg，5 × 3');
        }
        await chooseOption(position);
        assert.doesNotMatch(await evaluate("document.querySelector('#exercise-dialog').innerText"), /RPE|連續達標|未完成|[%％]|總量|計算說明/);
        const result = currentProgression(finishedSquat, 1, squat.id, '2026-12-03').result;
        const chosen = result.choices.find(choice => choice.sets.length === reps.length &&
          choice.sets.every((s,i) => s.weight === weight && s.value === reps[i]));
        assert.ok(exportWeekly(finishedSquat, '2026-12-03', '2026-12-03').includes(chosen.workSummary));
        const preview = await evaluate("Array.from(document.querySelectorAll('[data-progression-diff] tbody td:last-child'), cell => cell.textContent)");
        assert.deepEqual(preview, Array.from({ length:5 }, (_, i) => i < reps.length ? `${weight} kg × ${reps[i]} 下` : '（刪除此組）'));
        if (position === 1) {
          await evaluate("Promise.all(document.querySelector('#exercise-dialog').getAnimations({subtree:true}).map(a => a.finished)).then(() => true)");
          await screenshot(`progression-153-dialog-${path}.png`);
        }
        await click('#progression-apply-form [type=submit]'); await saved();
        const after = await readState();
        assert.deepEqual(currentProgram(after).days[0].items[0].sets.map(set => [set.weight, set.value]), reps.map(rep => [weight, rep]));
        assert.deepEqual(after.sessions, finishedSquat.sessions);
      }
    });
    await check('全域可設四階、單卡可覆寫三階，預覽逐列顯示重量及組次，確認才寫入所選重量', async () => {
      const three = structuredClone(days);
      for (const set of three[0].items[0].sets) set.weight = 100;
      await load(reviseProgram(fixture, three, '2026-12-02'));
      await click('[data-tab=plan]'); await click(trigger('progression-defaults'));
      const section = '[data-rule-role=main] .progression-steps';
      await click(section + ' summary');
      const field = name => `[name="main.${name}"]`;
      await evaluate(`document.querySelector('${section}').scrollIntoView({block:'center'})`);
      assert.ok(await evaluate(`document.querySelector('${section}').scrollWidth <= document.querySelector('${section}').clientWidth`));
      await screenshot('progression-multi-step-settings.png');
      for (const [key,value] of Object.entries({multiStepRpe:6,maxSteps:2,preferredIncreasePct:5,maxIncreasePct:10})) {
        assert.equal(await evaluate(`document.querySelector('${field(key)}').valueAsNumber`),value);
      }
      await fill(field('maxSteps'),4); await fill(field('maxIncreasePct'),4);
      await click('#progression-form [type=submit]');
      await waitFor("!document.querySelector('#progression-form [data-dialog-error]').hidden");
      await fill(field('maxIncreasePct'),10); await click('#progression-form [type=submit]');
      await click(trigger('save-plan')); await saved();
      await click(firstCard + ' .plan-menu summary'); await openRule(first.id);
      await click(section + ' summary');
      assert.equal(await evaluate(`document.querySelector('${field('maxSteps')}').placeholder`),'4');
      await fill(field('maxSteps'),3);
      await click('#progression-form [type=submit]'); await click(trigger('save-plan')); await saved();
      const configured = await readState(), plan = currentProgram(configured);
      assert.equal(plan.progressionDefaults.main.maxSteps,4);
      assert.equal(plan.days[0].items[0].progression.overrides.maxSteps,3);
      const lift = startSession(configured,1,'2026-12-04');
      lift.rows = lift.rows.map(row=>row.itemId===first.id ? updateRow(row,{rpe:6},true) : row);
      await load(saveSession(configured,{...lift,ended:true})); await click('[data-tab=plan]');
      assert.match(await evaluate(`document.querySelector('${hint} strong').textContent`),/加重至 105 kg/);
      await click(hint);
      assert.deepEqual(await optionLabels(), [105,102.5,107.5].map(weight => `${weight} kg，${first.sets.filter(s => !s.warmup).length} × ${first.sets.find(s => !s.warmup).value}`));
      await chooseOption(3);
      assert.match(await evaluate("document.querySelector('[data-progression-diff]').textContent"),/107.5 kg/);
      await screenshot('progression-three-step-preview.png');
      assert.equal(currentProgram(await readState()).days[0].items[0].sets[0].weight,100);
      await click('#progression-apply-form [type=submit]'); await saved();
      const after=await readState();
      assert.equal(currentProgram(after).days[0].items[0].sets[0].weight,107.5);
      assert.equal(after.sessions[0].rows[0].actual.weight,100);
    });
    await check('輔助啞鈴 25 → 30 lb，繼承上限預選，單卡明訂同值須手選，確認才儲存', async () => {
      let state = createState('2026-12-01');
      const plans = structuredClone(currentProgram(state).days);
      const db = plans[1].items[2];
      for (const set of db.sets) Object.assign(set, dumbbellWeightFields(25,'lb'), {value:12});
      state = reviseProgram(state,plans,'2026-12-02');
      const lift = startSession(state,2,'2026-12-03');
      lift.rows = lift.rows.map(row=>row.itemId===db.id ? updateRow(row,{value:12,rpe:9},true) : row);
      const finished = saveSession(state,{...lift,ended:true});
      for (const custom of [false,true]) {
        const nextPlans = structuredClone(currentProgram(finished).days);
        nextPlans[1].items[2].progression.overrides.maxIncreasePct = 10;
        const before = custom ? reviseProgram(finished,nextPlans,'2026-12-04') : finished;
        await load(before); await click('[data-tab=plan]'); await click('[data-action=select-plan-day][data-day="2"]');
        const prompt = `[data-item="${db.id}"] .plan-suggestion`;
        assert.equal(await evaluate(`document.querySelector('${prompt} strong').textContent`), custom ? '下一個重量 30 lb' : '加重至 30 lb');
        await click(prompt);
        const submit = '#progression-apply-form [type=submit]';
        assert.equal(await evaluate(`document.querySelector('${submit}').disabled`), custom);
        assert.equal(await selectedLabel(), custom ? undefined : '30 lb，3 × 8');
        assert.ok(await evaluate(`document.querySelector('${pathButton('reps')}').disabled`));
        assert.equal(await evaluate("document.querySelector('#progression-path-reason').textContent"), '已達次數上限 12 下');
        await click('#progression-apply-form [data-action=progression-item]');
        await waitFor("document.querySelector('[name=progressionRole]').value==='accessory'");
        await click('#progression-form [data-action=close-dialog]');
        assert.deepEqual((await readState()).programs, before.programs);
        await click(prompt);
        if (custom) await chooseOption(1);
        assert.doesNotMatch(await evaluate("document.querySelector('#exercise-dialog').innerText"), /總量|[%％]|最高 RPE/);
        await click(submit); await saved();
        const after = await readState();
        assert.equal(after.programs.length,before.programs.length+1);
        assert.deepEqual(currentProgram(after).days[1].items[2].sets.map(s=>[s.weightLb,s.value]),[[30,8],[30,8],[30,8]]);
        assert.deepEqual(after.sessions,before.sessions);
      }
    });
    await check('輔助動作未到上限時停用加重，顯示達標條件並套用原重的逐組反覆', async () => {
      let state = createState('2026-12-01');
      const plans = structuredClone(currentProgram(state).days);
      const db = plans[1].items[2];
      for (const set of db.sets) Object.assign(set, dumbbellWeightFields(20,'lb'), {value:10});
      state = reviseProgram(state,plans,'2026-12-02');
      const lift = startSession(state,2,'2026-12-03');
      lift.rows = lift.rows.map(row => row.itemId === db.id ? updateRow(row,{value:10,rpe:8},true) : row);
      await load(saveSession(state,{...lift,ended:true}));
      await click('[data-tab=plan]'); await click('[data-action=select-plan-day][data-day="2"]');
      const prompt = `[data-item="${db.id}"] .plan-suggestion`;
      assert.equal(await evaluate(`document.querySelector('${prompt} strong').textContent`),'增加反覆');
      await click(prompt);
      assert.ok(await evaluate(`document.querySelector('${pathButton('weight')}').disabled`));
      assert.equal(await evaluate("document.querySelector('#progression-path-reason').textContent"),'各組做到 12 下後才能加重');
      assert.equal(await selectedLabel(),'20 lb，各組 11 下');
      await click('#progression-apply-form [type=submit]'); await saved();
      assert.deepEqual(currentProgram(await readState()).days[1].items[2].sets.map(s=>[s.weightLb,s.value]),[[20,11],[20,11],[20,11]]);
    });
    await check('器械實記 52.3 kg 加一格，卡片、套用預覽、週報及新課表一致為 55 kg', async () => {
      let state = createState('2026-12-01');
      const plans = structuredClone(currentProgram(state).days);
      const card = plans[2].items[2];
      state.exercises.find(ex => ex.id === card.exerciseId).machineStep = 2.5;
      for (const set of card.sets) Object.assign(set,{weight:null,value:12});
      state = reviseProgram(state,plans,'2026-12-02');
      const lift = startSession(state,3,'2026-12-03');
      lift.rows = lift.rows.map(row => row.itemId === card.id ? updateRow(row,{weight:52.3,value:12,rpe:8},true) : row);
      const finished = saveSession(state,{...lift,ended:true});
      assert.match(exportWeekly(finished,'2026-12-03','2026-12-03'), /可選處方：55 kg/);
      await load(finished); await click('[data-tab=plan]'); await click('[data-action=select-plan-day][data-day="3"]');
      const prompt = `[data-item="${card.id}"] .plan-suggestion`;
      assert.equal(await evaluate(`document.querySelector('${prompt} strong').textContent`),'加重至 55 kg');
      await click(prompt);
      assert.equal(await selectedLabel(),`55 kg，${card.sets.length} × 8`);
      assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-progression-diff] tbody td:last-child'),c=>c.textContent)"),
        card.sets.map(() => '機台重量 55 kg × 8 下'));
      await click('#progression-apply-form [type=submit]'); await saved();
      const after = await readState();
      assert.ok(currentProgram(after).days[2].items[2].sets.every(set => set.weight === 55 && set.value === 8));
      assert.deepEqual(after.sessions,finished.sessions);
    });
    await check('主項同重反覆排在超幅重量之前，切到加重須明選才可套用', async () => {
      let state = createState('2026-12-01');
      const plans = structuredClone(currentProgram(state).days);
      const card = plans[2].items[2];
      state.exercises.find(ex => ex.id === card.exerciseId).machineStep = 10;
      card.progression = {role:'main',overrides:{}};
      card.sets = card.sets.slice(0,3).map(set => ({...set, weight:40, value:5}));
      state = reviseProgram(state,plans,'2026-12-02');
      const lift = startSession(state,3,'2026-12-03');
      lift.rows = lift.rows.map(row => row.itemId === card.id ? updateRow(row,{rpe:7.5},true) : row);
      await load(saveSession(state,{...lift,ended:true}));
      await click('[data-tab=plan]'); await click('[data-action=select-plan-day][data-day="3"]');
      const prompt = `[data-item="${card.id}"] .plan-suggestion`;
      assert.equal(await evaluate(`document.querySelector('${prompt} strong').textContent`),'增加反覆，或手選 50 kg');
      await click(prompt);
      assert.equal(await selectedLabel(),'40 kg，3 × 6'); await click(pathButton('weight'));
      const submit = '#progression-apply-form [type=submit]';
      assert.equal(await selectedLabel(),undefined);
      assert.ok(await evaluate(`document.querySelector('${submit}').disabled`));
      await chooseOption(1);
      assert.equal(await selectedLabel(),'50 kg，3 × 5');
      await click(pathButton('reps')); await click(pathButton('weight'));
      assert.ok(await evaluate(`document.querySelector('${submit}').disabled`));
      await evaluate("document.querySelector('#exercise-dialog').close()");
    });
    await check('主項停滯原因留在週報，只有超幅手選時確認鍵等候選取', async () => {
      for (const tiny of [true,false]) {
        let state = createState('2026-12-01');
        state.profile.plates = [{weight:20,pairs:2},{weight:2.5,pairs:1},{weight:0.1,pairs:1}];
        const plans = structuredClone(currentProgram(state).days);
        const day = tiny ? 1 : 3;
        const card = tiny ? plans[0].items[0] : plans[2].items[2];
        if (!tiny) state.exercises.find(ex=>ex.id===card.exerciseId).machineStep = 10;
        card.progression = {role:'main',overrides:{}};
        card.sets = card.sets.slice(0,tiny ? 4 : 3).map(set=>({...set, weight:tiny ? 105 : 40, value:6}));
        state = reviseProgram(state,plans,'2026-12-02');
        const lift = startSession(state,day,'2026-12-03');
        lift.rows = lift.rows.map(row=>row.itemId===card.id ? updateRow(row,{rpe:7.5},true) : row);
        const finished = saveSession(state,{...lift,ended:true});
        await load(finished); await click('[data-tab=plan]');
        await click(`[data-action=select-plan-day][data-day="${day}"]`);
        const prompt = `[data-item="${card.id}"] .plan-suggestion`;
        const reason = tiny ? /0.2 kg.*1.25 kg.*6 下/ : /50 kg.*25%.*10%/;
        assert.match(exportWeekly(finished, '2026-12-03', '2026-12-03'), reason);
        if (tiny) {
          assert.equal(await evaluate(`document.querySelector('${prompt}')`),null);
          await openReason(card.id);
          assert.match(await evaluate("document.querySelector('#exercise-dialog').innerText"), reason);
        } else {
          assert.equal(await evaluate(`document.querySelector('${prompt} strong').textContent`), '下一個重量 50 kg');
          await click(prompt);
          assert.doesNotMatch(await evaluate("document.querySelector('#exercise-dialog').innerText"), reason);
          assert.ok(await evaluate("document.querySelector('#progression-apply-form [type=submit]').disabled"));
          await chooseOption(1);
          assert.match(await evaluate("document.querySelector('[data-progression-diff]').textContent"),/50 kg × 6/);
        }
        await evaluate("document.querySelector('#exercise-dialog').close()");
        assert.deepEqual((await readState()).programs,finished.programs);
      }
    });
    await check('訓練中可將本場標為輕量日，儲存、續練及取消標記均保留原本實績', async () => {
      await load(configured);
      await click('#start-form [type=submit]');
      const mark='[data-session-field=lightDay]';
      await click(mark);
      assert.equal((await readState()).sessions.length,0);
      await click(trigger('confirm-row')); await saved();
      const [stored]=(await readState()).sessions;
      assert.ok(stored.lightDay);
      await click(trigger('leave-session'));
      await click(`.home-hero [data-action=open-session][data-id="${stored.id}"]`);
      assert.ok(await evaluate(`document.querySelector('${mark}').checked`));
      await click(mark); await saved();
      const [reopened]=(await readState()).sessions;
      assert.equal(reopened.lightDay,undefined);
      assert.deepEqual(reopened.rows,stored.rows);
    });
    await check('課表卡只在有變動時顯示預覽，本卡輸入或規則草稿會收起舊建議', async () => {
      await load(complete); await click('[data-tab=plan]');
      const field = `${firstCard} [data-set="${first.sets[0].id}"] [data-plan-field=weight]`;
      const showingHint = () => evaluate(`!!document.querySelector('${hint}')`);
      const fieldFocused = () => evaluate(`document.activeElement === document.querySelector('${field}')`);
      assert.equal(await evaluate("document.querySelectorAll('.plan-suggestion').length"), 1);
      assert.equal(await evaluate(`document.querySelector('${hint} strong').textContent`), '加重至 62.5 kg');
      const move = complete.exercises.find(entry => entry.id === first.exerciseId);
      assert.equal(await evaluate(`document.querySelector('${hint}').getAttribute('aria-label')`), '預覽調整：' + move.name);
      await click(itemButton(first.id, 'expand-card'));
      await evaluate(`(() => {
        const input = document.querySelector('${field}');
        input.focus();
        input.select();
      })()`);
      assert.equal(await fieldFocused(), true, '展開後可聚焦第一組重量欄');
      await send('Input.insertText', { text: '-1' });
      assert.equal(await evaluate(`document.querySelector('${field}').value`), '-1');
      assert.equal(await evaluate(`document.querySelector('${field}').validity.rangeUnderflow`), true, '負重量低於欄位下限');
      assert.equal(await fieldFocused(), true, '輸入無效重量後焦點仍在第一組重量欄');
      assert.equal(await showingHint(), false);
      await screenshot('plan-invalid-weight-focus.png');
      await fill(field, 61);
      assert.equal(await evaluate(`document.querySelector('${field}').validity.valid`), true, '改回正重量後欄位有效');
      assert.equal(await showingHint(), false);
      await openReason(first.id);
      assert.match(await evaluate("document.querySelector('#exercise-dialog').textContent"), /請先儲存後重新計算/);
      await evaluate("document.querySelector('#exercise-dialog').close()");
      await fill(field, 60);
      assert.ok(await showingHint());
      await click(trigger('progression-defaults'));
      await fill('[name="accessory.minReps"]', 9);
      await click('#progression-form [type=submit]');
      assert.ok(await showingHint(), '改輔助規則，主項仍可預覽');
      await click(trigger('progression-defaults'));
      await fill('[name="main.increment"]', 5);
      await click('#progression-form [type=submit]');
      assert.equal(await showingHint(), false);
      assert.deepEqual((await readState()).programs, complete.programs);
    });

    await check('320、375、390 px 三語及深淺模式，雙路標題單行且預覽按鈕完整', async () => {
      await load(finishedSquat); await click('[data-tab=plan]');
      if (await evaluate("!document.querySelector('#rest-bar').hidden")) await click('[data-action=skip-rest]');
      await evaluate("import('./src/i18n.mjs').then(m => m.setLanguage('zh-Hant'))");
      await send('Emulation.setDeviceMetricsOverride', { width:320, height:844, deviceScaleFactor:1, mobile:true });
      await send('Emulation.setEmulatedMedia', { features:[{ name:'prefers-color-scheme', value:'light' }] });
      const toggle = itemButton(squat.id, 'expand-card');
      assert.equal(await evaluate(`document.querySelector('${toggle}').ariaExpanded`), 'false');
      assert.equal(await evaluate(`document.querySelector('${squatHint}').checkVisibility()`), true, '編輯課表時直接顯示調整建議');
      await screenshot('progression-card-320-collapsed.png');
      await click(toggle);
      assert.equal(await evaluate(`document.querySelector('${toggle}').ariaExpanded`), 'true');
      assert.equal(await evaluate(`document.querySelector('${squatHint}').checkVisibility()`), true, '展開時同一筆建議仍在卡身外');
      await verifyHintContrast(squatHint);
      for (const lang of ['zh-Hant', 'en', 'ja']) {
        await evaluate(`(async()=>{(await import('./src/i18n.mjs')).setLanguage('${lang}')})()`);
        for (const width of [320, 375, 390]) {
          await send('Emulation.setDeviceMetricsOverride', { width, height:844, deviceScaleFactor:1, mobile:true });
          for (const scheme of ['light', 'dark']) {
            await send('Emulation.setEmulatedMedia', { features:[{ name:'prefers-color-scheme', value:scheme }] });
            await evaluate(`document.querySelector('${squatCard}').scrollIntoView({block:'start',behavior:'instant'})`);
            await evaluate('new Promise(resolve => requestAnimationFrame(resolve))');
            const layout = await evaluate(`(() => {
              const box = document.querySelector('${squatHint}'), title = box.querySelector('strong'), button = box.querySelector('span');
              const text = title.getBoundingClientRect(), link = button.getBoundingClientRect(), style = getComputedStyle(title);
              const point = {x:link.x + link.width / 2, y:link.y + link.height / 2};
              return {
                title:title.textContent, link:button.textContent, arrow:getComputedStyle(button,'::after').content, point,
                singleLine:style.whiteSpace === 'nowrap' && text.height <= parseFloat(style.lineHeight) + 1,
                font:parseFloat(style.fontSize), ellipsis:style.textOverflow, fits:title.scrollWidth <= title.clientWidth,
                visible:link.top >= 0 && link.bottom < innerHeight && link.left >= text.right && link.right <= innerWidth &&
                  link.height >= 44 && button.scrollWidth <= button.clientWidth + 1 &&
                  document.elementFromPoint(point.x,point.y) === button,
                noDetails:box.children.length === 2 && !box.querySelector('small'), within:document.documentElement.scrollWidth <= innerWidth
              };
            })()`);
            const [expectedTitle, expectedLink] = {
              'zh-Hant':['加重至 110 kg，或增加反覆','預覽調整'],
              en:['Increase to 110 kg or add reps','Preview change'], ja:['110 kgに増量、または回数を増やす','変更を確認'],
            }[lang];
            assert.equal(layout.title, expectedTitle);
            assert.equal(layout.link, expectedLink);
            assert.ok(layout.singleLine && layout.noDetails && layout.visible && layout.within, JSON.stringify({ lang,width,scheme,layout }));
            assert.ok(layout.font >= 13.59 && layout.ellipsis === 'ellipsis' && layout.arrow.includes('›'));
            if (!layout.fits) assert.ok(layout.font <= 13.61, JSON.stringify({lang,width,layout}));
            if (lang === 'zh-Hant') {
              assert.ok(layout.fits, `完整中文標題 ${width} px`);
              await screenshot(`progression-153-card-${width}-${scheme}.png`);
            }
            for (const type of ['mousePressed', 'mouseReleased']) {
              await send('Input.dispatchMouseEvent', {type, ...layout.point, button:'left', clickCount:1});
            }
            assert.equal(await evaluate(`document.querySelector('${pathButton('weight')}').getAttribute('aria-pressed')`),'true');
            assert.match(await evaluate("document.querySelector('[data-progression-diff]').textContent"), /110 kg/);
            await evaluate("document.querySelector('#exercise-dialog').close()");
          }
        }
      }
      await send('Emulation.setEmulatedMedia', { features:[{ name:'prefers-color-scheme', value:'light' }] });
      await evaluate("(async()=>{(await import('./src/i18n.mjs')).setLanguage('zh-Hant')})()");
    });
    await check('升降重預覽及取消不改處方，確認只建一個版本且保留其他草稿', async () => {
      await load(complete); await click('[data-tab=plan]');
      const unrelated = `[data-item="${second.id}"] [data-plan-field=value]`;
      await fill(unrelated, 13);
      await click(hint);
      assert.match(await evaluate("document.querySelector('[data-progression-diff]').textContent"), /62.5 kg/);
      await evaluate("document.querySelector('#exercise-dialog').close()");
      assert.equal((await readState()).programs.length, complete.programs.length);
      await click(hint);
      await click('#progression-apply-form [type=submit]'); await saved();
      await waitFor("!document.querySelector('#exercise-dialog').open");
      const after = await readState();
      assert.equal(after.programs.length, complete.programs.length + 1);
      assert.equal(currentProgram(after).days[0].items[0].sets[0].weight, 62.5);
      assert.equal(currentProgram(after).days[0].items[1].sets[0].value, second.sets[0].value);
      assert.equal(await evaluate(`document.querySelector(${JSON.stringify(unrelated)}).value`), '13');
      assert.equal(await evaluate(`document.querySelector('${hint}')`), null);
      await openReason(first.id);
      assert.ok(await evaluate("!document.querySelector('#progression-apply-form [type=submit]')"));
      await evaluate("document.querySelector('#exercise-dialog').close()");
    });
    await check('另一分頁更改實績後，過期處方不能寫入', async () => {
      await load(complete); await click('[data-tab=plan]');
      await click(hint);
      const changed = structuredClone(complete);
      changed.sessions[0].rows[0].actual.rpe = 9;
      await evaluate(`(async()=>{const s=await(await import('./src/storage.mjs')).openStore();try{await s.save(${JSON.stringify(changed)})}finally{s.close()}})()`);
      await click('#progression-apply-form [type=submit]');
      await waitFor("!document.querySelector('#exercise-dialog').open");
      assert.equal((await readState()).programs.length, complete.programs.length);
      assert.equal(await evaluate(`document.querySelector('${hint}')`), null);
      await openReason(first.id);
      assert.ok(await evaluate("!document.querySelector('#progression-apply-form [type=submit]')"));
      await evaluate("document.querySelector('#exercise-dialog').close()");
    });
    await check('另一分頁已儲存新處方，舊預覽確認保留新版本與實績', async () => {
      await load(complete); await click('[data-tab=plan]'); await click(hint);
      const edited = structuredClone(currentProgram(complete).days);
      edited[0].items[0].sets[0].value += 1;
      const newer = reviseProgram(complete,edited,'2026-12-05');
      await evaluate(`(async()=>{const s=await(await import('./src/storage.mjs')).openStore();try{await s.save(${JSON.stringify(newer)})}finally{s.close()}})()`);
      await click('#progression-apply-form [type=submit]');
      await waitFor("!document.querySelector('#exercise-dialog').open");
      const after = await readState();
      assert.deepEqual(after.programs,newer.programs);
      assert.deepEqual(after.sessions,complete.sessions);
    });
    await check('P181 同訓練日再開場後，上一場未勾累計為未完成，首頁仍可續練', async () => {
      await load(configured);
      let firstSession;
      for (const date of ['2026-12-03', '2026-12-04']) {
        await fill('#start-form [name=day]', 1);
        await fill('#start-form [name=date]', date);
        await click('#start-form [type=submit]');
        await click(`[data-item-id="${first.id}"] [data-action=confirm-row]`); await saved();
        if (date === '2026-12-03') {
          [firstSession] = (await readState()).sessions;
          await click(trigger('leave-session'));
        } else {
          await click(trigger('end-session'));
          await waitFor("document.querySelector('#session-summary').open");
          await click(trigger('close-summary'));
        }
        await waitFor("document.querySelector('#start-form')");
      }
      const sessions = (await readState()).sessions;
      assert.deepEqual(sessions[0], firstSession);
      assert.deepEqual(sessions.map(session => session.ended), [false, true]);
      assert.ok(await evaluate(`!!document.querySelector('.home-hero [data-action=open-session][data-id="${sessions[0].id}"]')`));

      await click('[data-tab=plan]');
      assert.equal(await evaluate(`document.querySelector('${hint}.reduce strong').textContent`), '降重或減一組');
      await verifyHintContrast();
      await screenshot('plan-progression-reduction.png');
      await click(hint);
      assert.doesNotMatch(await evaluate("document.querySelector('#exercise-dialog').innerText"), /連續|[%％]|總量/);
      assert.ok(await evaluate("!!document.querySelector('select[name=progressionChoice]') && !document.querySelector('[data-progression-path]')"));
      await evaluate("document.querySelector('#exercise-dialog').close()");
      await click('[data-tab=history]'); await fill('#week-date', sessions[0].date);
      await click(trigger('open-history-ai'));
      const report = await evaluate("document.querySelector('#weekly-markdown').value");
      for (const [index, session] of sessions.entries()) {
        const heading = `### ${session.date} 訓練一・當時規則`;
        assert.ok(report.includes(heading));
        const section = report.split(heading)[1].split('\n### ')[0];
        assert.match(section, new RegExp(`項目 1 [^\n]+未完成 ${index + 1} 次`));
      }
      assert.deepEqual((await readState()).sessions, sessions);
    });
    await check('結束訓練可返回補勾，零有效確認不產生失敗場次', async () => {
      await load(configured);
      await click('#start-form [type=submit]');
      await click(trigger('end-session')); await waitFor("document.querySelector('#start-form')");
      assert.equal((await readState()).sessions.length, 0);
      await click('#start-form [type=submit]');
      await click(trigger('confirm-row')); await saved();
      await evaluate("window.confirm = text => { window.endPrompt = text; return false; }");
      await click(trigger('end-session'));
      const expectedMissing = sessionSummary(startSession(configured, 1, '2026-12-03')).planned - 1;
      assert.ok((await evaluate('window.endPrompt')).includes(`${expectedMissing} 組未完成`));
      assert.equal((await readState()).sessions[0].ended, false);
      await evaluate("window.confirm = () => true");
      await click(trigger('end-session'));
      await waitFor("document.querySelector('#session-summary').open");
      assert.equal((await readState()).sessions[0].ended, true);
    });
  } finally { await load(original); }
}
