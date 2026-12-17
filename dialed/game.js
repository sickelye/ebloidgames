'use strict';
const $ = id => document.getElementById(id);
const game = $('game');
$('menu').onclick=()=>{
  const expanded=document.body.classList.toggle('expanded');
  $('menu').setAttribute('aria-expanded',String(expanded));
  $('menu').setAttribute('aria-label',expanded?'Свернуть меню':'Развернуть меню');
};
$('search').onsubmit=e=>{
  e.preventDefault();
  const field=$('search').querySelector('input');
  const term=field.value.trim().toLowerCase();
  if (term==='цвет') return game.scrollIntoView();
  const match=Array.from($('rail').querySelectorAll('a')).find(a=>a.textContent.toLowerCase()===term);
  if (match) match.click();
  else notice('Выбери раздел из списка поиска.');
};
const modes = {solo:'Соло',daily:'Цвет дня',challenge:'Ссылка-вызов'};
const levels = {easy:'Easy',hard:'Hard',extreme:'Extreme'};
const paths = {
  solo:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
  daily:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18m-13 5 3 3 5-5',
  challenge:'M10 13a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2',
  arrow:'M4 12h16m-7-7 7 7-7 7',
  history:'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l4 2',
  speaker:'M3 9h4l5-4v14l-5-4H3z',
  on:'M16 8q4 4 0 8m3-11q7 7 0 14',off:'M16 9l6 6m0-6-6 6'
};
const icon = d => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const cssColor = hsb => 'rgb('+mathLib.rgb(hsb).map(c=>Math.round(c*255)).join(',')+')';
const dateLabel = date => new Date(date+'T12:00Z').toLocaleDateString('ru-RU',{day:'numeric',month:'short',timeZone:'Europe/Moscow'}).replace('.','');
let challenge = new URL(location.href).searchParams.get('challenge');
let mode = rulesLib.validLink(challenge) ? 'challenge' : 'solo';
let level = mode==='challenge' ? challenge.split('-')[0] : 'easy';
let state, session, user, guess, frame, busy=false;
let rounds = [];
let sound = storage.read('sound',true), audio;

function soundButton() {
  $('sound').innerHTML = icon(paths.speaker+(sound?paths.on:paths.off))+'<span>Звук</span>';
  $('sound').title = sound ? 'Выключить звук' : 'Включить звук';
  $('sound').setAttribute('aria-pressed',String(sound));
}
document.addEventListener('click',()=>{
  try {
    audio ??= new AudioContext();
    if (audio.state==='suspended') audio.resume().catch(()=>{});
  } catch {}
},true);
function beep(freq) {
  if (!audio || !sound) return;
  const osc=audio.createOscillator(), gain=audio.createGain(), now=audio.currentTime;
  osc.frequency.value=freq;
  gain.gain.setValueAtTime(.055,now);
  gain.gain.exponentialRampToValueAtTime(.0001,now+.22);
  osc.connect(gain).connect(audio.destination);
  osc.start(); osc.stop(now+.23);
}
$('sound').onclick=()=>{
  sound=!sound;
  soundButton();
  beep(660);
  storage.write('sound',sound);
};
soundButton();
function notice(message='') { $('notice').textContent=message; }
async function run(action) {
  if (busy) return;
  busy=true;
  try { await action(); }
  catch (error) {
    notice(error.message);
    if (!['start','auth_gate'].includes(state)) {
      state='error';
      stopClock();
      game.innerHTML='<div class="stage"><button class="secondary" id="back">В меню</button></div>';
      $('back').onclick=()=>run(menu);
    }
  } finally { busy=false; }
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    notice('Скопировано!');
  } catch { window.prompt('Выдели и скопируй текст',text); }
}
function link() {
  if (location.protocol==='file:') return 'index.html?challenge='+challenge;
  const url=new URL(location.pathname,location.origin);
  url.searchParams.set('challenge',challenge);
  return url.href;
}
function updateLink() {
  const url=new URL(location.href);
  if (mode==='challenge') url.searchParams.set('challenge',challenge);
  else url.searchParams.delete('challenge');
  try { history.replaceState(null,'',url); } catch {}
}
$('logout').onclick=()=>{
  if (busy) return;
  storage.write('logout',true);
  run(menu);
};
$('history').innerHTML=icon(paths.history)+'<span>Мои результаты</span>';
const dialog=document.querySelector('dialog');
dialog.querySelector('button').onclick=()=>dialog.close();
$('history').onclick=()=>run(async()=>{
  const results=await api.getLeaderboard();
  $('records').innerHTML=results.map(r=>`<div class="row record"><span>${dateLabel(r.date)} · ${modes[r.mode]} · ${levels[r.level]}</span><b>${r.total.toFixed(2)}${r.review?' · На проверку':''}</b></div>`).join('') || '<p>Сыграй первую партию, и здесь появится твой результат.</p>';
  dialog.showModal();
});

