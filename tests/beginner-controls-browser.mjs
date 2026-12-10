import assert from 'node:assert/strict';
import { createPlanItem, createState, currentProgram, reviseProgram } from '../src/core.mjs';

export function cardControls({click,fill,waitFor}) {
  return {
    async unit(card,value,field='weightUnit') {
      await click(card+' [data-action=card-measure][data-measure='+field+']');
      await click('[data-action=select-measure][data-value='+value+']');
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

export async function checkBeginnerCards({check,fresh,evaluate,send,click,fill,waitFor,readState,saved}) {
  const {unit,stock}=cardControls({click,fill,waitFor});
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
}
