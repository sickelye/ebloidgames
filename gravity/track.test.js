'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const T=require('./track');
const P=require('./physics');

test('Mulberry32 и трассы из ссылки воспроизводимы',()=>{
  const rng=T.mulberry32(1);
  assert.deepEqual([rng(),rng(),rng()],[0.6270739405881613,0.002735721180215478,0.5274470399599522]);
  for(const diff of ['easy','hard','extreme'])for(const len of ['short','medium','long']) {
    const make=seed=>T.create(T.config({mode:'seed',seed,diff,len}));
    assert.deepEqual(make(42).points,make(42).points);
    assert.notDeepEqual(make(42).points,make(7).points);
  }
  assert.throws(()=>T.config({mode:'seed',seed:-1,diff:'easy',len:'short'}));
});
function geometry(t) {
  const {points:p,chunks:c}=t;
  let j=0;
  assert.equal(p[0].x,c[0].x);
  for(let i=1;i<p.length;i++){
    const a=p[i-1],b=p[i];
    assert.ok(Number.isFinite(a.y)&&Number.isFinite(b.y));
    assert.ok(b.x>a.x&&b.x-a.x<=.200001);
    if(a.x===c[j].end) {
      j++;
      assert.equal(c[j].x,a.x);
      assert.equal(c[j].y,a.y);
      const left=Math.atan((a.y-p[i-2].y)/(a.x-p[i-2].x));
      const right=Math.atan((b.y-a.y)/(b.x-a.x));
      assert.ok(Math.abs(left-right)<.31);
    }
    assert.ok(Math.abs((b.y-a.y)/(b.x-a.x))<=T.limits(c[j].grade,T.isMountain(t.settings)).slope+1e-8);
  }
  assert.equal(j,c.length-1);
  for(let i=2;i<c.length;i++)assert.ok(c[i].type!==c[i-1].type||c[i].type!==c[i-2].type);
}
test('На коротких гребнях Extreme нет изломов между участками',()=>{
  for(const [seed,len] of [[219,'short'],[266,'short'],[50,'medium'],[79,'medium'],[14,'long'],[18,'long']]){
    const config=T.config({mode:'seed',diff:'extreme',len,seed});
    const t=T.create(config);
    geometry(t);
    assert.deepEqual(t.points,T.create(config).points);
  }
});
test('100 разных уровней, 20 типов препятствий, непрерывные стыки, допустимые уклоны',()=>{
  const seeds=new Set(),types=new Set();
  for(let level=1;level<=100;level++){
    const t=T.create(T.config({level}));
    seeds.add(t.settings.seed);
    for(const c of t.chunks)types.add(c.type);
    geometry(t);
    const [g,s,b]=t.medals;
    assert.ok(g>0&&s>g&&b>s);
    assert.equal(t.height(0),0);
    assert.ok(t.finish>80&&t.finish<t.points.at(-1).x);
  }
  assert.equal(seeds.size,100);
  assert.ok(types.size>=22);
  assert.equal(new Set(T.routes.map(r=>r.parts.join('-'))).size,100);
});
test('Горные лиги и Hard / Extreme набирают реальный перепад и требуют работы с наклоном',()=>{
  function relief(t) {
    const heights=t.points.map(p=>p.y);
    return Math.max(...heights)-Math.min(...heights);
  }
  for(let level=51;level<=100;level++){
    const t=T.create(T.config({level}));
    assert.ok(relief(t)>=(level<=75?30:50),'Перепад уровня '+level);
    // Угол под всей базой байка, чтобы одиночная острая точка не прошла тест.
    const [rear,front]=P.reset().wheels;
    const base=front.offset-rear.offset;
    let up=0,down=0;
    for(let x=0;x<t.finish-base;x+=.2) {
      const angle=Math.atan((t.height(x+base)-t.height(x))/base)*180/Math.PI;
      up=Math.max(up,angle);
      down=Math.max(down,-angle);
    }
    assert.ok(up>=44&&down>=(level<=75?48:50),'Углы склонов уровня '+level);
    for(const limit of [Infinity,8,5]) {
      const b=attempt(t,t.finish,8,limit,false);
      assert.ok(b.x<t.finish,'Проход без наклона на уровне '+level);
    }
  }
  for(const len of ['short','medium','long'])for(const seed of [0,1,7,42,123,4294967295]){
    const make=diff=>T.create(T.config({mode:'seed',diff,len,seed}));
    const hard=make('hard'),extreme=make('extreme');
    geometry(hard);
    geometry(extreme);
    assert.ok(relief(hard)>=(len==='short'?22:34));
    assert.ok(relief(extreme)>=(len==='short'?37:56));
  }
});
// Эталонный гонщик корректирует газ, тормоз и наклон 15 раз в секунду.
function attempt(t,finish,period,limit,lean=true) {
  const b=P.reset();
  let keys=1;
  while(b.x<finish&&!b.crash&&b.ticks<finish*36) {
    if(b.ticks%period===0) {
      const slope=Math.atan((t.height(b.x+2)-t.height(b.x-.5))/2.5);
      // В полёте не тянем нос вниз вслед за дном ямы.
      const target=b.air>0?Math.max(-.1,Math.min(.36,slope+.08)):Math.max(-.43,slope);
      const delta=b.angle+b.omega*.26-target;
      const brake=b.vx>limit&&b.air===0&&t.height(b.x+7)<t.height(b.x)-1;
      keys=(brake?2:1)+(lean?(delta>.15?8:delta<-.32?4:0):0);
    }
    P.step(b,t,keys);
    t.stream(b.x);
  }
  return b;
}
function drive(t,finish,period=8) {
  // На спусках пробуем три темпа торможения и берём лучший чистый заезд.
  const limits=T.isMountain(t.settings)?[10,8,6]:[Infinity];
  const runs=limits.map(limit=>attempt(t,finish,period,limit));
  const clean=runs.filter(b=>!b.crash&&b.x>=finish);
  assert.ok(clean.length,t.settings.key+' на '+Math.max(...runs.map(b=>b.x)));
  return clean.sort((a,b)=>a.ticks-b.ticks)[0];
}
test('Достижимое золото на всех 100 уровнях',()=>{
  for(let level=1;level<=100;level++){
    const t=T.create(T.config({level}));
    const b=drive(t,t.finish);
    assert.equal(t.medals[0],Math.ceil(b.ticks/12*1.045)/10,'Уровень '+level);
  }
});
test('10,5 км на байке без перезапуска, буфер и удаление 300+ чанков',()=>{
  const settings=T.config({mode:'endless'}), t=T.create(settings);
  drive(t,10500);
  assert.ok(t.chunks[0].index>300);
  const u=T.create(settings);
  let d=0;
  for(let x=0;x<=10500;x+=10){
    u.stream(x,24);
    assert.ok(u.points.at(-1).x-x>=2500/24);
    assert.ok(u.points[0].x>=x-80);
    assert.ok(u.points.length<1300);
    const chunk=u.chunks.at(-1);
    assert.ok(chunk.grade>=d);
    d=chunk.grade;
    geometry(u);
  }
  assert.ok(d>.99);
  assert.equal(t.height(10500),u.height(10500));
});
test('Покой, тяга, тормоз, задний ход, сброс состояния',()=>{
  const t=T.create(),b=P.reset();
  assert.equal(P.FIXED_DT,1/120);
  for(let i=0;i<1200;i++)P.step(b,t);
  assert.ok(Math.abs(b.x)<1e-6&&Math.abs(b.angle)<1e-6&&Math.abs(b.y-P.reset().y)<1e-6);
  for(let i=0;i<65;i++)P.step(b,t,1);
  assert.ok(b.x>1&&b.vx>4&&b.angle>0);
  for(let i=0;i<140;i++)P.step(b,t,2);
  assert.ok(b.vx<0&&!b.crash);
  const next=P.reset();
  assert.equal(next.ticks,0);
  assert.equal(next.x,0);
  assert.equal(next.crash,null);
  assert.notEqual(next.wheels[0],b.wheels[0]);
  assert.deepEqual(next,P.reset());
});
test('Удар шлемом, защита от падения и жёсткое приземление',()=>{
  const t=T.create();
  const b=P.reset();
  for(let i=0;i<240;i++)P.step(b,t,4);
  assert.equal(b.crash,'head');
  const falling={...P.reset(),y:400};
  for(let i=0;i<510;i++)P.step(falling,t);
  assert.equal(falling.crash,'pit');
  const fast={...P.reset(),y:1.75,vy:-32,vx:25};
  for(let i=0;i<15;i++){
    P.step(fast,t);
    for(const w of fast.wheels)assert.ok(P.axle(fast,w).y>=P.R-.04);
    assert.ok(!fast.crash);
  }
});
test('Дата и смена трассы в 00:00 по Москве',()=>{
  const before=Date.parse('2026-12-31T20:59:59.999Z');
  assert.equal(T.day(before),'2026-12-31');
  assert.equal(T.nextDay(before),before+1);
  assert.equal(T.day(before+1),'2027-01-01');
  const seed=n=>T.config({mode:'daily',date:T.day(n)}).seed;
  assert.equal(seed(before),seed(before-3600000));
  assert.notEqual(seed(before),seed(before+1));
});