// Не перезапускаем партию при смене даты или изменениях в соседней вкладке.
async function refreshMenu() {
  if (state!=='start' || busy) return;
  const profile=await api.getCurrentUser();
  if (state!=='start' || busy) return;
  if (!profile) return menu();
  if (profile.played!==user.played || profile.date!==user.date) {
    user=profile;
    options();
  }
}
function syncMenu() {
  if (!document.hidden) refreshMenu().catch(error=>notice(error.message));
}
window.addEventListener('focus',syncMenu);
window.addEventListener('storage',e=>{
  if (e.key==='color.daily') syncMenu();
  if (e.key==='color.logout' && USE_MOCK_AUTH && !busy && ['auth_gate','start'].includes(state)) run(menu);
});
function scheduleMidnight() {
  const now=Date.now();
  const next=Date.parse(mathLib.day(now)+'T21:00:00Z');
  setTimeout(()=>{
    syncMenu();
    scheduleMidnight();
  },Math.max(1000,next-now+100));
}
scheduleMidnight();

async function menu() {
  user=await api.getCurrentUser();
  notice();
  $('user').hidden=$('history').hidden=!user;
  $('logout').hidden=!user || !USE_MOCK_AUTH;
  if (!user) {
    state='auth_gate';
    game.innerHTML='<div class="stage gate"><p>Играть можно после входа через Twitch.</p><button class="cta" id="login">Войти через Twitch</button></div>';
    $('login').onclick=()=>{
      if (!USE_MOCK_AUTH) {
        location.assign('/login/twitch?next='+encodeURIComponent(location.pathname+location.search));
        return;
      }
      storage.write('logout',false);
      run(menu);
    };
    return;
  }
  $('name').textContent=user.displayName;
  $('avatar').title=user.login;
  $('avatar').textContent=user.displayName.slice(0,1);
  if (user.avatarUrl) {
    const img=new Image();
    img.alt=user.displayName;
    img.src=user.avatarUrl;
    $('avatar').replaceChildren(img);
  }
  state='start';
  game.replaceChildren(document.querySelector('template').content.cloneNode(true));
  $('modes').innerHTML=Object.entries(modes).map(([id,title])=>
    `<button id="${id}">${icon(paths[id])}${title}</button>`).join('');
  $('levels').innerHTML=Object.entries(levels).map(([id,title])=>
    `<button id="${id}">${title}</button>`).join('');
  for (const id of Object.keys(modes)) $(id).onclick=()=>{
    mode=id;
    if (mode==='challenge' && rulesLib.validLink(challenge)) level=challenge.split('-')[0];
    options();
  };
  for (const id of Object.keys(levels)) $(id).onclick=()=>{level=id; options();};
  $('play').onclick=()=>run(async()=>{
    const controls=game.querySelectorAll('button');
    controls.forEach(button=>button.disabled=true);

    try {
      session=await api.startGame({mode,level,challenge:mode==='challenge'?challenge:null});
      rounds=[];
      $('logout').hidden=$('history').hidden=true;
      await reveal();
    } finally {
      controls.forEach(button=>button.disabled=false);
      if (state==='start') setTimeout(syncMenu,0);
    }
  });
  $('link').onclick=()=>copy(link());
  $('renew').onclick=()=>{
    challenge=null;
    options();
    notice('Готово! Скопируй новую ссылку.');
  };
  $('paste').onclick=()=>{
    const text=window.prompt('Вставь ссылку или результат друга');
    if (!text) return;
    const code=text.match(/[?&]challenge=([^&\s#]+)/)?.[1];
    if (!rulesLib.validLink(code)) return notice('Не вижу вызов. Скопируй ссылку целиком.');
    challenge=code;
    level=code.split('-')[0];
    options();
    notice('Вызов принят! Сложность — '+levels[level]+'.');
  };
  options();
}
function options() {
  notice();
  if (mode==='challenge' && (!rulesLib.validLink(challenge) || !challenge.startsWith(level+'-')))
    challenge=level+'-'+randomCode();
  updateLink();
  for (const id of [...Object.keys(modes),...Object.keys(levels)])
    $(id).setAttribute('aria-pressed',String(id===mode || id===level));
  const done=mode==='daily' && user.played;
  const seconds=(rulesLib.times[level]/1000).toLocaleString('ru-RU');
  $('timing').textContent=`Показ ${seconds} с · ${level==='extreme'?'на ответ 15 с':'ответ без таймера'}`;
  $('hint').textContent={
    solo:'Случайные цвета, попытки без ограничений.',
    daily:done?'Новые цвета в 00:00 по Москве.':'Одна попытка со старта игры. Сброс в 00:00 МСК.',
    challenge:location.protocol==='file:' ? 'Отправь ссылку другу. В своей игре он нажмёт «Вставить вызов».' : 'Скопируй ссылку другу. У вас будут одинаковые цвета и сложность.'
  }[mode];
  $('fair').hidden=mode==='solo';
  $('links').hidden=mode!=='challenge';
  $('paste').hidden=location.protocol!=='file:';
  $('play').toggleAttribute('disabled',done);
  $('play').innerHTML=done?'Сегодня уже сыграно':'Начать игру '+icon(paths.arrow);
}
function stage(title,contents) {
  notice();
  game.innerHTML=`<div class="stage"><div class="row"><b>Раунд ${rounds.length+1} / 5</b><span class="muted">${modes[mode]} · ${levels[level]}</span></div>
    <div class="progress"><div id="bar"></div></div>
    <h2>${title}</h2>${contents}</div>`;
  $('bar').style.transform='scaleX('+((rounds.length+1)/5)+')';
  if (game.getBoundingClientRect().top<56) game.scrollIntoView();
}
let wake, revealEnd, concealed=false;
function stopClock() {
  cancelAnimationFrame(frame);
  clearTimeout(wake);
}
function timer(ms,end,deadline=performance.now()+ms) {
  function expire() {
    stopClock();
    end();
  }
  // В фоне браузер может остановить кадры. Обе фазы используют общий отсчёт.
  wake=setTimeout(expire,Math.max(0,Math.ceil(deadline-performance.now())));
  function tick() {
    const left=deadline-performance.now();
    if (left<=0) return expire();
    $('time').textContent=(Math.ceil(left/100)/10).toFixed(1).replace('.',',')+' с';
    $('bar').style.transform='scaleX('+Math.min(1,left/ms)+')';
    frame=requestAnimationFrame(tick);
  }
  tick();
}
const request = ()=>({id:session.id,index:rounds.length});
function conceal() {
  if (mode==='solo' || state!=='reveal') return;
  concealed=true;
  const canvas=game.querySelector('canvas');
  if (!canvas) return;
  canvas.width=0;
  canvas.replaceWith('Цвет скрыт. Подбор начнётся по таймеру.');
}
window.addEventListener('blur',conceal);
window.addEventListener('pagehide',conceal);
document.addEventListener('visibilitychange',()=>{ if (document.hidden) conceal(); else syncMenu(); });
function screenKey(e) {
  if (e.key==='PrintScreen' || e.code==='PrintScreen' ||
      (e.metaKey && e.shiftKey && ['KeyS','Digit3','Digit4','Digit5'].includes(e.code))) conceal();
}
window.addEventListener('keydown',screenKey,true);
window.addEventListener('keyup',screenKey,true);

async function reveal() {
  concealed=false;
  state='reveal';
  const {target}=await api.revealRound(request());
  stage('Запомни цвет','<div class="patch" id="patch"></div><b id="time"></b>');
  if (mode==='solo') {
    $('patch').style.background=cssColor(target);
  } else {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=1;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle=cssColor(target);
    ctx.fillRect(0,0,1,1);
    $('patch').append(canvas);
    if (concealed || document.hidden || !document.hasFocus()) conceal();
  }
  beep(440);
  revealEnd=performance.now()+rulesLib.times[level];
  timer(rulesLib.times[level],recall,revealEnd);
}

const labels=['Оттенок','Насыщенность','Яркость'];
const max=[360,100,100];
function paint() {
  const color=cssColor(guess);
  $('patch').style.background=color;
  labels.forEach((_,i)=>{
    const track=$('track'+i);
    const stops=(i===0?[0,60,120,180,240,300,360]:[0,100]).map(n=>{
      const value=guess.slice();
      value[i]=n;
      return cssColor(value);
    });
    track.style.setProperty('--gradient','linear-gradient(to right,'+stops.join(',')+')');
    track.style.setProperty('--pos',guess[i]/max[i]*100+'%');
    track.style.setProperty('--color',color);
    track.setAttribute('aria-valuenow',String(guess[i]));
    $('value'+i).textContent=guess[i]+(i?'%':'°');
  });
}
function bindControl(_,i) {
  const track=$('track'+i);
  function set(value) {
    if (state!=='recall' || busy) return;
    if (level==='extreme' && performance.now()>=revealEnd+15000) return run(submit);
    guess[i]=Math.max(0,Math.min(max[i],Math.round(value)));
    paint();
  }
  function move(e) {
    if (!track.hasPointerCapture(e.pointerId)) return;
    const rect=track.getBoundingClientRect();
    set((e.clientX-rect.left)*max[i]/rect.width);
  }
  track.onpointerdown=e=>{
    if (!e.isPrimary || e.button!==0) return;
    track.setPointerCapture(e.pointerId);
    track.focus({preventScroll:true});
    move(e);
  };
  track.onpointermove=move;
  track.onkeydown=e=>{
    const dir={ArrowLeft:-1,ArrowDown:-1,ArrowUp:1,ArrowRight:1}[e.key];
    if (dir) {
      e.preventDefault();
      set(guess[i]+dir*(e.shiftKey?5:1));
    }
  };
  $('minus'+i).onclick=()=>set(guess[i]-1);
  $('plus'+i).onclick=()=>set(guess[i]+1);
}
function recall() {
  state='recall';
  guess=[0,50,50];
  stage('Повтори цвет <span id="time"></span>',`<div class="patch" id="patch"></div>
  <div class="controls">${labels.map((label,i)=>`<div class="control"><label>${label} <b id="value${i}"></b></label>
    <button id="minus${i}" aria-label="Уменьшить — ${label}">−</button>
    <div class="track" id="track${i}" role="slider" aria-label="${label}" tabindex="0" aria-valuemin="0" aria-valuemax="${max[i]}"></div>
    <button id="plus${i}" aria-label="Увеличить — ${label}">+</button></div>`).join('')}</div>
    <button class="cta" id="submit">Подтвердить</button>`);
  labels.forEach(bindControl);
  paint();
  $('track0').focus({preventScroll:true});
  $('submit').onclick=()=>run(submit);
  if (level==='extreme') timer(15000,()=>run(submit),revealEnd+15000);
}
document.addEventListener('keydown',e=>{
  if (e.key!=='Enter' || !game.contains(document.activeElement)) return;
  if (e.repeat) return e.preventDefault();
  if (state==='recall') {
    e.preventDefault();
    run(submit);
  }
});
async function submit() {
  stopClock();
  $('submit').setAttribute('disabled','');
  const r=await api.submitRound({...request(),guess});
  state='round_result';
  const last=rounds.length===4;
  stage(r.late?'Время вышло!':reaction('round',r.score),`
    <div class="split">${[r.target,r.guess].map((c,i)=>`<div><div class="patch" style="background:${cssColor(c)}"></div>
      <b>${i?'Твой':'Загаданный'}</b><br><small>${c[0]}° · ${c[1]}% · ${c[2]}%</small></div>`).join('')}</div>
    <div class="big">${r.score.toFixed(2)} <small>/ 10</small></div>
    <button class="cta" id="next">${last?'Узнать итог':'Следующий раунд'} ${icon(paths.arrow)}</button>`);
  rounds.push(r);
  beep(330+r.score*44);
  $('next').focus({preventScroll:true});
  $('next').onclick=()=>run(last?finish:reveal);
}
async function finish() {
  const {total,date,review}=await api.finishGame({id:session.id});
  state='final';
  const squares=rounds.map(({score})=>score>=9?'🟩':score>=7.5?'🟨':score>=5.5?'🟧':'🟥').join('');
  const title=modes[mode]+(mode==='daily'?' ('+dateLabel(date)+')':'');
  const share=`eblo.id/games/color · ${title}\n${total.toFixed(2)} / 50 · ${levels[level]}\n${squares}`+(mode==='challenge'?'\n'+link():'');
  game.innerHTML=`<div class="stage summary"><span class="muted">${title} · ${levels[level]}</span>
    <h2>${reaction('final',total)}</h2><div class="big">${total.toFixed(2)} <small>/ 50</small></div>
    <p>${squares}</p>${review?'<p>Серия точных попаданий отмечена для проверки. Баллы сохранены.</p>':''}${rounds.map((r,i)=>`<div class="row record">Раунд ${i+1}<span class="row">
      <i class="mini" style="background:${cssColor(r.target)}"></i><i class="mini" style="background:${cssColor(r.guess)}"></i></span>
      <b>${r.score.toFixed(2)}</b></div>`).join('')}
    <button class="cta" id="copy">Скопировать результат</button><button class="secondary" id="back">В меню</button></div>`;
  $('copy').focus({preventScroll:true});
  $('copy').onclick=()=>copy(share);
  $('back').onclick=()=>run(menu);
  beep(880);
}
run(menu);
