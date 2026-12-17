'use strict';
const {chromium}=require('playwright-core');
const {pathToFileURL}=require('node:url');
const {resolve}=require('node:path');
const assert=require('node:assert/strict');
const url=pathToFileURL(resolve('index.html')).href;
async function check(browser,width){
  const mobile=width<600, height=mobile?844:900;
  const page=await browser.newPage({viewport:{width,height},hasTouch:mobile});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto(url);
  const click=id=>page.click('#'+id);
  await page.waitForSelector('canvas:visible');
  await page.evaluate(()=>document.fonts.ready);
  const chrome=()=>page.evaluate(()=>['header','#rail','.gamebar','.settings','.details','.keys','#logout'].map(
    sel=>!!document.querySelector(sel).getClientRects().length));
  const rect=()=>page.locator('canvas').boundingBox();
  const before=await chrome();
  const full=async()=>{
    await page.waitForFunction(()=>document.body.classList.contains('immersive')&&width===innerWidth&&height===innerHeight);
    assert.ok((await chrome()).every(x=>!x));
    assert.deepEqual(await rect(),{x:0,y:0,width,height});
    if(mobile)assert.equal(await page.locator('.touch').isVisible(),true);
  };
  const restored=async prev=>{
    await page.waitForFunction(()=>!document.body.classList.contains('immersive')&&width<innerWidth);
    assert.deepEqual(await rect(),prev);
    assert.deepEqual(await chrome(),before);
  };
  await click('sound');
  await page.keyboard.down('w');
  await page.waitForFunction(()=>bike.x>.7);
  await page.keyboard.up('w');
  await page.keyboard.press('p');
  const saved=await page.evaluate(()=>[state,bike.x,bike.ticks]);
  const prev=await rect();
  await click('fullscreen');
  await full();
  assert.equal(await page.evaluate(()=>document.fullscreenElement?.id),'game');
  await click('screen-exit');
  await restored(prev);
  assert.deepEqual(await page.evaluate(()=>[state,bike.x,bike.ticks]),saved);
  await click('restart');
  await page.selectOption('#palette','lcd');
  await page.waitForFunction(()=>lcd);
  const regular=await rect();
  await page.keyboard.press('f');
  await full();
  await page.mouse.move(8,10);
  if(!mobile)await page.waitForFunction(()=>getComputedStyle(document.getElementById('screen-tools')).opacity==='0');
  await page.screenshot({path:'checks/fullscreen-'+width+'.png'});
  await page.keyboard.press('w');
  await page.waitForFunction(()=>bike.ticks>5);
  await page.keyboard.press('f');
  await restored(regular);
  assert.ok(await page.evaluate(()=>state==='running'&&bike.ticks>=5));
  await page.keyboard.press('r');
  // Выход через браузер, без обработчика кнопки.
  await click('fullscreen');
  await full();
  await page.evaluate(()=>document.exitFullscreen());
  await restored(regular);
  // Встроенные браузеры иногда не разрешают Fullscreen API.
  await page.evaluate(()=>Object.defineProperty(game,'requestFullscreen',{value:undefined}));
  await page.keyboard.press('f');
  await full();
  await page.keyboard.press('Escape');
  await restored(regular);
  assert.equal(await page.evaluate(()=>state),'ready');
  assert.deepEqual(errors,[]);
  console.log('Fullscreen API',width,'OK');
  await page.close();
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {for(const w of [1440,390])await check(browser,w);}
  finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
