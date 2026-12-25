import assert from 'node:assert/strict';
import { createPlanItem, createState, currentProgram, reviseProgram } from '../src/core.mjs';

export function cardControls({click,fill,waitFor,evaluate}) {
  return {
    async unit(card,value,field='weightUnit') {
      await click(card+' [data-action=card-measure][data-measure='+field+']');
      await click('[data-action=select-measure][data-value='+value+']');
      if (await evaluate("Boolean(document.querySelector('[data-action=measure-once]'))")) await click('[data-action=measure-once]');
      await waitFor("!document.querySelector('#exercise-dialog').open");
    },
    async stock(card,value) {
      await click(card+' [data-action=open-dumbbell]');
      await click(`#dumbbell-picker [data-weight="${value}"]`);
      await waitFor("!document.querySelector('#dumbbell-picker').open");
    },
    async manual(card,value) {
      await click(card+' [data-action=open-dumbbell]');
      await click('#dumbbell-picker [data-action=manual-dumbbell]');
      await fill('#dumbbell-picker [data-stock-entry] input',value);
      await click('#dumbbell-picker [data-stock-entry] [type=submit]');
      await waitFor("!document.querySelector('#dumbbell-picker').open");
    }
  };
}

export async function checkBeginnerCards({check,fresh,evaluate,send,click,fill,waitFor,readState,saved,screenshot}) {
  const {unit,stock}=cardControls({click,fill,waitFor,evaluate});
  await check('定稿課表與訓練入口可從鍵盤操作，儲存範圍、原單位及混記依組保留',()=>fresh(async () => {
    const date='2026-12-10', state=createState(date);
    const items=['上斜啞鈴臥推','單手屈肘壺鈴行走','腿彎舉'].map((name,i) => {
      const move=state.exercises.find(move=>move.name===name);
      const card=createPlanItem(move,'ui'+i,state);
      if (!i) card.stockUnit='kg';
      card.sets=[{id:'s'+i,weight:12,value:i===1?50:8,warmup:false}];
      return card;
    });
    const data=reviseProgram(state,[{items},{items:[{...items[2],id:'ui3',sets:[{...items[2].sets[0],id:'s3'}]}]}],date);
    await evaluate(`(async()=>{const db=await(await import('./src/storage.mjs')).openStore();try{await db.save(${JSON.stringify(data)})}finally{db.close()}})()`);
    await send('Page.reload');await waitFor("document.querySelector('#start-form')");
    await click('[data-tab=plan]');
    const card='[data-item=ui0]', move=card+' [data-action=card-measure]';
    assert.equal(await evaluate("document.querySelector('[data-item=ui0] .plan-card-body').hidden"),true);
    await click(card+' [data-action=expand-card]');
    await evaluate(`document.querySelector('${move}').focus()`);
    for (const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13,...(type==='keyDown'?{text:'\r'}:{})});
    await waitFor("document.querySelector('#exercise-dialog').open");
    await click('[data-action=select-measure][data-value=lb]');await waitFor("!document.querySelector('#exercise-dialog').open");
    assert.match(await evaluate(`document.querySelector('${card} [data-action=open-dumbbell]').textContent`),/12 kg/);
    await stock(card,25);
    await unit('[data-item=ui2]','lb');
    assert.equal((await readState()).exercises.find(ex=>ex.name==='腿彎舉').machineUnit,undefined);
    await click('[data-action=select-plan-day][data-day="2"]');
    await click('[data-item=ui3] [data-action=expand-card]');
    assert.match(await evaluate("document.querySelector('[data-item=ui3] [data-action=card-measure]').textContent"),/lb/);
    await click('[data-action=save-plan]');await saved();
    const plan=await readState();
    assert.equal(currentProgram(plan).days[0].items[0].sets[0].weightLb,25);
    assert.equal(plan.exercises.find(ex=>ex.name==='腿彎舉').machineUnit,'lb');
    await click('[data-tab=training]');await fill('#start-form [name=day]',1);await click('#start-form [type=submit]');
    const carry='[data-item-id=ui1]';
    await click(carry+' [data-action=confirm-row]');await saved();
    await unit(carry,'distance','walkMode');
    const rows=await evaluate(`Array.from(document.querySelectorAll('${carry} [data-row]'),e=>e.dataset.row)`);
    const right=`[data-row="${rows[1]}"]`;
    await fill(right+' [data-actual=value]',20);await click(right+' [data-action=confirm-row]');await saved();
    assert.match(await evaluate(`document.querySelector('${right} .row-status').textContent`),/沒有目標/);
    const savedState=await readState(), result=savedState.sessions.at(-1).rows.filter(row=>row.itemId==='ui1');
    assert.deepEqual(result.map(row=>[row.actual.walkMode??row.exercise.mode,row.actual.value]),[['steps',50],['distance',20]]);
    assert.deepEqual(currentProgram(savedState),currentProgram(plan));
  }));
  await check('四個訓練日等寬同列，換邊緊鄰組休，壺鈴卡與英文設定在窄螢幕可完整操作',()=>fresh(async () => {
    await click('[data-tab=plan]');
    await click('[data-action=select-plan-day][data-day="4"]');
    const card = '[data-item="item-4-5"]';
    await click(card+' [data-action=expand-card]');
    assert.match(await evaluate(`document.querySelector('${card} .plan-grid-head').textContent`),/壺鈴.*kg/);
    assert.doesNotMatch(await evaluate(`document.querySelector('${card} .plan-card-body').innerText`),/舊記法|單顆啞鈴|器材單位與級距|升降重結果/);
    assert.equal(await evaluate(`document.querySelector('${card} .load-equipment, ${card} [data-load-step], ${card} .plan-card-body [data-plan-suggestion]')`),null);
    assert.equal(await evaluate("document.querySelector('.week-days-control small')"),null);
    assert.equal(await evaluate(`document.querySelectorAll('${card} .rest-pills button').length`),1,'換邊 0:00 不顯示');
    await click(card+' .plan-menu summary');await click(card+' .plan-menu [data-action=plan-side-edit]');
    await click('#plan-rest-form [data-seconds="30"]');await click('#plan-rest-form [type=submit]');
    await waitFor(`document.querySelectorAll('${card} .rest-pills button').length === 2`);
    for (const width of [320,375,390]) {
      await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true});
      const heads=await evaluate("['.plan-choice', '.week-days-control'].map(part=>{const r=document.querySelector(part).getBoundingClientRect();return [Math.round(r.top+r.height/2),r.left,r.right];})");
      assert.ok(Math.abs(heads[0][0]-heads[1][0])<=2&&heads[0][2]<=heads[1][1],'課表與每週天數同一列：'+width+' '+JSON.stringify(heads));
      const geometry=await evaluate(`(()=>{
        const rect=el=>el.getBoundingClientRect(), tabs=[...document.querySelectorAll('.day-tabs button')].map(rect);
        const [rest,side]=[...document.querySelectorAll('${card} .rest-pills button')].map(rect);
        return {tabs:tabs.map(r=>[r.y,r.width]), full:rect(document.querySelector('.day-tabs')).width-(tabs.at(-1).right-tabs[0].left),
          topGap:side.top-rest.top, gap:side.left-rest.right, fits:document.documentElement.scrollWidth<=innerWidth};
      })()`);
      assert.equal(geometry.tabs.length,4); assert.ok(geometry.tabs.every(([y,w])=>Math.abs(y-geometry.tabs[0][0])<1&&Math.abs(w-geometry.tabs[0][1])<1));
      assert.ok(Math.abs(geometry.full)<2); assert.ok(Math.abs(geometry.topGap)<1 && geometry.gap>=0 && geometry.gap<=6); assert.ok(geometry.fits);
    }
    await evaluate(`document.querySelector('${card}').scrollIntoView({block:'center',behavior:'instant'})`);
    await screenshot('194-plan-kettlebell.png');
    await click(card+' [data-action=plan-side-edit]');
    await click('#plan-rest-form [data-seconds="15"]');await click('#plan-rest-form [type=submit]');
    assert.match(await evaluate(`document.querySelector('${card} [data-action=plan-side-edit]').textContent`),/0:15/);
    await click(card+' [data-plan-rest]');
    assert.equal(await evaluate("document.querySelector('#plan-rest-form [data-delta]')"),null);
    await screenshot('194-plan-rest.png'); await click('#plan-rest-form [data-action=close-dialog]');
    await click('[data-tab=profile]');await click('[data-section=equipment]');
    for (const [unit,expected] of [['kg',[8,12,16,20,24,28,32]],['lb',[18,26,35,44,53,62,70]]]) {
      assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[data-kettlebell-zone=${unit}] [data-weight]'), b=>Number(b.dataset.weight))`),expected);
    }
    await evaluate("document.querySelector('[data-kettlebell-zone]').closest('.card').scrollIntoView({block:'center',behavior:'instant'})");await screenshot('194-kettlebell-stock.png');
    await click('#settings-back'); await click('[data-section=language]'); await click('[data-action=set-language][data-lang=en]'); await click('#settings-back');
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.settings-list h2'),h=>h.textContent)"),['System settings','Training']);
    for (const width of [320,375,390]) {
      await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true});
      const aligned=await evaluate(`(()=>{
        const rows=[...document.querySelectorAll('.settings-list .setting-row')], arrow=row=>row.lastElementChild.getBoundingClientRect().right;
        const stacked=rows.filter(row=>['equipment','shortcut'].includes(row.dataset.section)).every(row=>{
          const [title,detail,chevron]=[...row.children].map(el=>el.getBoundingClientRect());
          return detail.top>=title.bottom && Math.abs(title.left-detail.left)<1 && detail.right<chevron.left;
        });
        return stacked && rows.every(row=>Math.abs(arrow(row)-arrow(rows[0]))<1) && document.documentElement.scrollWidth<=innerWidth;
      })()`);
      assert.ok(aligned,'English settings at '+width);
    }
    await screenshot('194-settings-en.png');
    await click('[data-action=personal-info]');
    assert.equal(await evaluate("document.querySelector('[data-action=add-bodyweight], #bodyweight-records')"),null);
    assert.equal(await evaluate("document.querySelector('#page-title').textContent"),'Personal details');
    assert.equal(await evaluate("document.querySelector('#week-export, #plan-export, #weekly-markdown, [data-action=copy-week], [data-action=copy-plan]')"),null,'個人資料頁不混入週報');
    await fill('[name=trainingGoal]','Stronger bench');await click('#profile-form [type=submit]');
    await waitFor("document.querySelector('#save-status').textContent === 'Saved on device'");
    assert.equal((await readState()).profile.trainingGoal,'Stronger bench');
    assert.equal(await evaluate("document.querySelector('[name=trainingGoal]').value"),'Stronger bench');
    assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
    await click('#settings-back');await waitFor("document.querySelector('.settings-list')");
  }));

}
