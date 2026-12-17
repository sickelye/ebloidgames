const Rules = (() => {
  const math = typeof module === 'undefined' ? /** @type {typeof import('./color')} */ (globalThis.ColorMath) : require('./color');
  const times = {easy:4000,hard:2500,extreme:1500};
  const validLink = code => typeof code === 'string' && /^(easy|hard|extreme)-[a-f0-9]{16}$/.test(code);
  function start({mode,level,challenge}, now, id) {
    if (typeof level !== 'string' || !Object.hasOwn(times,level) || !['solo','daily','challenge'].includes(mode))
      throw Error('Проверь режим и сложность.');
    if (mode === 'challenge' && (!validLink(challenge) || !challenge.startsWith(level+'-')))
      throw Error('Ссылка не подходит. Создай новую.');
    const date = math.day(now);
    const key = mode === 'daily' ? date : mode === 'challenge' ? challenge : id;
    return {id,date,mode,level,colors:math.palette(key,level),rounds:[],shown:null};
  }
  function reveal(game,index,now) {
    if (game.shown !== null || index !== game.rounds.length || index >= 5)
      throw Error('Этот раунд уже сыгран.');
    game.shown = now;
    return {target:game.colors[index]};
  }
  function submit(game,index,guess,now) {
    if (game.shown === null || index !== game.rounds.length || !Array.isArray(guess) ||
        guess.length !== 3 || !guess.every((n,i)=>Number.isInteger(n) && n>=0 && n<=(i?100:360)))
      throw Error('Проверь ответ и номер раунда.');
    const elapsed = now-game.shown-times[game.level];
    if (elapsed < -100) throw Error('Цвет ещё на экране.');
    const target = game.colors[index];
    // Секунда на доставку автоматического ответа.
    const late = game.level === 'extreme' && elapsed > 16000;
    const round = {target,guess,score:late ? 0 : math.score(target,guess),late};
    game.rounds.push(round);
    game.shown = null;
    return round;
  }
  function finish({rounds,mode,level,date}) {
    if (rounds.length !== 5) throw Error('Сначала доиграй пять раундов.');
    const review = mode!=='solo' && rounds.filter(r=>r.score===10).length>=4;
    return {mode,level,date,...(review ? {review:true} : {}),total:Math.round(rounds.reduce((sum,r)=>sum+r.score,0)*100)/100};
  }
  return {times,validLink,start,reveal,submit,finish};
})();
if (typeof module !== 'undefined') module.exports = Rules;
if (typeof window !== 'undefined') globalThis.Rules = Rules;
