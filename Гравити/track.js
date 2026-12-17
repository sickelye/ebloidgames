'use strict';
const Tracks = (() => {
  // Координаты в метрах. Ось Y направлена вверх.
  const {names:leagues,routes}=typeof module==='undefined'?Routes:require('./routes');
  // Проезды эталонного гонщика из track.test.js с запасом 4,5% (секунды).
  const gold=[
    11.4,12.7,13.9,13.9,16.7,12.9,13.7,13.1,15.5,16.5,13.7,12.8,13.8,15,19.2,12.3,15,14.9,15.6,16.1,13.5,16.2,15.7,17.9,19.5,
    15.3,15.9,17.4,18.7,19.1,16.9,17.4,17.8,16.9,23.2,18.4,20.2,19.3,20.5,18.9,18.8,19.9,18.8,23,21.8,20.9,22.1,21.6,21.4,24.4,
    37.3,39.6,42.8,50.7,44.7,42.9,41.3,41.9,46.2,41.4,38.5,42,45.3,40.5,53.1,37.6,47.6,42.4,40.8,36.9,43.6,42.8,53.2,50.6,47.1,
    53.9,53.9,52.8,56.4,52,52.8,41.9,55.4,49.1,57.2,61,59.7,60.9,61,60.9,59.4,63.6,59.8,60.5,61.2,71.5,72,70.6,53.3,77.5
  ];
  const lengths = {short:6, medium:11, long:18};
  const grades = {easy:.12, hard:.58, extreme:1};
  const dateFormat = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'});
  const day = (now=Date.now()) => dateFormat.format(now);
  const nextDay = now => Date.parse(day(now)+'T21:00:00Z');
  function hash(text) {
    let n=2166136261;
    for (const c of text) n=Math.imul(n^c.charCodeAt(0),16777619);
    return n>>>0;
  }
  function mulberry32(seed) {
    return function random() {
      seed=(seed+0x6D2B79F5)|0;
      let t=Math.imul(seed^(seed>>>15),1|seed);
      t^=t+Math.imul(t^(t>>>7),61|t);
      return ((t^(t>>>14))>>>0)/4294967296;
    };
  }
  function config({mode='campaign',level=1,seed,diff,len,date=day()}={}) {
    switch (mode) {
      case 'campaign': {
        if (!Number.isInteger(level)||level<1||level>100) throw Error('Нет такого уровня.');
        const league=Math.floor((level-1)/25);
        return {mode,level,league,seed:hash('level:'+level),grade:(level-1)/99,
          count:routes[level-1].parts.length,key:(league>=2?'v5':'v3')+'-level-'+level};
      }
      case 'seed':
        if (!Number.isInteger(seed)||seed<0||seed>0xffffffff||!Object.hasOwn(grades,diff)||!Object.hasOwn(lengths,len))
          throw Error('Проверь ссылку на трассу.');
        return {mode,seed,diff,len,grade:grades[diff],count:lengths[len],key:[diff==='easy'?3:5,mode,seed,diff,len].join('-')};
      case 'daily':
        return {mode,date,grade:.52,count:12,seed:hash(date+':gravity'),key:'v3-daily-'+date};
      case 'endless':
        return {mode,grade:0,seed:hash('endless'),count:Infinity,key:"v3-endless"};
      default: throw Error('Такого режима нет.');
    }
  }
  const isMountain = s => s.league>=2||s.diff==='hard'||s.diff==='extreme';
  const limits = (d,steep=false) => ({
    slope:steep?1.12+.40*(d-.5):.52+.42*d,
    pit:5.5+2*d
  });
  const pools = [
    ['hill','hill','table','bowl','comb','bridge','viaduct','crest','bank'],
    ['hill','comb','table','pit','climb','drop','bowl','bridge','launch','spillway','quarry'],
    ['double','stairs','ridge','drop','pit','comb','bridge','climb','ledge','pass','descent'],
    ['ridge','double','drop','stairs','pit','climb','comb','double','table','launch','pass','descent','ledge','quarry']
  ];
  // Ширина, изменение высоты, доли входного и выходного скругления.
  // Между скруглениями — прямой откос, на стыках уклон строго нулевой.
  function shape(type,d,rng) {
    const h=(1.16+1.23*d)*(.87+rng()*.26), w=.91+rng()*.19;
    const repeat=(n,...parts)=>Array.from({length:n},()=>parts).flat();
    switch(type) {
      case 'start': return [[22.8,0]];
      case 'finish': return [[36,0]];
      case 'hill': return [[7*w,1.7*h,.47,.35],[9*w,-1.38*h,.21,.56],[4*w,-.32*h]];
      case 'comb': return Array.from({length:4+Math.floor(d*3)},(_,i)=>{
        const bump=h*(.18+.1*(i%3));
        return [[2.3*w,bump,.32,.27],[2*w,-bump,.17,.43]];
      }).flat();
      case 'table': return [[5*w,1.5*h,.33,.13],[7-3*d,0],[6*w,-1.5*h,.14,.53]];
      case 'pit': {
        const half=limits(d).pit*(.45+.05*rng()), depth=half*.72*limits(d).slope;
        return [[4*w,.64*h,.48,.12],[half,-depth,.15,.3],[half,depth*.62],[7*w,depth*.38-.64*h]];
      }
      case 'climb': return [[8*w,2*h,.35,.19],[2.5,0],[6*w,1.6*h,.27,.12],[4*w,.29*h],[5*w,1.28*h]];
      case 'drop': return [[5*w,-2.16*h,.14,.27],[7*w,-1.14*h,.18,.61],[3*w,0]];
      case 'bowl': return [[7*w,-2*h,.28,.45],[5*w,1.38*h,.28,.36],[4*w,.62*h]];
      case 'stairs': return repeat(4,[2.8*w,h*.75,.2,.17],[2.2*w,0]);
      case 'double': return [[4*w,1.04*h,.33,.23],[3*w,-h*.8],[3.25*w,h,.19,.3],[5*w,-h*1.24]];
      case 'ridge': return [[5*w,1.63*h,.35,.15],[1.45*w,0],[5*w,-1.63*h,.19,.42]];
      case 'bridge': return [[5*w,h],[5*w,-.25*h],[5*w,.25*h],[5*w,-h]];
      case 'viaduct': return [[5*w,h*1.52,.38,.16],[8+4*w,0],[7*w,-h*1.52,.24,.49]];
      case 'launch': return [[5*w,-h*.6],[4*w,h*1.23,.54,.11],[6*w,-h*1.94,.1,.33],[6*w,-h*.72],[4*w,.32*h]];
      case 'spillway': return [[8*w,-2.73*h,.17,.38],[3*w,0],[2*w,.34*h],[4*w,-.36*h],[8*w,2.44*h,.39,.2]];
      case 'pass': return [[9*w,2.67*h,.4,.19],[4*w,.36*h],[6*w,1.96*h,.28,.18],[2*w,0],[11*w,-3.22*h,.22,.46]];
      case 'quarry': return [[5*w,-1.72*h,.13,.3],[2*w,0],[4*w,-1.23*h,.17,.26],[4*w,0],[6*w,1.64*h,.45,.17],[3*w,-.48*h]];
      case 'ledge': return [[4*w,.92*h],[3*w,0],[4*w,-1.01*h,.24,.31],[2*w,0],[3.8*w,-.91*h,.24,.36],[5*w,1.09*h]];
      case 'descent': return [[9*w,-2.8*h,.18,.27],[3*w,.23*h],[9*w,-2.76*h,.19,.59],[4*w,.43*h]];
      case 'crest': return [[8*w,2.42*h,.56,.23],[4*w,-.6*h],[6*w,-1.82*h,.27,.48]];
      case 'bank': return [[4*w,.49*h],[5*w,1.86*h,.36,.19],[3*w,0],[8*w,-1.25*h,.28,.53]];
      default: throw Error('Неизвестный участок трассы');
    }
  }
  function ramp(t,a,b) {
    const area=1-(a+b)/2;
    if(t<a)return t*t/(2*a*area);
    if(t>1-b)return 1-(1-t)**2/(2*b*area);
    return (t-a/2)/area;
  }
  // Большой склон занимает несколько препятствий. До и после него
  // направление меняется, а короткие кочки и полки сохраняют свой профиль.
  function mountain(settings) {
    if(!isMountain(settings))return null;
    const {count,grade,seed}=settings;
    const rng=mulberry32(seed^0x75b1d85);
    const span=Math.round(count*(.48+.21*rng()));
    const first=Math.floor(rng()*(count-span+1))+1;
    const direction=rng()<.57?1:-1;
    const height=(30+53*(grade-.5)+rng()*8)*Math.min(1,count/9);
    const weights=Array.from({length:span},()=>.45+rng());
    const total=weights.reduce((sum,v)=>sum+v,0);
    return (index,type,parts)=>{
      if(index<1||index>count)return;
      const main=index>=first&&index<first+span;
      const sign=main?direction:-direction;
      const change=parts.reduce((sum,p)=>sum+p[1],0)*sign;
      const target=main?height*weights[index-first]/total:height*(.35+.48*rng())/(count-span);
      let extra=main?Math.max(0,target-change):Math.max(0,target-.45*change);
      // Не растягиваем ямы, мосты и гребёнки. У них свой выезд на склон.
      const ramps=['pit','comb','bridge','viaduct'].includes(type)?[]:
        parts.filter(p=>sign*p[1]>0&&p[0]>=3.5);
      for(const [i,p] of ramps.entries()) {
        const gain=Math.min(extra/(ramps.length-i),Math.max(0,9-Math.abs(p[1])));
        p[1]+=sign*gain;
        extra-=gain;
      }
      while(extra>.01) {
        const step=extra/Math.ceil(extra/8);
        const run=step*(1.04+.18*rng());
        parts.push([1.15+rng(),0],[Math.max(2.4,run),sign*step,.23,.26]);
        extra-=step;
      }
    };
  }
  // Короткий подъём берётся с разгона, длинный должен оставаться
  // в пределах тяги мотора. За острой бровкой спуска нужен плавный выкат.
  function face(width,dy,entry,exit,d) {
    const height=Math.abs(dy);
    if(height<1.5)return [width,entry,exit];
    if(height<3)return [Math.max(width*.86,height/(.89*(1-(entry+exit)/2))),entry,exit];
    const up=dy>0;
    const slope=up ? (height>5 ? .90 : 1.03)+.23*(d-.5) : limits(d,true).slope;
    const a=up ? .27 : .22, b=up ? .16 : .43;
    return [height/(slope*(1-(a+b)/2)),a,b];
  }
  function create(settings=config()) {
    const rng=mulberry32(settings.seed);
    const sculpt=mountain(settings);
    const points=[{x:-20,y:0}], chunks=[];
    const endless=settings.mode==='endless';
    let index=0, finish=Infinity, refined=false;
    function append() {
      const start=points.at(-1), x=start.x;
      const d=endless?1-Math.exp(-Math.floor(Math.max(x,0)/200)/7):settings.grade;
      const pool=pools[Math.min(3,Math.floor(d*4))];
      let type;
      if (!index) type='start';
      else if (index>settings.count) type='finish';
      else if (settings.level) type=routes[settings.level-1].parts[index-1];
      else {
        const last=chunks.at(-1).type;
        const choices=pool.filter(t=>!(t===last && chunks.at(-2)?.type===last)
          && !(start.y>6 && ['climb','stairs','pass','bank'].includes(t)) && !(start.y< -6 && ['drop','quarry','descent','launch'].includes(t)));
        type=choices[Math.floor(rng()*choices.length)];
      }
      if (type==='finish') finish=x+6;
      const parts=shape(type,d,rng),deck={};
      const bridge=type==='bridge'||type==='viaduct',deckExit=parts.length-1;
      sculpt?.(index,type,parts);
      for (const [part,[width,dy,inlet=.38,outlet=.38]] of parts.entries()) {
        if(bridge&&part===1)deck.deckStart=points.at(-1).x;
        if(bridge&&part===deckExit)deck.deckEnd=points.at(-1).x;
        const [run,entry,exit]=sculpt?face(width,dy,inlet,outlet,d):[width,inlet,outlet];
        const a=points.at(-1), dx=Math.max(run,Math.abs(dy)/(limits(d,!!sculpt).slope*(1-(entry+exit)/2)));
        const steps=Math.ceil(dx/.20);
        // На коротком гребне шаг 20 см иногда срезает скругление.
        // Уточняем только первый отрезок, не сдвигая остальные точки трассы.
        if(part===0&&points.length>1&&dy!==0) {
          const prev=points.at(-2);
          const before=Math.atan2(a.y-prev.y,a.x-prev.x);
          const after=Math.atan2(dy*ramp(1/steps,entry,exit),dx/steps);
          if(Math.abs(after-before)>.30) {
            const t=.5/steps;
            points.push({x:a.x+dx*t,y:a.y+dy*ramp(t,entry,exit)});
            refined=true;
          }
        }
        for (let i=1;i<=steps;i++) {
          const t=i/steps;
          points.push({x:a.x+dx*t,y:a.y+dy*ramp(t,entry,exit)});
        }
      }
      chunks.push({index:index++,type,x,y:start.y,...deck,end:points.at(-1).x,grade:d});
    }
    function segment(x) {
      let lo=0,hi=points.length-1;
      while (hi-lo>1) {
        const mid=(lo+hi)>>1;
        if (points[mid].x<=x) lo=mid;
        else hi=mid;
      }
      return lo;
    }
    function height(x) {
      const i=segment(x),a=points[i],b=points[i+1];
      return a.y+(b.y-a.y)*Math.max(0,Math.min(1,(x-a.x)/(b.x-a.x)));
    }
    function stream(x,scale=32) {
      if (!endless) return;
      const ahead=Math.max(100,2600/scale);
      while (points.at(-1).x<x+ahead) append();
      while (chunks.length>1 && chunks[0].end<x-40) {
        chunks.shift();
        points.splice(0,segment(chunks[0].x));
      }
    }
    if (endless) stream(0);
    else for (let i=0;i<settings.count+2;i++) append();
    const pace=sculpt?(settings.diff==='hard'?6.2:5.4):12.8-settings.grade*6.4;
    const target=gold[settings.level-1] ?? (finish/pace+1.6);
    const medals= endless?[]:[1,1.24,1.6].map(k=>Math.ceil(target*k*10-1e-8)/10);
    return {settings,points,chunks,height,segment,stream,finish,medals,refined};
  }
  return {routes,config,create,day,nextDay,mulberry32,leagues,limits,isMountain};
})();
if (typeof module!=='undefined') module.exports=Tracks;
