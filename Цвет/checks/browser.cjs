'use strict';
// Запуск из корня проекта. Для этой проверки нужны playwright-core и Chrome.
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');
const createApi = require('../server');
const local = pathToFileURL(resolve('index.html')).href;

async function party(browser,mode,level,width,server=false) {
  const page=await browser.newPage({viewport:{width,height:width<500?844:900},hasTouch:true});
  page.setDefaultTimeout(7500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const click=id=>page.click('#'+id);
  const state=async name=>{
    await page.waitForFunction(value=>state===value,name);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name);
    assert.deepEqual(errors,[]);
  };
  if (server) {
    // Только тестовый origin, реальный обработчик запросов и временная SQLite.
    const handle=createApi(':memory:');
    const profile={id:'42',login:'test',displayName:'Игрок',avatarUrl:''};
    await page.route('**/*',route=>{
      const req=route.request();
      const path=new URL(req.url()).pathname;
      if (path.startsWith('/api/games/color/')) {
        const {status,body}=handle(path.split('/').pop(),profile,req.postDataJSON());
        return route.fulfill({status,json:body});
      }
      const file=path==='/games/color'?'index.html':path.split('/').pop();
      if (file==='api.js') return route.fulfill({contentType:'text/javascript',
        body:readFileSync(file,'utf8').replace('USE_MOCK_AUTH = true','USE_MOCK_AUTH = false')});
      return route.fulfill({path:file});
    });
  }
  await page.goto(server?'https://game.test/games/color?ref=example':local);
  await state('start');
  const label=level[0].toUpperCase()+level.slice(1);
  assert.equal(await page.textContent('#'+level),label);
  await click(mode);
  await click(level);
  if (mode==='challenge') {
    const old=page.url();
    await click('renew');
    assert.notEqual(page.url(),old);
    if (!server) {
      const expected=page.url();
      await click('solo');
      await click(level==='easy'?'hard':'easy');
      await click('challenge');
      assert.equal(page.url(),expected);
      await click('logout');
      await state('auth_gate');
      await page.reload();
      await click('login');
      await state('start');
      assert.equal(page.url(),expected);
    }
  }
  await click('play');
  for(let i=0;i<5;i++){
    await page.waitForSelector('#patch');
    await state('reveal');
    if (mode!=='solo') assert.ok(await page.isVisible('#patch canvas'));
    if(i===0 || i===1){
      await page.evaluate(n=>{
        window.dispatchEvent(n===0?new Event('blur'):new KeyboardEvent('keyup',{key:'PrintScreen'}));
        window.dispatchEvent(new Event('focus'));
      },i);
      assert.equal((await page.textContent('#patch')).includes('скрыт'),mode!=='solo');
    }
    await state('recall');
    assert.deepEqual(await page.locator('.track').evaluateAll(nodes=>nodes.map(el=>el.ariaValueNow)),['0','50','50']);
    const box=await page.locator('#submit').boundingBox();
    assert.ok(box.y>=56 && box.y+box.height<=page.viewportSize().height-(width<=760?60:0));
    if(i===0){
      await page.keyboard.press('Shift+ArrowRight');
      assert.equal(await page.textContent('#value0'),'5°');
      await click('plus1');
      assert.equal(await page.textContent('#value1'),'51%');
      const track=await page.locator('#track0').boundingBox();
      await page.touchscreen.tap(track.x+track.width/2,track.y+20);
      assert.ok(Math.abs(parseInt(await page.textContent('#value0'))-180)<4);
      await page.keyboard.press('Enter');
    } else if (i===1 && level==='extreme'){
      await page.waitForSelector('#next',{timeout:19000});
    } else await click('submit');
    await state('round_result');
    if (i===4 && !server) assert.equal(await page.evaluate(()=>JSON.parse(localStorage['color.history']).length),1);
    assert.ok(await page.locator('#next').evaluate(el=>el===document.activeElement));
    if(i===0) await page.keyboard.press('Enter');
    else await click('next');
  }
  await state('final');
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}}));
  await click('copy');
  const share=await page.evaluate(()=>window.copied);
  assert.ok(share.includes('/ 50 · '+label));
  assert.match(share,/[🟩🟨🟧🟥]{5}/u);
  if(mode==='challenge'){
    assert.match(share,new RegExp('challenge='+level+'-[a-f0-9]{16}'));
    assert.ok(!share.includes('ref=example'));
  }
  await click('back');
  await state('start');
  if(mode==='daily') assert.ok(await page.isDisabled('#play'));
  await click('history');
  await page.waitForSelector('dialog[open]');
  assert.equal(await page.locator('#records .record').count(),1);
  assert.ok((await page.textContent('#records')).includes(label));
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('OK',mode,level,width,server?'SQLite':'local');
}

async function edgeCases(browser){
  const page=await browser.newPage();
  await page.clock.install({time:new Date('2026-12-17T20:59:50Z')});
  await page.goto(local);
  await page.evaluate(()=>localStorage.setItem('color.daily',JSON.stringify('2026-12-17')));
  await page.reload();
  await page.click('#daily');
  assert.ok(await page.isDisabled('#play'));
  await page.clock.fastForward(12000);
  await page.waitForSelector('#play:enabled');
  await page.addInitScript(()=>{Storage.prototype.setItem=()=>{throw Error('disabled')}});
  await page.reload();
  await page.click('#sound');
  await page.waitForSelector('#storage-warning:visible');
  await page.click('#extreme');
  await page.click('#play');
  await page.waitForSelector('#patch');
  // Имитация остановки кадров до конца показа и подбора.
  await page.clock.fastForward(16800);
  await page.waitForSelector('#next',{timeout:1500});
  assert.ok(!(await page.textContent('h2')).includes('Время вышло'));
  await page.click('#next');
  await page.waitForSelector('#submit');
  for(const [width,height] of [[568,320],[667,375],[844,390]]) {
    await page.setViewportSize({width,height});
    assert.ok(await page.evaluate(()=>{
      const box=s=>document.querySelector(s).getBoundingClientRect();
      const bottom=innerHeight-(innerWidth<=760?60:0);
      return box('#patch').top>=56&&box('#submit').bottom<=bottom&&box('#track2').bottom<=bottom
        &&box('#patch').right<box('#minus0').left;
    }),'Подбор цвета без прокрутки на ширине '+width);
  }
  await page.click('#submit');
  await page.setViewportSize({width:568,height:320});
  const next=await page.locator('#next').boundingBox();
  assert.ok(next.y+next.height<=260);
  await page.close();
  console.log('OK midnight, storage');
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    const tasks=[edgeCases(browser),party(browser,'challenge','hard',1440,true)];
    for(const mode of ['solo','daily','challenge'])
      for(const level of ['easy','hard','extreme'])
        tasks.push(party(browser,mode,level,level==='hard'?1440:390));
    const results=await Promise.allSettled(tasks);
    for(const r of results) if(r.status==='rejected') {
      console.error(r.reason);
      process.exitCode=1;
    }
  } finally { await browser.close(); }
})();
