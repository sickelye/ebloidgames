/** @type {typeof import('./color')} */
const mathLib = globalThis.ColorMath;
/** @type {typeof import('./rules')} */
const rulesLib = globalThis.Rules;
const USE_MOCK_AUTH = true; // На сайте переключить на false и подключить server.js.
const temporary = new Map();
const storage = {
  read(key, fallback) {
    if (temporary.has(key)) return temporary.get(key);
    try { return JSON.parse(localStorage.getItem('color.'+key) ?? 'null') ?? fallback; }
    catch { return fallback; }
  },
  write(key,value) {
    try { localStorage.setItem('color.'+key,JSON.stringify(value)); }
    catch {
      temporary.set(key,value);
      document.getElementById('storage-warning').hidden=false;
      return;
    }
    temporary.delete(key);
  }
};
const randomCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>n.toString(16).padStart(2,'0')).join('');

const api = (() => {
  if (!USE_MOCK_AUTH) {
    const call = async (method,body={}) => {
      let res;
      try {
        res = await fetch('/api/games/color/'+method,{
          method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
          signal:AbortSignal.timeout(15000)
        });
      } catch { throw Error('Сервер не отвечает. Проверь соединение.'); }
      if (res.status===401 && method==='getCurrentUser') return null;
      if (res.status===401) throw Error('Сессия истекла. Войди снова.');
      if (!res.ok) throw Error(res.status===409 ? 'Попытка дня уже использована.' : 'Сервер не принял запрос. Обнови страницу.');
      return res.json();
    };
    return {
      getCurrentUser:()=>call('getCurrentUser'), startGame:data=>call('startGame',data),
      revealRound:data=>call('revealRound',data), submitRound:data=>call('submitRound',data),
      finishGame:data=>call('finishGame',data), getLeaderboard:()=>call('getLeaderboard')
    };
  }
  let game;
  function history() {
    const records=storage.read('history',[]);
    return Array.isArray(records) ? records.filter(r=>Number.isFinite(r?.total) &&
      typeof r.date==='string' && Number.isFinite(Date.parse(r.date+'T12:00Z')) &&
      ['solo','daily','challenge'].includes(r.mode) && Object.hasOwn(rulesLib.times,r.level)) : [];
  }
  return {
    getCurrentUser() {
      if (storage.read('logout',false)) return null;
      let profile = storage.read('profile',null);
      if (typeof profile?.displayName!=='string') {
        profile={login:'demo',displayName:'Игрок',avatarUrl:''};
        storage.write('profile',profile);
      }
      const date=mathLib.day(Date.now());
      return {...profile,date,played:storage.read('daily','')===date};
    },
    startGame(data) {
      game = rulesLib.start(data,Date.now(),randomCode());
      if (game.mode==='daily') {
        if (storage.read('daily','')===game.date) throw Error('Сегодня ты уже играл. Возвращайся в полночь по Москве.');
        storage.write('daily',game.date);
      }
      return {id:game.id,date:game.date};
    },
    revealRound:({index})=>rulesLib.reveal(game,index,Date.now()),
    submitRound({index,guess}) {
      const round=rulesLib.submit(game,index,guess,Date.now());
      if (game.rounds.length===5)
        storage.write('history',[rulesLib.finish(game),...history()].slice(0,100));
      return round;
    },
    finishGame:()=>rulesLib.finish(game),
    getLeaderboard:()=>history().sort((a,b)=>b.total-a.total).slice(0,10)
  };
})();
