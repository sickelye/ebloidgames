const USE_MOCK_AUTH = true; // На сайте переключить на false и подключить обработчики /api/games/gravity.
const temporary = new Map();
const storage = {
  read(key, fallback) {
    if (temporary.has(key)) return temporary.get(key);
    try { return JSON.parse(localStorage.getItem('gravity.'+key) ?? 'null') ?? fallback; }
    catch { return fallback; }
  },
  write(key,value) {
    try {
      localStorage.setItem('gravity.'+key,JSON.stringify(value));
      temporary.delete(key);
    }
    catch {
      temporary.set(key,value);
      document.getElementById('storage-warning').hidden=false;
      return;
    }
    temporary.delete(key);
  }
};


const api=(()=>{
  // POST за проверкой Twitch-сессии и CSRF. startGame привязывает id к игроку,
  // версии физики, времени старта и канонической Tracks.config (дата сервера).
  // finishGame принимает только id, число тиков и смены управления [тик, маска].
  // На сервере проверить длительность, порядок и диапазоны, повторить Physics.step
  // до первого финиша/краша, сохранить вычисленный результат один раз в транзакции.
  // getLeaderboard возвращает массив {title,score,date} из записей игрока.
  if (!USE_MOCK_AUTH) {
    async function call(method,data={}) {
      let response;
      try {
        response=await fetch('/api/games/gravity/'+method,{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify(data),signal:AbortSignal.timeout(15000)
        });
      } catch { throw Error('Сервер не отвечает. Проверь соединение.'); }
      if (response.status===401 && method==='getCurrentUser') return null;
      if (!response.ok) throw Error(response.status===401?'Сессия истекла. Войди снова.':'Сервер не принял заезд.');
      return response.json();
    }
    return {
      getCurrentUser:()=>call('getCurrentUser'),startGame:data=>call('startGame',data),
      finishGame:({id,ticks,inputs})=>call('finishGame',{id,ticks,inputs}),
      getLeaderboard:()=>call('getLeaderboard')
    };
  }
  const history=()=>{
    const rows=storage.read('history',[]);
    return Array.isArray(rows)?rows.filter(row=>typeof row?.score==='string'&&
      typeof row.key==='string'&&typeof row.title==='string'&&typeof row.date==='string'):[];
  };
  return {
    getCurrentUser() {
      if (storage.read('logout',false)) return null;
      let profile=storage.read('profile',null);
      if (typeof profile?.displayName!=='string') {
        profile={login:'demo',displayName:'Игрок',avatarUrl:''};
        storage.write('profile',profile);
      }
      return profile;
    },
    startGame:()=>({id:crypto.getRandomValues(new Uint32Array(2)).join('-')}),
    finishGame({result}) {
      const rows=history().filter(r=>r.key!==result.key);
      storage.write('history',[result,...rows].slice(0,100));
    },
    getLeaderboard:history
  };
})();
