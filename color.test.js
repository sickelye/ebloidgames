const test = require('node:test');
const assert = require('node:assert/strict');
const {lab,deltaE,points,score,day,mulberry32,palette} = require('./color');
test('Белый и чёрный Lab', () => {
  for (const b of [0,100]) {
    const [l,a,z] = lab([0,0,b]);
    assert.ok(Math.max(Math.abs(l-b), Math.abs(a), Math.abs(z)) < 0.0001);
  }
});
test('Совпадение, круг оттенков, серый и чёрный', () => {
  for (const [s,b] of [[0,70],[80,0],[90,90]]) {
    const x = [0,s,b];
    assert.equal(score(x,x),10);
    assert.equal(score(x,[360,s,b]),10);
    if (!s || !b) assert.equal(score(x,[124,s,b]),10);
  }
  assert.deepEqual(lab([-30,70,50]),lab([330,70,50]));
});
test('Контрольные пары CIEDE2000, симметрия', () => {
  for (const [a,b,d] of /** @type {[number[],number[],number][]} */ ([
    [[50,2.6772,-79.7751],[50,0,-82.7485],2.0425],
    [[50,0,0],[50,-1,2],2.3669],
    [[50,2.49,-0.001],[50,-2.49,0.0011],7.2195]
  ])) {
    assert.ok(Math.abs(deltaE(a,b)-d)<0.00005);
    assert.equal(deltaE(a,b),deltaE(b,a));
  }
  for (let h=0;h<360;h++) {
    const a=lab([h,90,67]), b=lab([359-h,60,78]);
    assert.equal(deltaE(a,b),deltaE(b,a));
  }
});
test('Баллы убывают', () => {
  assert.deepEqual([0,2.5,10,50].map(points),[10,9.43,7.16,0.82]);
  for(let i=1;i<=2000;i++) assert.ok(points(i/10)<=points((i-1)/10));
});
test('Полночь МСК и стабильный набор', () => {
  const key = day(new Date('2026-12-16T21:00Z'));
  assert.equal(key,'2026-12-17');
  assert.equal(day(new Date('2026-12-16T20:59Z')),'2026-12-16');
  const a=mulberry32(key), b=mulberry32(key);
  for(let i=0;i<100;i++) assert.equal(a(),b());
  for(const level of ['easy','hard','extreme']) {
    const p=palette(key,level);
    assert.deepEqual(p,palette(key,level));
    assert.equal(p.length,5);
    assert.ok(p.every(([h],i)=> !i || h!==p[i-1][0]));
  }
  assert.notDeepEqual(palette(key,'hard'),palette(key,'easy'));
});
test('Все пять цветов различаются по оттенку и визуально', () => {
  for (const level of ['easy','hard','extreme']) {
    for (let seed=0;seed<500;seed++) {
      const colors=palette(String(seed),level);
      assert.equal(new Set(colors.map(c=>c[0])).size,5);
      const values=colors.map(lab);
      for (const [i,value] of values.entries()) {
        for (const other of values.slice(0,i)) assert.ok(deltaE(value,other)>=5);
      }
    }
  }
});
