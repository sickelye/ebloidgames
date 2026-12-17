// Node.js 24. Подключить после проверки сессии Twitch и защиты от CSRF на сайте.
// POST /api/games/color/:method с JSON. В handle передавать только профиль из сессии.
// Ответ {status,body}. Запускать с приватным путём к БД вне каталога статики.
const {DatabaseSync} = require('node:sqlite');
const {randomUUID} = require('node:crypto');
const rules = require('./rules');
const {day} = require('./color');

module.exports = function createApi(path) {
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY, player TEXT NOT NULL, daily TEXT, state TEXT, total REAL, result TEXT,
    UNIQUE(player,daily))`);
  return function handle(method,profile,data) {
    if (!profile?.id) return {status:401,body:null};
    const {id:player,login,displayName,avatarUrl} = profile;
    const now = Date.now();
    const ok = body => ({status:200,body});
    db.exec('BEGIN IMMEDIATE');
    try {
      let body;
      if (method==='getCurrentUser') {
        const played = !!db.prepare('SELECT 1 FROM games WHERE player=? AND daily=?').get(player,day(now));
        body = {login,displayName,avatarUrl,played,date:day(now)};
      } else if (method==='getLeaderboard') {
        body = db.prepare('SELECT result FROM games WHERE player=? AND total IS NOT NULL ORDER BY total DESC LIMIT 10')
          .all(player).map(row=>JSON.parse(String(row.result)));
      } else if (method==='startGame') {
        const game = rules.start(data,now,randomUUID());
        const daily = game.mode==='daily' ? game.date : null;
        const row = db.prepare('INSERT OR IGNORE INTO games(id,player,daily,state) VALUES (?,?,?,?)')
          .run(game.id,player,daily,JSON.stringify(game));
        if (!row.changes) {
          db.exec('ROLLBACK');
          return {status:409,body:null};
        }
        body = {id:game.id,date:game.date};
      } else {
        const row = db.prepare('SELECT state,result FROM games WHERE player=? AND id=?').get(player,data.id);
        if (method==='finishGame' && row?.result) {
          body = JSON.parse(String(row.result));
        } else {
          if (!row?.state) throw Error('Игра недоступна');
          const game = JSON.parse(String(row.state));
          if (method==='revealRound') body = rules.reveal(game,data.index,now);
          else if (method==='submitRound') body = rules.submit(game,data.index,data.guess,now);
          else if (method==='finishGame') body = rules.finish(game);
          else throw Error('Неизвестный метод');
          // Итог фиксируется в той же транзакции, что и пятый ответ.
          if (game.rounds.length===5) {
            const result = rules.finish(game);
            db.prepare('UPDATE games SET state=NULL,total=?,result=? WHERE id=?').run(result.total,JSON.stringify(result),game.id);
          } else {
            db.prepare('UPDATE games SET state=? WHERE id=?').run(JSON.stringify(game),game.id);
          }
        }
      }
      db.exec('COMMIT');
      return ok(body);
    } catch (error) {
      db.exec('ROLLBACK');
      if (error.code==='ERR_SQLITE_ERROR') throw error;
      return {status:400,body:null};
    }
  };
};
