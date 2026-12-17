'use strict';
const audio=(()=>{
  let ctx,bus,motor,gain,noise,last=-1,throttle=0,active=false;
  let enabled=storage.read('sound',true);
  let volume=Math.max(0,Math.min(100,Number(storage.read('motorVolume',55))||0));

  // Четыре секунды неповторяющихся тактов. Каждый выхлоп возбуждает две
  // быстро затухающие резонансные частоты, паузы и сила импульсов немного разные.
  function exhaust() {
    const sr=ctx.sampleRate,buffer=ctx.createBuffer(1,4*sr,sr);
    const data=buffer.getChannelData(0),rand=Tracks.mulberry32(846);
    for(let i=0;i<116;i++){
      const offset=Math.floor((i+rand()*.21)*data.length/116);
      const power=(i%2 ? .69:1)*(.68+.32*rand()),pitch=.9+rand()*.2;
      for(let j=0;j<sr*.085;j++){
        const t=j/sr,phase=2*Math.PI*pitch*t;
        const pulse=Math.sin(phase*(82-340*t))+.29*Math.sin(phase*132);
        const breath=(rand()-.5)*1.6;
        data[(offset+j)%data.length]+=power*(pulse+breath)*(1-Math.exp(-t*800))*Math.exp(-t*79);
      }
    }
    const source=ctx.createBufferSource(),low=ctx.createBiquadFilter(),high=ctx.createBiquadFilter();
    source.buffer=buffer;
    source.loop=true;
    low.frequency.value=205;low.Q.value=-4;
    high.type='highpass';high.frequency.value=36;high.Q.value=-3;
    gain=ctx.createGain();gain.gain.value=0;
    source.connect(high).connect(low).connect(gain).connect(bus);
    source.start();
    return source;
  }
  function unlock() {
    try {
      if(!ctx) {
        ctx=new AudioContext();
        bus=ctx.createGain();
        bus.gain.value=enabled ? .65:0;
        bus.connect(ctx.destination);
        motor=exhaust();
        noise=ctx.createBuffer(1,ctx.sampleRate*.42,ctx.sampleRate);
        const data=noise.getChannelData(0);
        for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
      }
      if(ctx.state==='suspended')ctx.resume().catch(()=>{});
    } catch {ctx=null;}
  }
  function toggle() {
    enabled=!enabled;
    storage.write('sound',enabled);
    if(ctx)bus.gain.setTargetAtTime(enabled ? .65:0,ctx.currentTime,.018);
  }
  function setVolume(value) {
    volume=Math.max(0,Math.min(100,Number(value)||0));
    storage.write('motorVolume',volume);
    if(ctx)gain.gain.setTargetAtTime(throttle*volume/100,ctx.currentTime,.04);
  }
  function engine(b,gas) {
    if(!ctx)return;
    const t=ctx.currentTime;
    if(!b) {
      active=false;throttle=0;
      gain.gain.setTargetAtTime(0,t,.035);
      return;
    }
    const rpm=Math.min(1,Math.abs(b.wheels[0].rpm)/50);
    const air=Math.min(1,b.air*5);
    const rate=.72+.58*rpm+(gas ? .15+.08*air:0);
    const load=(gas ? .176-.044*rpm:.062)*(1-.22*air);
    if(!active||Math.abs(load-throttle)>.001) {
      throttle=load;
      gain.gain.setTargetAtTime(load*volume/100,t,gas ? .095:.13);
    }
    active=true;
    motor.playbackRate.setTargetAtTime(rate,t,gas ? .17:.24);
  }
  function tone(hz,delay=0,duration=.17) {
    if(!ctx||!enabled)return;
    const osc=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime+delay;
    osc.frequency.value=hz;
    g.gain.setValueAtTime(0,t);
    g.gain.linearRampToValueAtTime(.052,t+.007);
    g.gain.exponentialRampToValueAtTime(.0001,t+duration);
    osc.connect(g).connect(bus);
    osc.start(t);osc.stop(t+duration);
  }
  function hit(crash=false) {
    if(!ctx||!enabled)return;
    const t=ctx.currentTime;
    if(!crash&&t-last<.23)return;
    last=t;
    const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),g=ctx.createGain();
    source.buffer=noise;
    filter.frequency.value=crash?540:215;
    g.gain.setValueAtTime(0,t);
    g.gain.linearRampToValueAtTime(crash ? .64:.26,t+.006);
    g.gain.exponentialRampToValueAtTime(.001,t+(crash ? .37:.14));
    source.connect(filter).connect(g).connect(bus);
    source.start();
    if(crash)tone(77,0,.32);
  }
  return {unlock,toggle,engine,tone,hit,setVolume,get volume(){return volume;},get enabled(){return enabled;}};
})();