test('Одинаковые 480 тиков при 60, 120 и 144 Гц и ограничение скачка времени',()=>{
  const t=T.create();
  function run(hz) {
    const b=P.reset();
    let remainder=0;
    for(let i=0;i<4*hz;i++)remainder=P.advance(remainder,1/hz,()=>P.step(b,t,1));
    assert.equal(b.ticks,480);
    return b;
  }
  const reference=run(120);
  assert.deepEqual(run(60),reference);
  assert.deepEqual(run(144),reference);
  let ticks=0;
  P.advance(0,120,()=>++ticks);
  assert.equal(ticks,12);
});

test('Сложные связки уступов и карьеров можно пройти с частой корректировкой наклона',()=>{
  for(const seed of [8,20,25,29,34,37,50,57,58]) {
    const t=T.create(T.config({mode:'seed',diff:'extreme',len:'long',seed}));
    drive(t,t.finish,6);
  }
});

test('Наклон меняет нагрузку на оси и позволяет оторвать переднее колесо',()=>{
  const t=T.create();
  function start(keys) {
    const b=P.reset();
    for(let i=0;i<32;i++)P.step(b,t,keys);
    return b;
  }
  const neutral=start(1),back=start(5),forward=start(9);
  assert.ok(back.angle>neutral.angle+.15 && forward.angle<neutral.angle);
  assert.equal(back.wheels[1].ground,false);
  assert.ok(back.wheels[0].load>neutral.wheels[0].load);
  assert.ok(forward.wheels[1].load>forward.wheels[0].load);
  const x=forward.x;
  for(let i=0;i<150;i++)P.step(forward,t,2);
  assert.ok(forward.vx< -1.5 && forward.x<x);
});

