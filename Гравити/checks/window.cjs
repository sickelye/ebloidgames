'use strict';
const {chromium}=require('playwright-core');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    const page=await browser.newPage({viewport:null});
    page.setDefaultTimeout(5000);
    const cdp=await page.context().newCDPSession(page);
    const {windowId}=await cdp.send('Browser.getWindowForTarget');
    const resize=bounds=>cdp.send('Browser.setWindowBounds',{windowId,bounds});
    await resize({width:1280,height:850});
    await page.goto(pathToFileURL('index.html').href);
    await page.evaluate(()=>document.fonts.ready);
    await page.keyboard.down('w');
    await page.waitForFunction(()=>bike.x>.7);
    await page.keyboard.up('w');
    await page.keyboard.press('p');
    const ride=()=>page.evaluate(()=>[state,bike.x,bike.ticks]);
    const saved=await ride();
    assert.equal(saved[0],'paused');
    const panels=()=>page.evaluate(()=>['header','#rail','#menu','.gamebar','.settings','.details','.keys','#logout','#restart']
      .map(sel=>!!document.querySelector(sel).getClientRects().length));
    const rect=sel=>page.locator(sel).boundingBox();
    for(const expanded of [false,true]){
      if(expanded)await page.click('#menu');
      await page.waitForFunction(()=>width===document.querySelector('canvas').clientWidth);
      const before=await panels(), canvas=await rect('canvas'), rail=await rect('#rail');
      assert.ok(before.slice(0,5).every(Boolean));
      await resize({windowState:'fullscreen'});
      await page.waitForFunction(()=>displayMode.matches&&immersive&&width===innerWidth&&height===innerHeight);
      assert.ok((await panels()).every(x=>!x));
      assert.deepEqual(await rect('canvas'),await page.evaluate(()=>({x:0,y:0,width:innerWidth,height:innerHeight})));
      assert.deepEqual(await ride(),saved);
      await resize({windowState:'normal'});
      await page.waitForFunction(()=>!displayMode.matches&&!immersive&&width<innerWidth);
      assert.deepEqual(await panels(),before);
      assert.deepEqual(await rect('canvas'),canvas);
      assert.deepEqual(await rect('#rail'),rail);
      assert.equal(await page.getAttribute('#menu','aria-expanded'),String(expanded));
      assert.deepEqual(await ride(),saved);
      console.log('Browser fullscreen OK, expanded menu:',expanded);
    }
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
