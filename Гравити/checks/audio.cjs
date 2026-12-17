'use strict';
// Проверка реального графа Web Audio без обращения к звуковой карте.
const {chromium}=require('playwright-core');
const {pathToFileURL}=require('node:url');
const {resolve}=require('node:path');
const assert=require('node:assert/strict');

async function measure(browser,gas,rpm,volume=55){
  const page=await browser.newPage();
  await page.addInitScript(()=>{
    window.AudioContext=function(){
      return window.offline=new OfflineAudioContext(1,96000,48000);
    };
  });
  await page.goto(pathToFileURL(resolve('index.html')).href);
  const result=await page.evaluate(async({gas,rpm,volume})=>{
    audio.unlock();
    audio.setVolume(volume);
    audio.engine({wheels:[{rpm}],air:0},gas);
    const samples=(await offline.startRendering()).getChannelData(0);
    let sum=0,peak=0,high=0,low=0;
    for(const x of samples){
      sum+=x*x;
      peak=Math.max(peak,Math.abs(x));
      low+=.1*(x-low);
      high+=(x-low)**2;
    }
    return {rms:Math.sqrt(sum/samples.length),peak,treble:sum?high/sum:0};
  },{gas,rpm,volume});
  await page.close();
  return result;
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    const idle=await measure(browser,false,0);
    const drive=await measure(browser,true,46);
    const silent=await measure(browser,true,46,0);
    console.log({idle,drive,silent});
    assert.ok(idle.rms>.0005&&idle.rms<drive.rms);
    assert.ok(drive.peak<.13&&drive.treble<.08);
    assert.equal(silent.peak,0);
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
