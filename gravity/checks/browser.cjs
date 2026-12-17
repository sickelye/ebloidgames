'use strict';
// Запуск из папки игры. Нужны playwright-core и установленный Chrome.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {resolve}=require('node:path');
const local=pathToFileURL(resolve('index.html')).href;
async function check(browser,width){
  const mobile=width<600;
  const page=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e);});
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  const layout=async()=>{
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Горизонтальная прокрутка');
    assert.deepEqual(errors,[]);
  };
  await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text;}}}));
  await page.goto(local);
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForSelector('canvas:visible');
  await page.screenshot({path:'checks/'+width+'.png'});
  await layout();
  const click=id=>page.click('#'+id);
  const current=()=>page.evaluate(()=>state);
  const ready=async()=>{
    assert.equal(await current(),'ready');
    assert.equal(await page.textContent('#time'),'00:00.00');
    await layout();
  };
  await ready();
  const box=await page.locator(mobile?'.touch':'#play').boundingBox();
  assert.ok(box.y>=56 && box.y+box.height<=page.viewportSize().height-(mobile?60:0));

  if(mobile) {
    for(const [w,h] of [[320,568],[667,375],[844,390],[390,844]]) {
      await page.setViewportSize({width:w,height:h});
      const control=await page.locator('.touch').boundingBox();
      assert.ok(control.y+control.height<=h-(w<=760?60:0),'Навигация '+w);
      await layout();
    }
  } else {
    await click('menu');
    await layout();
    await click('menu');
  }
  await click('sound');
  await click('choose');
  const chart=await page.locator('#numbers .profile').first().boundingBox();
  assert.ok(chart.height>=39 && chart.width>100);
  assert.ok(await page.locator('#numbers button').evaluateAll(cards=>cards.every(b=>b.scrollHeight<=b.clientHeight+1)));
  await page.screenshot({path:'checks/catalog-'+width+'.png'});
  await page.fill('#find-track','100');
  assert.equal(await page.locator('#numbers button').count(),1);
  assert.equal(await page.locator('#numbers .route-name').innerText(),'100');
  await page.fill('#find-track','089');
  assert.equal(await page.locator('#numbers button').count(),1);
  await page.fill('#find-track','1e2');
  assert.equal(await page.locator('#numbers button').count(),0);
  assert.match(await page.textContent('#completed'),/от 1 до 100/);
  await page.evaluate(()=>{
    const best=JSON.stringify({seconds:48.86,distance:369,inputs:[[0,1]]});
    localStorage.setItem('gravity.best.v3-level-99',best);
    localStorage.setItem('gravity.best.v4-level-100',best);
  });
  await page.locator('#leagues button').last().click();
  assert.equal(await page.locator('#numbers .route-name').first().innerText(),'76');
  assert.equal(await page.locator('#numbers button').count(),25);
  assert.match(await page.textContent('#completed'),/2 из 25/);
  assert.ok(await page.locator('#numbers small').evaluateAll(labels=>labels.every(el=>
    Number(el.textContent.match(/перепад (\d+)/)?.[1])>=50)));
  await page.locator('#numbers button').last().click();
  assert.equal(await page.evaluate(()=>settings.level),100);
  assert.equal(await page.evaluate(()=>ghost),null);
  assert.equal(await page.textContent('#best'),'—');
  await click('daily');
  assert.match(await page.textContent('#info'),/\d\d:\d\d:\d\d/);
  await click('seed');
  assert.deepEqual(await page.locator('[data-diff]').allTextContents(),['Easy','Hard','Extreme']);
  await page.locator('[data-diff=extreme]').click();
  assert.equal(await page.textContent('#caption'),'Случайная · Extreme');
  const actions=await page.locator('#choose,#link,#paste').evaluateAll(nodes=>nodes.map(el=>{
    const range=document.createRange();
    range.selectNodeContents(el.lastChild);
    const box=el.getBoundingClientRect();
    const center=(el.firstElementChild.getBoundingClientRect().left+range.getBoundingClientRect().right)/2;
    return {lines:range.getClientRects().length,centered:Math.abs(center-box.x-box.width/2)<2,y:box.y,height:box.height};
  }));
  assert.ok(actions.every(a=>a.lines===1&&a.centered),'Подписи действий в одну строку по центру');
  assert.equal(actions[1].y,actions[2].y);
  assert.equal(actions[1].height,actions[2].height);
  const before=await page.evaluate(()=>settings.seed);
  await page.keyboard.press('n');
  assert.notEqual(await page.evaluate(()=>settings.seed),before);
  await page.locator('[data-diff=hard]').click();
  await page.locator('[data-len=long]').click();
  await click('link');
  const link=await page.evaluate(()=>window.copied);
  assert.match(link,/\?mode=seed&seed=\d+&diff=hard&len=long$/);
  const finish=await page.evaluate(()=>track.finish);
  await layout();
  await page.goto(local+new URL(link).search);
  assert.equal(await page.evaluate(()=>track.finish),finish);
  await click('logout');
  await page.waitForSelector('#gate:visible');
  await page.reload();
  await click('login');
  await ready();
  assert.equal(await page.evaluate(()=>track.finish),finish);
  assert.equal(await page.getAttribute('#sound','aria-pressed'),'false');
  await click('sound');
  await click('endless');
  const typography=()=>page.evaluate(()=>Object.fromEntries([
    'h1','#caption','#restart','#pause','#sound','.hud','#speedometer','#personal','#speed','#best','#time','.distance','#headline','.choice h2',
    '#campaign','#choose','#play','#medals','#motor-level','#ghost','#palette','.keys','#logout'
  ].map(selector=>{
    const element=document.querySelector(selector);
    const {fontFamily,fontSize,fontWeight,lineHeight,letterSpacing}=getComputedStyle(element);
    return [selector,{fontFamily,fontSize,fontWeight,lineHeight,letterSpacing}];
  })));
  const original=await typography();
  assert.match(original.h1.fontFamily,/^Handjet/);
  assert.match(original['#campaign'].fontFamily,/Segoe UI/);
  for(const name of ['#speedometer','#personal'])
    assert.equal(original[name].fontFamily,original['#campaign'].fontFamily);
  for(const name of ['#speed','#best','#time'])assert.match(original[name].fontFamily,/^Handjet/);
  await page.selectOption('#palette','lcd');
  await page.waitForFunction(()=>document.body.classList.contains('classic'));
  assert.deepEqual(await typography(),original,'Палитра не должна менять шрифт и размеры текста');
  await page.locator('#motor-volume').fill('25');
  assert.equal(await page.evaluate(()=>audio.volume),25);
  if(mobile){
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('[data-bit="1"]')).backgroundColor==='rgb(182, 207, 134)');
    for (const w of [320,390]){
      await page.setViewportSize({width:w,height:844});
      await layout();
      const box=await page.locator('#fullscreen').boundingBox();
      assert.ok(box.x+box.width<=w);
      assert.ok(await page.locator('.hud').evaluate(el=>{
        const speed=el.querySelector('#speed'),best=el.querySelector('#best');
        const current=[speed.textContent,best.textContent];
        speed.textContent='108';
        best.textContent='10 500.0 м';
        const fits=el.scrollWidth<=el.clientWidth;
        [speed.textContent,best.textContent]=current;
        return fits;
      }),'Панель скорости и рекорда на ширине '+w);
    }
  }
  await page.screenshot({path:'checks/lcd-'+width+'.png'});
  await layout();
  if(mobile){
    const cdp=await page.context().newCDPSession(page);
    const points=[];
    for(const id of [1,8]) {
      const b=await page.locator('[data-bit="'+id+'"]').boundingBox();
      points.push({x:b.x+b.width/2,y:b.y+b.height/2,id});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});
    }
    assert.equal(await page.evaluate(()=>bits()),9);
    await page.waitForFunction(()=>bike.x>.2);
    await page.keyboard.press('r');
    await page.waitForFunction(()=>state==='running'&&bike.x>.2&&inputs.length===0&&bits()===9);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    assert.equal(await page.evaluate(()=>bits()),0);
  } else {
    await page.keyboard.down('ArrowUp');
    await page.waitForFunction(()=>bike.x>.5);
    await click('restart');
    await page.waitForFunction(()=>state==='running'&&bike.x>.2&&bits()===1);
    await page.keyboard.up('ArrowUp');
  }
  await page.keyboard.press('p');
  assert.equal(await current(),'paused');
  await page.keyboard.press('Escape');
  assert.equal(await current(),'running');
  await page.keyboard.press('r');
  await ready();
  await page.keyboard.down('a');
  await page.waitForFunction(()=>state==='crashed');
  await page.keyboard.up('a');
  await click('copy');
  assert.match(await page.evaluate(()=>window.copied),/Бесконечный/);
  await click('restart');
  await ready();
  await page.selectOption('#palette','eblo');
  assert.deepEqual(await typography(),original);
  await click('campaign');
  await click('choose');
  await page.locator('#leagues button').first().click();
  await page.locator('#numbers button').first().click();
  await page.keyboard.press('Space');
  assert.equal(await current(),'running');
  await page.keyboard.down('w');
  await page.waitForFunction(()=>bike.x>1);
  await page.keyboard.press('r');
  await page.waitForFunction(()=>state==='running'&&bike.x>.1&&inputs[0]?.[1]===1);
  assert.deepEqual(await page.evaluate(()=>inputs[0]),[0,1]);
  await page.waitForFunction(()=>state==='finished',null,{timeout:25000});
  if(mobile){
    for (const [w,h] of [[568,320],[640,360],[667,375]]) {
      await page.setViewportSize({width:w,height:h});
      assert.ok(await page.evaluate(()=>{
        const box=s=>document.querySelector(s).getBoundingClientRect();
        return box('.touch').bottom<=innerHeight-60&&box('#copy').bottom<=box('.viewport').bottom&&
          box('#advance').top>=box('.viewport').top;
      }),'Кнопки после финиша на ширине '+w);
    }
    await page.setViewportSize({width,height:844});
  }
  await click('copy');
  assert.match(await page.evaluate(()=>window.copied),/Уровень 1.*Золото/);
  if(mobile)await click('advance');
  else await page.keyboard.press('Enter');
  await page.waitForFunction(()=>level===2&&state==='running'&&bike.x>.3);
  assert.deepEqual(await page.evaluate(()=>inputs[0]),[0,1]);
  await page.keyboard.up('w');
  assert.equal(await page.evaluate(()=>bits()),0);
  await page.keyboard.press('r');
  await ready();
  await click('choose');
  await page.locator('#numbers button').first().click();
  assert.ok(await page.evaluate(()=>!!ghost&&oldBest.inputs.length>0));
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>ghost.x>1);
  await click('history');
  await page.waitForSelector('#results[open]');
  assert.ok(await page.locator('#records .record').count()>=1);
  await layout();
  console.log('OK',width);
  await page.close();
}
async function recovery(browser){
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(5000);
  await page.clock.install({time:new Date('2026-12-17T20:59:30Z')});
  await page.goto(local+'?mode=seed&seed=oops');
  await page.waitForFunction(()=>state==='ready');
  assert.match(await page.textContent('#notice'),/Ссылка не подходит/);
  await page.evaluate(()=>{
    storage.write('best.v3-level-1',{seconds:42,distance:126,inputs:[null]});
    const write=Storage.prototype.setItem;
    try {
      Storage.prototype.setItem=()=>{throw Error('quota')};
      storage.write('motorVolume',5);
    } finally { Storage.prototype.setItem=write; }
    storage.write('motorVolume',75);
  });
  assert.equal(await page.evaluate(()=>storage.read('motorVolume')),75);
  await page.keyboard.press('r');
  assert.equal(await page.textContent('#best'),'00:42.00');
  assert.equal(await page.evaluate(()=>ghost),null);
  await page.keyboard.down('w');
  await page.waitForFunction(()=>bike.x>.2);
  await page.keyboard.up('w');
  await page.click('#daily');
  await page.keyboard.press('p');
  await page.clock.fastForward(31000);
  await page.waitForFunction(()=>settings.date==='2026-12-18');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>state),'running');
  await page.keyboard.press('p');
  await page.clock.fastForward(86400000);
  await page.keyboard.press('p');
  assert.equal(await page.evaluate(()=>settings.date),'2026-12-18');
  await page.keyboard.press('r');
  assert.equal(await page.evaluate(()=>settings.date),'2026-12-19');
  const seed=await page.evaluate(()=>parseRace('Мой заезд\nhttps://eblo.id/games/gravity?mode=seed&seed=0&diff=extreme&len=short#play\nУдачи!'));
  assert.deepEqual(seed,{mode:'seed',seed:0,diff:'extreme',len:'short'});
  await page.click('#campaign');
  await page.click('#choose');
  await page.evaluate(()=>{
    storage.write('logout',true);
    window.dispatchEvent(new StorageEvent('storage',{key:'gravity.logout'}));
  });
  await page.waitForSelector('#gate:visible');
  assert.equal(await page.locator('dialog[open]').count(),0);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('OK сохранения, смена суток, ссылки и выход из игры');
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try { await Promise.all([recovery(browser),check(browser,1440),check(browser,390)]); }
  finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
