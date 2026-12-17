const test = require('node:test');
const assert = require('node:assert/strict');
const createApi = require('./server');

test('Сессия, одна попытка дня, пять отдельных ответов и итог', t => {
  t.mock.timers.enable({apis:['Date'],now:Date.UTC(2026,11,17,12)});
  const handle = createApi(':memory:');
  const user = {id:'1'};
  const data = {mode:'daily',level:'hard'};
  assert.equal(handle('startGame',null,data).status,401);
  const {id} = handle('startGame',user,data).body;
  assert.ok(id);
  assert.equal(handle('startGame',user,{...data,level:'easy'}).status,409);
  assert.equal(handle('finishGame',user,{id}).status,400);
  assert.equal(handle('revealRound',{id:'2'},{id,index:0}).status,400);
  for (let index=0;index<5;index++) {
    const req = {id,index};
    const shown = handle('revealRound',user,req).body;
    assert.deepEqual(Object.keys(shown),['target']);
    const answer = {...req,guess:shown.target,score:0};
    assert.equal(handle('submitRound',user,answer).status,400);
    t.mock.timers.tick(2500);
    assert.equal(handle('submitRound',user,{...req,guess:[0,-1,50]}).status,400);
    assert.equal(handle('submitRound',user,answer).body.score,10);
    assert.equal(handle('submitRound',user,answer).status,400);
  }
  const records = handle('getLeaderboard',user,{}).body;
  assert.equal(records.length,1);
  assert.equal(records[0].review,true);
  assert.equal(records[0].total,50);
  assert.deepEqual(handle('finishGame',user,{id}).body,records[0]);
  assert.deepEqual(handle('finishGame',user,{id}).body,records[0]);
  assert.equal(handle('getLeaderboard',user,{}).body.length,1);
  assert.equal(handle('finishGame',{id:'2'},{id}).status,400);
  t.mock.timers.tick(86400000);
  assert.equal(handle('startGame',user,data).status,200);
});

test('Одинаковые вызовы и просроченный ответ', t => {
  t.mock.timers.enable({apis:['Date'],now:Date.UTC(2026,11,17,12)});
  const handle=createApi(':memory:');
  const data={mode:'challenge',level:'extreme',challenge:'extreme-0123456789abcdef'};
  const targets=['1','2'].map(id=>{
    const user={id};
    const req={id:handle('startGame',user,data).body.id,index:0};
    const {target}=handle('revealRound',user,req).body;
    t.mock.timers.tick(18000);
    assert.equal(handle('submitRound',user,{...req,guess:target}).body.score,0);
    return target;
  });
  assert.deepEqual(targets[0],targets[1]);
});