test('Отрыв зависит от разгона и положения гонщика на краю трамплина',()=>{
  const t=T.create();
  function jump(key) {
    const b=P.reset();
    for(let i=0;i<220;i++){
      P.step(b,t,b.x<4?1:key);
      if(b.air>.02)return b;
    }
  }
  const high=jump(5),regular=jump(1),low=jump(9);
  assert.ok(high.vy>regular.vy && regular.vy>low.vy);
  assert.ok(high.angle>regular.angle && regular.angle>low.angle);
  assert.equal(jump(2),undefined);
});

test('Полёт сохраняет инерцию, встречный наклон гасит вращение без изменения траектории',()=>{
  const t=T.create();
  const free={...P.reset(),y:7,vy:1,vx:8,omega:2};
  const counter={...P.reset(),y:7,vy:1,vx:8,omega:2};
  for(let i=0;i<60;i++){
    P.step(free,t);
    P.step(counter,t,8);
  }
  assert.ok(free.omega>1 && free.omega<2 && counter.omega<0);
  assert.equal(free.x,counter.x);
  assert.equal(free.y,counter.y);
  assert.ok(Math.abs(free.y-5.5)<.025);
  assert.ok(free.wheels.every(w=>!w.ground&&w.compression<.002));
});

test('Сальто в обе стороны с приземлением и остановкой вращения',()=>{
  const t=T.create();
  for(const key of [4,8]){
    const b={...P.reset(),y:4,vy:6};
    for(let i=0;i<300;i++)P.step(b,t,i<110?key:i<140?12-key:0);
    assert.equal(b.crash,null);
    assert.equal(b.flips,1);
    assert.ok(Math.abs(b.angle-(key===4?2:-2)*Math.PI)<.04);
    assert.ok(b.wheels.every(w=>w.ground));
  }
});

test('Мягкая посадка на две оси и раздельное сжатие при посадке на одну',()=>{
  const t=T.create();
  function land(angle) {
    const b={...P.reset(),y:2,angle};
    let peak=0,spin=0,first;
    for(let i=0;i<300;i++){
      P.step(b,t);
      if(!first&&b.impact>3)first=b.wheels.map(w=>w.ground);
      for(const w of b.wheels){
        assert.ok(w.compression>=0&&w.compression<=P.TRAVEL);
        assert.ok(P.axle(b,w).y>=P.R-.012);
        peak=Math.max(peak,w.compression);
      }
      spin=Math.max(spin,Math.abs(b.omega));
    }
    assert.ok(peak>.21&&Math.abs(b.y-P.reset().y)<.003);
    assert.ok(Math.abs(b.vy)<.01&&Math.abs(b.omega)<.01);
    return {first,spin};
  }
  const both=land(0),rear=land(.24),front=land(-.24);
  assert.deepEqual(both.first,[true,true]);
  assert.deepEqual(rear.first,[true,false]);
  assert.deepEqual(front.first,[false,true]);
  assert.ok(both.spin<.3 && rear.spin>1 && front.spin>1);
});

test('Повтор смены команд воспроизводит тот же заезд',()=>{
  const t=T.create(),a=P.reset(),b=P.reset();
  const log=[];
  for(let i=0;i<240;i++){
    const keys=i<80?1:i<98?9:i<120?5:1;
    if(log.at(-1)?.[1]!==keys)log.push([i,keys]);
    P.step(a,t,keys);
  }
  let keys=0;
  for(let i=0;i<240;i++){
    if(log[0]?.[0]===i)keys=log.shift()[1];
    P.step(b,t,keys);
  }
  assert.deepEqual(a,b);
});
