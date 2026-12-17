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
  if (term==='гравити') return game.scrollIntoView();
  const match=Array.from($('rail').querySelectorAll('a')).find(a=>a.textContent.toLowerCase()===term);
  if (match) match.click();
  else notice('Выбери раздел из списка поиска.');
};

const face=document.querySelector('.brand img');
face.addEventListener('load',()=>{if(bike)render();});
const ctx=document.querySelector('canvas').getContext('2d',{alpha:false});
const {FIXED_DT,local,axle,helmet}=Physics;
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const TAU=2*Math.PI;
let width,height,dpr,scale,camX,camY;
let backdrop,forest,lcd=storage.read('lcd',false);
let bike,track,settings,oldBest,ghost,ghostIndex,inputs,session;
let state='gate',showGhost=storage.read('ghost',true),particles=[];
let lastTime,accumulator=0,deadTime=0,nextFlag=100,smoke=0,share='';
const colors=()=>lcd?
  {ink:'#252f1e',light:'#b8c298',green:'#293522',dirt:'#929e76',steel:'#596545',edge:'#25331b'}:
  {ink:'#0b1011',light:'#edf0e9',green:'#b1e44e',dirt:'#181c1d',steel:'#899597',edge:'#b6dd69'};
function path(c,points) {
  c.beginPath();
  for (const [x,y] of points) c.lineTo(x,y);
}
function poly(c,color,...points) {
  path(c,points);
  c.fillStyle=color;
  c.fill();
}
function line(c,color,w,...points) {
  path(c,points);
  c.strokeStyle=color;c.lineWidth=w;c.stroke();
}
function circle(c,x,y,r,color,stroke,w=1) {
  c.beginPath();c.arc(x,y,r,0,TAU);
  if (color) { c.fillStyle=color;c.fill(); }
  if (stroke) { c.strokeStyle=stroke;c.lineWidth=w;c.stroke(); }
}
function layer(w) {
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(w*dpr);canvas.height=Math.ceil(height*dpr);
  const c=canvas.getContext('2d');
  c.scale(dpr,dpr);
  return c;
}
function pine(c,x,y,h,color,random) {
  const p=[[x,y-h]];
  for(let i=1;i<=9;i++) {
    const w=h*(.035+.013*i)*(.75+.4*random());
    p.push([x+w,y-h+i*h*.1],[x+w*.43,y-h+(i-.7)*h*.1]);
  }
  c.fillStyle=color;
  c.fillRect(x-h*.014,y-h*.78,h*.028,h*.8);
  poly(c,color,...p,...p.slice().reverse().map(([u,v])=>[2*x-u,v]));
}
// Монохромный пейзаж рисуем один раз в сетке экрана. У дороги и байка
// разрешение выше, чтобы на большой диагонали были видны обод и спицы.
function lcdSky(){
  const w=Math.min(560,Math.round(width)),h=Math.round(w*height/width);
  backdrop=document.createElement('canvas');
  backdrop.width=w;backdrop.height=h;
  const c=backdrop.getContext('2d'),rng=Tracks.mulberry32(712);
  const sky=c.createLinearGradient(0,0,0,h);
  sky.addColorStop(0,'#c7d4a9');sky.addColorStop(.42,'#e1e9be');sky.addColorStop(1,'#bccd9d');
  c.fillStyle=sky;c.fillRect(0,0,w,h);
  const sunX=Math.round(w*.747),sunY=Math.round(h*.286),r=Math.round(Math.min(w*.084,h*.089));
  c.fillStyle='#f0f3ce';
  for(let dy=-r;dy<=r;dy++){
    const dx=Math.round(Math.sqrt(r*r-dy*dy));
    if(dy<r*.23||dy%4)c.fillRect(sunX-dx,sunY+dy,dx*2,1);
  }
  for(let i=0;i<16;i++){
    const x=Math.floor(rng()*w),y=Math.floor(h*(.16+.2*rng()));
    c.fillStyle='#eef2d05c';
    c.fillRect(x,y,Math.ceil(12+rng()*38),1);
    c.fillRect(x+6,y-1,Math.ceil(9+rng()*13),1);
  }
  const ridge=(points,color,shade)=>{
    c.fillStyle=color;
    let j=0;
    for(let i=0;i<w;i++){
      const u=i/w;
      while(u>points[j+1][0])j++;
      const [x0,y0]=points[j],[x1,y1]=points[j+1];
      const y=Math.round(h*(y0+(y1-y0)*(u-x0)/(x1-x0))+.9*Math.sin(i*.27)+rng()*1.5);
      c.fillStyle=color;c.fillRect(i,y,1,h-y);
      if(y1<y0){
        c.fillStyle=shade;
        for(let l=i%2;l<Math.min(18,(x1-u)*w);l+=2)c.fillRect(i,y+l,1,1);
      }
    }
  };
  ridge([[0,.395],[.11,.29],[.21,.425],[.32,.34],[.39,.38],[.47,.26],[.53,.39],[.57,.344],[.71,.49],[.84,.32],[.87,.35],[.94,.26],[1,.36]],'#c5d1a6','#aaba94');
  ridge([[0,.35],[.15,.49],[.24,.434],[.39,.58],[.59,.423],[.655,.51],[.81,.393],[.94,.51],[1,.45]],'#b7c69b','#a4b38d');
  c.fillStyle='#aaba90';
  for(let x=0;x<w;x++){
    const y=Math.round(h*(.543+.044*Math.sin(10*x/w)-.027*Math.cos(21*x/w)));
    c.fillRect(x,y,1,h-y);
    if(rng()<.28){
      const size=Math.round((.025+rng()*.048)*h);
      for(let j=0;j<size;j++){
        const dx=Math.floor(j*.18);
        c.fillRect(x-dx,y-size+j,1+2*dx,1);
      }
    }
  }
  const haze=c.createLinearGradient(0,h*.36,0,h*.78);
  haze.addColorStop(0,'#d7e3b300');haze.addColorStop(1,'#d7e3b3');
  c.fillStyle=haze;c.fillRect(0,0,w,h);
  for(const [x,y,z] of [[.63,.24,1],[.606,.21,.7],[.655,.207,.65]]) {
    line(c,'#819369',1,[w*x-4*z,h*y-2*z],[w*x,h*y],[w*x+4*z,h*y-2*z]);
  }
}
function scenery() {
  const w=width,h=height,rng=Tracks.mulberry32(731);
  const c=layer(w);
  backdrop=c.canvas;
  const sky=c.createLinearGradient(0,0,0,h*.76);
  sky.addColorStop(0,lcd?'#b9c597':'#101418');
  sky.addColorStop(.57,lcd?'#c3cea4':'#293638');
  sky.addColorStop(1,lcd?'#aab78c':'#657365');
  c.fillStyle=sky;c.fillRect(0,0,w,h);
  const space=h/12;
  c.fillStyle=lcd?'#27301610':'#ebf5ed08';
  for(let x=0;x<w;x+=space)c.fillRect(Math.floor(x),0,1,h);
  for(let y=0;y<h;y+=space)c.fillRect(0,Math.floor(y),w,1);
  for(let i=0;i<w/4;i++) {
    c.fillStyle='rgba(232,244,218,'+rng()*.64+')';
    const side=rng()>.92?2:1;
    c.fillRect(rng()*w,rng()*h*.56,side,side);
  }
  const mx=w*.754,my=h*.285,r=Math.min(h*.093,w*.068);
  const glow=c.createRadialGradient(mx,my,0,mx,my,4.2*r);
  glow.addColorStop(0,'#e8f7af48');glow.addColorStop(1,'#e8f7af00');
  circle(c,mx,my,r*4.2,glow);
  circle(c,mx,my,r,lcd?'#d5deb4':'#f3f5d6');
  for(let i=0;i<18;i++) {
    const x=rng()*w,y=h*(.2+.22*rng()),a=rng()*w*.18;
    poly(c,lcd?'#84936a44':'#bcc9bd1c',[x-a,y],[x,y-h*.008],[x+a*.35,y]);
  }
  // Неровный гребень с освещёнными гранями.
  function ridge(anchors,color,light,rough) {
    const p=[];
    for(let i=1;i<anchors.length;i++) {
      const [x0,y0]=anchors[i-1],[x1,y1]=anchors[i];
      const n=Math.ceil((x1-x0)*w/4);
      for(let j=0;j<n;j++) {
        const f=j/n;
        p.push([w*(x0+(x1-x0)*f),h*(y0+(y1-y0)*f+rough*(rng()-.5+.5*Math.sin(j*.55)))]);
      }
    }
    poly(c,color,...p,[w,h],[0,h]);
    for(let i=1;i<p.length-1;i++) {
      const [x,y]=p[i];
      if(p[i-1][1]<y || p[i+1][1]<y)continue;
      const side=x<mx?1:-1;
      const tip=p[clamp(i+side*(1+Math.floor(rng()*6)),0,p.length-1)];
      poly(c,light,p[i],tip,[x+side*h*.058,y+h*(.07+rng()*.07)],[x+side*h*.012,y+h*.047]);
    }
  }
  ridge([[0,.37],[.1,.29],[.215,.46],[.36,.355],[.4,.39],[.53,.24],[.577,.34],[.61,.3],[.71,.448],[.8,.366],[.84,.39],[.92,.26],[1,.36]],
    lcd?'#a2ae85':'#3e4d4d',lcd?'#b7c298':'#60706b',.021);
  ridge([[0,.33],[.11,.48],[.2,.39],[.34,.57],[.47,.45],[.56,.54],[.68,.37],[.74,.47],[.87,.32],[.935,.4],[1,.34]],
    lcd?'#899770':'#303e41',lcd?'#98a67d':'#435353',.016);
  for(let i=0;i<2;i++) {
    const color=lcd?['#78845f','#66734e'][i]:['#243134','#1b272a'][i];
    for(let x=0;x<w+5;x+=3) {
      const y=h*(.535+i*.095+.045*Math.sin(x/h*5+4*i)-.04*Math.cos(x/h*8));
      c.fillStyle=color;c.fillRect(x,y,4,h-y);
      pine(c,x,y+3,h*(.018+rng()*.068),color,rng);
    }
  }
  const f=layer(w);
  forest=f.canvas;
  for(let x=0;x<w;x+=4) {
    const y=h*(.658-.095*Math.cos(TAU*x/w*2)-.018*Math.cos(TAU*x/w*5));
    const color=lcd?'#51603f':'#131e20';
    f.fillStyle=color;f.fillRect(x,y,5,h-y);
    const size=h*(.045+rng()**4*.22);
    for(const offset of [-w,0,w])pine(f,x+offset,y+5,size,color,rng);
  }
}
function resize() {
  const canvas=ctx.canvas;
  width=canvas.clientWidth;height=canvas.clientHeight;
  if (!width || !height) return;
  dpr=Math.min(devicePixelRatio||1,lcd?1.5:2);
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.lineJoin=ctx.lineCap='round';
  if(lcd)lcdSky();else scenery();
  camera(1,true);
  render();
}
function camera(dt,snap=false) {
  const base=Math.min(height/7.65,width/10.25);
  const speed=clamp(bike.vx/16,0,1);
  const zoom=base/(1+(reduce?0:.33*speed+.2*Math.min(bike.air,1)));
  const f=snap||reduce?1:1-Math.exp(-dt*7);
  scale=snap?zoom:scale+(zoom-scale)*f;
  if(settings.mode==='endless')track.stream(bike.x,scale);
  const targetX=bike.x+(width/scale)*(.195+speed*.06);
  const ground=track.height(bike.x);
  const look=track.height(bike.x+3.4*speed);
  const targetY=ground+(look-ground)*.36+Math.max(0,bike.y-ground-.83)*.72+.202*height/scale;
  camX=snap?targetX:camX+(targetX-camX)*(reduce?1:1-Math.exp(-dt*13));
  camY=snap?targetY:camY+(targetY-camY)*f;
  camY=clamp(camY,bike.y-.23*height/scale,bike.y+.285*height/scale);
}
function flag(x,label,finish=false,record=false) {
  const {ink,light,green}=colors();
  const y=track.height(x);
  ctx.save();ctx.translate(x,y);ctx.scale(1,-1);
  const h=finish?2.54:2.17;
  line(ctx,ink,.081,[0,0],[0,-h]);
  line(ctx,light,.037,[0,0],[0,-h]);
  circle(ctx,0,-h,.049,light);
  const a=record?1.84:1.26;
  const top=-h+.055;
  poly(ctx,record?'#efc260':green,[0,top],[a,top],[a-.13,top+.21],[a,top+.42],[0,top+.42]);
  if (finish || !label) {
    for(let i=0;i<7;i++)for(let j=0;j<3;j++){
      ctx.fillStyle=(i+j)%2?ink:light;ctx.fillRect(i*.14,top+j*.14,.143,.143);
    }
  }
  if (label) {
    ctx.fillStyle=lcd?light:ink;
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.scale(.01,.01);ctx.font='800 29px Handjet,sans-serif';
    ctx.fillText(label,a*47,(top+.215)*100,a*82);
  }
  ctx.restore();
}
function truss(chunk) {
  const {ink,steel,light}=colors();
  const start=chunk.deckStart,end=chunk.deckEnd;
  const bottom=Math.min(track.height(start),track.height(end))-1.24;
  const count=Math.ceil((end-start)/1.52),dx=(end-start)/count;
  const paint=lcd?ink:'#ba8544',beam=lcd?steel:'#60503f';
  for(let i=0;i<count;i++){
    const x=start+i*dx,u=x+dx,y=track.height(x)-.10,v=track.height(u)-.10;
    line(ctx,ink,.155,[x,y],[u,v]);
    line(ctx,beam,.10,[x,bottom],[u,bottom]);
    line(ctx,paint,.071,[x,y],[x+dx/2,bottom],[u,v]);
    line(ctx,steel,.052,[x,y],[x,bottom]);
    line(ctx,beam,.055,[x,y-.02],[u,v-.02]);
    circle(ctx,x,y-.02,.037,light);
    if(i%3===0) {
      line(ctx,ink,.20,[x,bottom],[x,bottom-5]);
      line(ctx,beam,.092,[x,bottom],[x,bottom-5]);
      line(ctx,beam,.069,[x,bottom-.8],[u,bottom]);
    }
  }
  if(chunk.type==='bridge'){
    for(const x of [start,end])line(ctx,beam,.105,[x,bottom],[x,track.height(x)+.94]);
    const cables=[];
    for(let i=0;i<=24;i++) {
      const t=i/24,x=start+(end-start)*t,y=track.height(x)+.3+.64*(2*t-1)**2;
      cables.push([x,y]);
      if(i%3===0)line(ctx,steel,.024,[x,y],[x,track.height(x)]);
    }
    line(ctx,steel,.034,...cables);
  }
}
function sign(x,warning=false) {
  const {ink,light,steel}=colors(),y=track.height(x);
  ctx.save();ctx.translate(x,y);
  line(ctx,ink,.082,[0,0],[0,.91]);line(ctx,steel,.043,[0,0],[0,.91]);
  ctx.fillStyle=ink;ctx.fillRect(-.44,.55,.88,.54);
  ctx.fillStyle=lcd?light:warning?'#e89950':'#edd177';ctx.fillRect(-.407,.58,.814,.48);
  for(const a of [-.25,.04])line(ctx,ink,.089,[a,.985],[a+.15,.82],[a,.655]);
  ctx.restore();
}
function terrain(left,right) {
  const {ink,edge,dirt}=colors(), p=track.points;
  const start=track.segment(left),end=track.segment(right)+1;
  const floor=camY-height/scale,ceiling=camY+height/scale;
  const surface=[[left-.5,track.height(left-.5)]];
  for(let i=start;i<=end;i++)surface.push([p[i].x,p[i].y]);
  surface.push([right+.4,track.height(right+.4)]);
  const visible=track.chunks.filter(c=>c.x<right+1&&c.end>left-1);
  const spans=visible.filter(c=>c.deckEnd);
  const spanAt=x=>spans.find(k=>x>=k.deckStart&&x<=k.deckEnd);
  const fill=surface.map(([x,y])=>{
    const span=spanAt(x);
    return [x,span?span.y-1.42:y];
  });
  ctx.save();
  poly(ctx,dirt,...fill,[right+.5,floor],[left-.5,floor]);
  ctx.clip();
  // Слои породы следуют настоящему профилю. Верхняя кромка совпадает с коллизией.
  for(let layer=0;layer<3;layer++){
    const strip=fill.map(([x,y])=>[x,y-.16-layer*.23-.075*Math.sin(x*2+layer)-.028*Math.cos(8*x)]);
    line(ctx,lcd?['#849063','#788257','#88956b'][layer]:['#394438','#2b342e','#212926'][layer],.265,...strip);
  }
  ctx.beginPath();
  for(let x=Math.floor(left*5)/5;x<right+height/scale;x+=.2) {
    ctx.moveTo(x,ceiling);ctx.lineTo(x-height*2/scale,floor);
  }
  ctx.lineWidth=.012;ctx.strokeStyle=lcd?'#28321e50':'#aabcb21a';ctx.stroke();
  for(let i=Math.floor(left*4);i<right*4;i++) {
    const random=Tracks.mulberry32(i+12),x=i*.25,y=track.height(x);
    for(let j=0;j<3;j++){
      const v=y-.12-random()*1.04,r=.023+random()*.071;
      poly(ctx,lcd?'#49563766':'#0a1111a0',[x-r,v],[x,v+r],[x+1.6*r,v+.4*r],[x+.6*r,v-.58*r]);
    }
  }
  ctx.restore();
  for(const span of spans)truss(span);
  line(ctx,ink,.172,...surface);
  line(ctx,lcd?'#768056':'#597037',.105,...surface);
  line(ctx,edge,.045,...surface);
  for(let i=Math.floor(left*4);i<right*4;i++) {
    const random=Tracks.mulberry32(i+12),x=i*.25,y=track.height(x);
    if(spanAt(x)){
      line(ctx,lcd?ink:'#e9bb71',.043,[x,y-.051],[x+.04,y-.12]);
    } else if(random()>.6&&Math.abs(x)>1.3) {
      for(let j=0;j<5;j++)line(ctx,lcd?ink:'#94b653',.012,[x,y+.018],[x+(random()-.5)*.24,y+.04+random()*.095]);
    }
  }
  for(const c of visible) {
    if(c.deckStart)sign(c.deckStart-.44);
    else if(['launch','pit','drop','quarry','descent'].includes(c.type))sign(c.x-.5,true);
  }
  if(left< -1.65)flag(-1.85,'СТАРТ');
  if(right>track.finish)flag(track.finish,'',true);
  if(settings.mode==='endless') {
    for(let x=Math.max(100,Math.ceil(left/100)*100);x<=right;x+=100)flag(x,x+' м');
    if(oldBest?.distance>0 && oldBest.distance>=left-2 && oldBest.distance<=right)flag(oldBest.distance,'Твой рекорд',false,true);
  }
}
// Режим маленького ЖК-экрана. Две грани дороги сходятся в глубину,
// дальняя кромка только для перспективы, ближняя — физическая линия.
function lcdRoad(left,right) {
  const ink='#273b24',mid='#60774f',sky='#d9e5b6',p=track.points;
  const px=1/(dpr*scale);
  const a=track.segment(left-1),b=track.segment(right+1)+1;
  const edge=[[left-1,track.height(left-1)]];
  for(let i=a;i<=b;i++)edge.push([p[i].x,p[i].y]);
  edge.push([right+1,track.height(right+1)]);
  const back=edge.map(([x,y])=>[x+.48,y+.32]);
  // Просвет под эстакадой и диагональные раскосы.
  for(const span of track.chunks) {
    if(!span.deckEnd||span.deckEnd<left||span.deckStart>right)continue;
    const steps=Math.ceil((span.deckEnd-span.deckStart)/1.5),dx=(span.deckEnd-span.deckStart)/steps;
    for(let i=0;i<steps;i++){
      const x=span.deckStart+dx*i,y=track.height(x),v=track.height(x+dx);
      line(ctx,mid,px*1.35,[x,y],[x+dx*.5,(y+v)*.5-.88],[x+dx,v]);
      line(ctx,mid,px*1.35,[x,y-.88],[x+dx,v-.88]);
      if(i%3===0)line(ctx,mid,px*2,[x,y-.88],[x,y-2.6]);
    }
  }
  line(ctx,'#8b9d70',.142,...edge);
  poly(ctx,'#d0deaa',...edge,...back.slice().reverse());
  line(ctx,mid,px,...back);
  for(let i=Math.floor(left);i<right;i++){
    const y=track.height(i);
    line(ctx,'#909e79',px,[i,y],[i+.48,y+.32]);
  }
  line(ctx,ink,Math.max(.049,px*1.8),...edge);
  const gate=(x,finish)=>{
    const y=track.height(x);
    for(const offset of [0,.48]){
      const h=offset ? .32:0;
      line(ctx,ink,px*1.45,[x+offset,y+h],[x+offset,y+h+2.32]);
      for(let i=0;i<5;i++){
        ctx.fillStyle=i%2?sky:ink;
        ctx.fillRect(x+offset-.05,y+h+.42*i,.1,.22);
      }
    }
    line(ctx,ink,px*2,[x,y+2.32],[x+.48,y+2.64]);
    if(finish)for(let i=0;i<6;i++)for(let j=0;j<4;j++){
      ctx.fillStyle=(i+j)%2?ink:sky;
      ctx.fillRect(x+.48+i*.13,y+2.12+j*.13,.13,.13);
    }
    else poly(ctx,ink,[x+.48,y+2.64],[x+1.23,y+2.4],[x+.48,y+2.16]);
  };
  if(left< -1.6)gate(-1.85,false);
  if(right>track.finish)gate(track.finish,true);
  if(mode==='endless'){
    for(let x=Math.max(100,Math.ceil(left/100)*100);x<=right;x+=100)flag(x,x+' м');
    if(oldBest?.distance>0&&oldBest.distance>=left-2&&oldBest.distance<=right)flag(oldBest.distance,'Твой рекорд',false,true);
  }
}
function posture(b){
  const lean=b.lean,down=b.crouch;
  const hip=[-.27+lean*.27,.26+.085*Math.abs(lean)-.109*down];
  const neck=[.071+.49*lean+clamp(b.omega*.012,-.06,.06),.82-.16*lean*lean-.155*down];
  const foot=[-.13,-.246],grip=[.43,.418];
  // Сгибаем колено вперёд и локоть назад при изменении длины до опоры.
  function joint([x,y],[u,v],length,side){
    const dx=u-x,dy=v-y,d=Math.max(.001,Math.hypot(dx,dy));
    const k=side*Math.sqrt(Math.max(.003,length*length-d*d*.25))/d;
    return [(x+u)*.5-dy*k,(y+v)*.5+dx*k];
  }
  return {hip,neck,foot,grip,knee:joint(hip,foot,.36,1),elbow:joint(neck,grip,.29,-1)};
}
function lcdRider(b,pose) {
  const ink='#192a1d',sky='#dce6b7',px=1/(scale*dpr);
  const rod=(w,...p)=>line(ctx,ink,Math.max(px,w),...p);
  const [rear,front]=b.wheels.map(Physics.wheelPoint);
  for(const w of b.wheels){
    ctx.save();ctx.translate(...Physics.wheelPoint(w));ctx.rotate(-w.spin);
    circle(ctx,0,0,.323,sky,ink,Math.max(.074,px*1.6));
    circle(ctx,0,0,.249,null,'#536942',.015);
    for(let i=0;i<5;i++){
      ctx.rotate(Math.PI/5);
      line(ctx,'#536942',Math.max(.012,px*.85),[-.255,0],[.255,0]);
    }
    circle(ctx,0,0,.066,ink);
    ctx.restore();
  }
  rod(.069,rear,[-.11,-.23],[.5,.18],front);
  rod(.044,[rear[0],rear[1]-.072],[-.11,-.29]);
  rod(.052,[-.44,.09],[.39,.09],[.14,-.24],[-.11,-.23],[-.44,.09],[-.98,.17]);
  rod(.058,[.64,.01],[.83,.078],[1.13,.05]);
  rod(.069,[.62,-.09],[.43,.41],[.31,.41]);
  rod(.085,[-.54,.12],[-.17,.094]);
  circle(ctx,.052,-.131,.134,ink);
  circle(ctx,.052,-.131,.055,sky);
  const {hip,knee,foot,neck,elbow,grip}=pose;
  rod(.21,hip,neck);
  line(ctx,'#839861',.063,hip,neck);
  rod(.111,hip,knee,foot,[0,-.25]);
  rod(.089,neck,elbow,grip);
}

function rider(b,shadow=false) {
  const {ink,light,green,steel}=colors(),rubber=lcd?'#252f1e':'#07090a';
  ctx.save();
  ctx.translate(b.x,b.y);ctx.rotate(b.angle);
  if(shadow)ctx.globalAlpha=.31;
  const lean=b.lean;
  const pose=posture(b);
  if(lcd)lcdRider(b,pose);
  else {
  const [rear,front]=b.wheels.map(Physics.wheelPoint);
  const rod=(color,w,...p)=>line(ctx,color,w,...p);
  const plate=(color,...p)=>poly(ctx,color,...p);
  const hub=(p,r,color)=>circle(ctx,...p,r,color,ink,.022);
  for(const w of b.wheels) {
    ctx.save();ctx.translate(...Physics.wheelPoint(w));ctx.rotate(-w.spin);
    circle(ctx,0,0,.313,null,rubber,.085);
    circle(ctx,0,0,.27,null,light,.016);
    for(let i=0;i<24;i++) {
      ctx.rotate(TAU/24);
      rod(rubber,.035,[0,.348],[.038,.348]);
      if(i%2===0)rod(steel,.012,[-.04,.04],[0,.26]);
    }
    circle(ctx,0,0,.115,null,steel,.025);
    ctx.restore();
  }
  // Маятник, цепь, пружина и телескопическая вилка.
  rod(ink,.104,rear,[-.11,-.23],[.5,.13],front);
  rod(steel,.054,rear,[-.11,-.23]);
  rod(ink,.031,[rear[0],rear[1]-.083],[-.12,-.32]);
  rod(steel,.05,[-.52,(rear[1]-.23)/2],[-.32,.19]);
  for(let i=0;i<6;i++) {
    const x=-.49+i*.027,y=(rear[1]-.23)/2+(.19-(rear[1]-.23)/2)*(i+1)/7;
    rod(green,.03,[x-.052,y+.024],[x+.053,y-.024]);
  }
  rod(light,.048,front,[.5,.33]);
  rod(steel,.086,front,[front[0]-.115,front[1]+.28]);
  rod(ink,.106,[.68,-.08],[.48,.35],[.36,.42]);
  rod(green,.055,[.68,-.08],[.48,.35]);
  rod(ink,.105,[-.62,.12],[.5,.12],[.22,-.27],[-.11,-.27],[-.5,.12]);
  rod(light,.044,[-.44,.05],[-.08,-.24],[.2,-.26],[.46,.13]);
  plate(ink,[-1.12,.17],[-.65,.16],[-.24,.076],[.47,.236],[.32,.01],[-.44,-.035]);
  plate(green,[-1.11,.2],[-.69,.13],[-.37,.085],[-.53,.03]);
  plate(green,[-.28,.04],[.22,.21],[.48,.195],[.31,.04],[.06,-.065]);
  plate(light,[.12,.115],[.41,.2],[.24,.07],[-.012,.03]);
  rod(steel,.07,[-.85,.04],[-.52,-.04]);
  rod(ink,.054,[-.96,.07],[-.77,.028]);
  rod(green,.052,[.6,.02],[.81,.056],[1.13,.026]);
  plate(light,[.5,.33],[.67,.31],[.73,.11],[.56,.092]);
  for(const p of [front,rear])hub(p,.06,steel);
  hub([.065,-.14],.151,steel);hub([.065,-.14],.086,ink);
  rod(steel,.044,[.21,-.19],[.32,-.13],[.3,-.03]);
  const {hip,knee,foot,neck,elbow,grip}=pose;
  rod(ink,.21,hip,knee,foot);
  rod(light,.137,hip,knee);
  rod(ink,.058,[hip[0]-.028,hip[1]+.014],[knee[0]-.06,knee[1]+.057]);
  rod(steel,.103,knee,foot);
  rod(ink,.108,foot,[-.005,-.246]);
  rod(green,.035,[-.163,-.28],[.006,-.28]);
  rod(ink,.303,hip,neck);
  rod(green,.24,[hip[0],hip[1]+.027],neck);
  rod(ink,.064,[hip[0]-.025,hip[1]+.045],[neck[0]-.069,neck[1]-.025]);
  rod(light,.039,[hip[0]-.048,hip[1]+.17],[hip[0]+.12,hip[1]+.139]);
  rod(ink,.14,neck,elbow,grip);
  rod(light,.088,neck,elbow);
  rod(green,.076,elbow,grip);
  hub([.43,.418],.072,ink);
  }
  const head=helmet(b);
  ctx.rotate(-b.angle);ctx.translate(head.x-b.x,head.y-b.y);ctx.rotate(b.angle+lean*-.27);
  // Логотип в координатах головы, его верх всегда направлен к макушке.
  ctx.scale(1,-1);
  ctx.imageSmoothingEnabled=false;
  if(lcd)ctx.filter='grayscale(1) sepia(.6) hue-rotate(29deg) brightness(.89) contrast(1.35)';
  if(face.naturalWidth)ctx.drawImage(face,-.32,-.337,.64,.64);
  ctx.restore();
}
function render() {
  if(!width||(!lcd&&!backdrop))return;
  if(lcd){
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(backdrop,0,0,width,height);
  }
  else {
  ctx.drawImage(backdrop,0,0,width,height);
  const offset=reduce?0:((camX*3.1%width)+width)%width;
  ctx.drawImage(forest,-offset,0,width,height);
  ctx.drawImage(forest,width-offset,0,width,height);
  }
  ctx.save();
  ctx.translate(width/2,height/2);ctx.scale(scale,-scale);ctx.translate(-camX,-camY);
  (lcd?lcdRoad:terrain)(camX-width/scale/2,camX+width/scale/2);
  if(showGhost&&ghost&&bike.ticks>1&&Math.abs(ghost.x-bike.x)>.04)rider(ghost,true);
  rider(bike);
  for(const p of particles) {
    ctx.globalAlpha=Math.max(0,p.life*1.6);
    circle(ctx,p.x,p.y,p.r,p.color);
  }
  ctx.restore();
  if (!lcd) {
    const shade=ctx.createLinearGradient(0,height*.72,0,height);
    shade.addColorStop(0,'#10131400');shade.addColorStop(1,'#0b0c0de8');
    ctx.fillStyle=shade;ctx.fillRect(0,height*.72,width,height*.28);
  }
}
function spray(pos,count,sparks=false) {
  if(reduce||lcd)return;
  for(let i=0;i<count;i++) {
    const dust=count>1;
    particles.push({x:pos.x,y:pos.y,vx:-Math.random()*(dust?4:1)-.5,vy:Math.random()*(dust?4:1),
      r:dust ? .018+Math.random()*.032:.065,color:lcd?'#39432b':sparks?'#ffcd68':dust?'#b4a077':'#a0aeac77',life:.28+Math.random()*.28,dust});
  }
}
function effects(dt,gas) {
  if(!reduce&&state==='running'&&(smoke-=dt)<=0) {
    smoke=gas ? .043:.16;
    spray(local(bike,-.95,.062),1);
    if(bike.slip) {
      const rear=axle(bike,bike.wheels[0]);
      spray({x:rear.x,y:rear.y-Physics.R},3);
    }
  }
  for(const p of particles) {
    p.x+=dt*p.vx;p.y+=dt*p.vy;p.life-=dt;
    if(p.dust)p.vy-=dt*10;
    else p.r+=dt*.18;
  }
  particles=particles.filter(p=>p.life>0);
}
const paths={
  restart:'M3 11a9 9 0 1 1 2 7M3 5v6h6',
  pause:'M8 5v14m8-14v14',play:'M6 4l13 8-13 8Z',
  history:'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l4 2',
  speaker:'M3 9h4l5-4v14l-5-4H3z',on:'M16 8q4 4 0 8m3-11q7 7 0 14',off:'M16 9l6 6m0-6-6 6',
  campaign:'M5 21V4m1 1q4-3 7 0t7 0v9q-4 3-7 0t-7 0',
  seed:'M3 6h3c6 0 6 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-3-3 3 3-3 3',
  daily:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-11 5 2 2 4-4',
  endless:'M12 12C3-2-2 23 8 16c3-2 5-7 8-8 9-5 8 17-4 4Z',
  arrow:'M4 12h16m-7-7 7 7-7 7',more:'M6 9l6 6 6-6',
  grid:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  clock:'M4 14a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 6V2M9 2h6m3 6 2-2m-8 8 3-4',
  speedometer:'M3 18a10 10 0 1 1 18 0H3zm9-4 5-6M6 13h1m4-6h1',
  personal:'M7 3h10v7a5 5 0 1 1-10 0zM7 5H3q0 7 5 7m9-7h4q0 7-5 7m-4 3v5m-4 1h8',
  medal:'M6 15a6 6 0 1 0 12 0 6 6 0 1 0-12 0M9 9 4 2h5l4 7m0-4 2-3h5l-5 8',
  ghost:'M5 21V10a7 7 0 1 1 14 0v11l-4-3-3 3-3-3-4 3M10 10v2m4-2v2',
  paste:'M8 5H5v16h14V5h-3M8 3h8v4H8zM9 12h6m-6 4h4',
  theme:'M11 3a9 9 0 1 0 2 18q3-1 1-4t3-3q7 0 3-7-3-4-9-4ZM7 11h.5m3-4h.5m4 1h.5'
};
const icon=(name,size=20)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(paths[name]||name)+'"/></svg>';
for(const id of ['clock','speedometer','personal','theme','campaign','seed','daily','endless','link','paste'])
  $(id).insertAdjacentHTML('afterbegin',icon(id==='link'?'M9 15l6-6m-4-2 2-2a4 4 0 1 1 6 6l-2 2m-4 4-2 2a4 4 0 1 1-6-6l2-2':id,18));
$('marker').innerHTML=icon('campaign');
$('restart').innerHTML=icon('restart')+'<span>Заново</span>';
$('history').innerHTML=icon('history');
$('pause').innerHTML=icon('pause')+'<span>Пауза</span>';
$('ghost').innerHTML=icon('ghost')+'Призрак';
$('palette').value=lcd?'lcd':'eblo';
function soundButton() {
  $('sound').innerHTML=icon(paths.speaker+(audio.enabled?paths.on:paths.off))+'<span>Звук</span>';
  $('sound').title=audio.enabled?'Выключить звук':'Включить звук';
  $('sound').setAttribute('aria-pressed',audio.enabled);
}
soundButton();
$('motor-volume').value=audio.volume;
$('motor-value').textContent=audio.volume+'%';
$('motor-volume').oninput=e=>{
  audio.setVolume(e.target.value);
  $('motor-value').textContent=audio.volume+'%';
};
$('motor-volume').onchange=e=>e.target.blur();
const pad=n=>String(n).padStart(2,'0');
function time(s) {
  const ticks=Math.round(s*100);
  return pad(Math.floor(ticks/6000))+':'+pad(Math.floor(ticks/100)%60)+'.'+pad(ticks%100);
}
const meters=n=>n.toFixed(1).replace(/\B(?=(\d{3})+\.)/g,' ')+' м';
const medals=['Золото','Серебро','Бронза'];
const classes=['gold','silver','bronze'];
const medalIcon=i=>'<span class="'+classes[i]+'" title="'+medals[i]+'">'+icon('medal',18)+'</span>';
const modes={campaign:'Кампания',daily:'Трасса дня',seed:'Случайная',endless:'Бесконечно'};
const fresh=()=>crypto.getRandomValues(new Uint32Array(1))[0];
let level=clamp(Number(storage.read('level',1))||1,1,100)|0;
let random={mode:'seed',seed:fresh(),diff:'easy',len:'medium'};
let mode='campaign';
let linkError=false;
function parseRace(text) {
  const query=new URLSearchParams(text.match(/\?[^\s#]+/)?.[0]);
  if(query.get('mode')!=='seed'||!/^\d{1,10}$/.test(query.get('seed')))throw Error('Проверь ссылку на трассу.');
  const s=Tracks.config({mode:'seed',seed:Number(query.get('seed')),diff:query.get('diff'),len:query.get('len')});
  return {mode:'seed',seed:s.seed,diff:s.diff,len:s.len};
}
if(new URLSearchParams(location.search).get('mode')==='seed') {
  try {
    random=parseRace(location.search);
    mode='seed';
  } catch { linkError=true; }
}
function link() {
  const base=location.protocol==='file:'?'https://eblo.id/games/gravity':location.origin+location.pathname;
  return base+'?'+new URLSearchParams(random);
}
function notice(text='') { $('notice').textContent=text; }
let hideToast;
function toast(text) {
  clearTimeout(hideToast);
  $('toast').textContent=text;
  $('toast').hidden=false;
  hideToast=setTimeout(()=>$('toast').hidden=true,2100);
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    notice('Скопировано!');
    if(!$('overlay').hidden) $('copy').textContent='Скопировано!';
  } catch { window.prompt('Выдели и скопируй текст',text); }
}
function title() {
  return mode==='campaign'?'Уровень '+level:
    mode==='seed'?'Случайная · '+document.querySelector('[data-diff="'+random.diff+'"]').textContent:modes[mode];
}
function countdown() {
  if(mode!=='daily'||state==='gate')return;
  const now=Date.now();
  if(settings.date!==Tracks.day(now)) {
    if(state==='ready'||(state==='paused'&&!session)) select('daily');
    else $('info').textContent='Новая трасса уже доступна';
    return;
  }
  const s=Math.ceil((Tracks.nextDay(now)-now)/1000);
  $('info').textContent=[Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(pad).join(':')+' до смены';
}
setInterval(countdown,1000);
function select(next) {
  mode=next;
  settings=Tracks.config(mode==='seed'?random:{mode,level});
  track=Tracks.create(settings);
  const url=new URL(location.href);
  for(const [key,val] of Object.entries(random)) {
    if(mode==='seed')url.searchParams.set(key,val);
    else url.searchParams.delete(key);
  }
  try { history.replaceState(null,'',url); } catch {}
  for(const id of Object.keys(modes))$(id).setAttribute('aria-pressed',mode===id);
  $('caption').textContent=mode==='campaign'?Tracks.leagues[settings.league]+' · Уровень '+level:title();
  $('random').hidden=mode!=='seed';
  $('choose').hidden=['daily','endless'].includes(mode);
  $('info').hidden=!$('choose').hidden;
  $('track-title').textContent={campaign:'Каталог трасс',seed:'Каждый раз новая',daily:'Полночь по МСК',endless:'Правила'}[mode];
  $('choose').innerHTML=mode==='seed'?icon('seed')+'Новая трасса':icon('grid')+pad(level)+profile(level).graphic+icon('more');
  for(const key of ['len','diff'])for(const btn of document.querySelectorAll('[data-'+key+']'))
    btn.setAttribute('aria-pressed',btn.dataset[key]===random[key]);
  $('info').textContent='Одна жизнь на рекорд';
  $('ghost').hidden=mode==='endless';
  $('medals').innerHTML=mode==='endless'?'Сложнее каждые 200 м':track.medals.map((v,i)=>'<span>'+medalIcon(i)+time(v)+'</span>').join('');
  restart();
}
function readBest(key) {
  const best=storage.read('best.'+key,null);
  return Number.isFinite(best?.seconds)&&best.seconds>0&&Number.isFinite(best.distance)&&best.distance>=0?best:null;
}
function validReplay(best) {
  const log=best?.inputs;
  return !!best?.refined===track.refined&&Array.isArray(log)&&log.length>0&&log.every((row,i)=>
    Array.isArray(row)&&row.length===2&&Number.isSafeInteger(row[0])&&row[0]>=0&&
    row[0]<Math.round(best.seconds/FIXED_DT)&&(!i||row[0]>log[i-1][0])&&
    Number.isInteger(row[1])&&row[1]>=0&&row[1]<=15);
}
function restart() {
  if(state==='gate')return;
  if(mode==='daily'&&Tracks.day()!==settings.date)return select('daily');
  if(mode==='endless')track=Tracks.create(settings);
  audio.engine(null);
  bike=Physics.reset();
  oldBest=readBest(settings.key);
  ghost=mode!=='endless'&&validReplay(oldBest)?Physics.reset():null;
  ghostIndex=0;
  inputs=[];session=null;
  nextFlag=100;accumulator=deadTime=smoke=0;lastTime=performance.now();
  particles=[];share='';
  $('best').textContent=oldBest?(mode==='endless'?meters(oldBest.distance):time(oldBest.seconds)):'—';
  $('ghost').setAttribute('aria-pressed',showGhost);
  $('toast').hidden=true;
  notice();
  changeState('ready');
  countdown();
  if(width) { camera(1,true);render(); }
  updateHud();
  if(bits()&1)launch();
}
function changeState(next) {
  state=next;
  const paused=state==='paused',running=state==='running';
  const over=state==='finished'||state==='crashed';
  const advance=state==='finished'&&mode==='campaign'&&level<100;
  const name=running?'Пауза':paused?'Продолжить':advance?'Дальше':over?'Ещё раз':'Начать заезд';
  $('play').innerHTML=name+icon(running?'pause':'arrow');
  $('pause').innerHTML=icon(paused?'play':'pause')+'<span>'+(paused?'Продолжить':'Пауза')+'</span>';
  $('pause').disabled=over;
  $('screen-pause').innerHTML=icon(paused?'play':'pause');
  $('screen-pause').hidden=over;
  $('screen-pause').title=paused?'Продолжить (P)':'Пауза (P)';
  $('screen-pause').setAttribute('aria-label',paused?'Продолжить':'Пауза');
  $('pause').title=paused?'Продолжить (P)':'Пауза (P)';
  $('pause').setAttribute('aria-label',paused?'Продолжить':'Пауза');
  $('overlay').hidden=!paused&&!over;
  $('copy').hidden=!share;
  $('copy').textContent='Скопировать результат';
  $('advance').textContent=name;
  if(paused) {
    $('headline').textContent='Пауза';
    $('message').textContent=title();
  }
  if(!running)audio.engine(null);
}
function launch() {
  if(!session&&mode==='daily'&&settings.date!==Tracks.day()){
    select('daily');
    if(state==='running')return;
  }
  if(!session) {
    const start=Promise.resolve(api.startGame(settings));
    session=start;
    start.catch(e=>{ if(session===start){clearKeys();restart();notice(e.message);} });
  }
  changeState('running');
  lastTime=performance.now();
  if(game.getBoundingClientRect().top<105)window.scrollTo(0,0);
}
function proceed() {
  if(state==='running')pause();
  else if(state==='finished'&&mode==='campaign'&&level<100) {
    storage.write('level',++level);select('campaign');
  } else if(state==='ready'||state==='paused')launch();
  else if(state!=='gate')restart();
}
function pause() {
  if(state==='running'||state==='ready')changeState('paused');
  else if(state==='paused')launch();
}
function updateHud() {
  const endless=mode==='endless',distance=endless?bike.furthest:clamp(bike.x,0,track.finish);
  $('time').textContent=time(bike.ticks*FIXED_DT);
  $('speed').textContent=Math.round(Math.abs(bike.vx)*3.6);
  $('meters').textContent=endless?meters(distance):Math.round(distance)+' / '+Math.round(track.finish)+' м';
  $('progress').style.width=100*(endless?distance%100/100:distance/track.finish)+'%';
}
function finish() {
  const endless=mode==='endless',seconds=bike.ticks*FIXED_DT;
  const distance=Math.floor(bike.furthest*10)/10;
  const medal=medals[track.medals.findIndex(t=>seconds<=t)];
  // Пока шёл заезд, в соседней вкладке могли улучшить рекорд.
  const saved=readBest(settings.key);
  const record=endless?distance>(saved?.distance||0):!bike.crash&&seconds<(saved?.seconds??Infinity);
  const score=endless?meters(distance):time(seconds)+(medal?' · '+medal:'');
  if(record) {
    const best={seconds,distance,medal,inputs:endless?null:inputs,refined:track.refined};
    storage.write('best.'+settings.key,best);
    $('best').textContent=endless?meters(distance):time(seconds);
  } else if(saved) $('best').textContent=endless?meters(saved.distance):time(saved.seconds);
  if(endless||!bike.crash) {
    const label=endless?'Бесконечный':title();
    share='eblo.id/games/gravity · '+label+' · '+score+(mode==='seed'?'\n'+link():'');
    const result={key:settings.key,score,title:label,date:settings.date||Tracks.day()};
    const ticks=bike.ticks,log=inputs;
    if(record||!USE_MOCK_AUTH)session.then(({id})=>api.finishGame({id,ticks,inputs:log,result})).catch(e=>notice(e.message));
  }
  $('toast').hidden=true;
  let phrase;
  if(bike.crash) {
    const pit=track.chunks.some(k=>k.type==='pit'&&bike.x>k.x+4&&bike.x<k.end-6);
    phrase=reaction(pit?'pit':bike.crash);
    spray(bike.crash==='head'?helmet(bike):bike,22,true);
    audio.hit(true);
  } else {
    phrase=reaction(medal||'finish');
    [523,659,784,1046].forEach((hz,i)=>audio.tone(hz,i*.095,.32));
  }
  $('headline').textContent=bike.crash?(endless?score:'Падение'):score;
  $('message').textContent=phrase+(record?' '+reaction('record'):'');
  changeState(bike.crash?'crashed':'finished');
}
const keyboard={KeyW:1,ArrowUp:1,KeyS:2,ArrowDown:2,KeyA:4,ArrowLeft:4,KeyD:8,ArrowRight:8};
// Физически зажатые кнопки переживают финиш, падение и сброс байка.
// Отпускание, отмена касания или потеря фокуса снимают нажатие.
const pointers=new Map(),buttons=document.querySelectorAll('[data-bit]');
function bits() {
  let mask=0;
  for(const bit of pointers.values())mask|=bit;
  return mask;
}
function highlight() {
  const mask=bits();
  buttons.forEach(btn=>btn.classList.toggle('down',!!(mask&btn.dataset.bit)));
}
function clearKeys() {pointers.clear();highlight();}
function press(id,bit) {
  pointers.set(id,bit);
  highlight();
  if(state==='ready')launch();
}
function release(id) {if(pointers.delete(id))highlight();}
for(const btn of buttons) {
  btn.onpointerdown=e=>{
    e.preventDefault();
    btn.setPointerCapture(e.pointerId);
    press(e.pointerId,Number(btn.dataset.bit));
  };
  btn.onlostpointercapture=btn.onpointerup=btn.onpointercancel=e=>release(e.pointerId);
  btn.oncontextmenu=e=>e.preventDefault();
}
function newTrack() {
  let seed;
  do {seed=fresh();} while(seed===random.seed);
  random.seed=seed;
  select('seed');
}
// F11 разворачивает окно браузера, кнопка игры — только игровую область.
// Оба пути используют ту же разметку и не пересоздают текущий заезд.
const displayMode=matchMedia('(display-mode: fullscreen)');
let inPage=false,immersive=false,hideTools,scrollBefore=0;
$('fullscreen').innerHTML=icon('M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6');
$('screen-exit').innerHTML=icon('M10 4v6H4m16 0h-6V4m0 16v-6h6M4 14h6v6');
$('screen-restart').innerHTML=icon('restart');
$('screen-restart').onclick=restart;
$('screen-pause').onclick=pause;

function revealTools(){
  if(!immersive)return;
  clearTimeout(hideTools);
  game.classList.add('show-tools');
  hideTools=setTimeout(()=>game.classList.remove('show-tools'),1800);
}
function syncScreen(){
  const on=!game.hidden && (inPage||!!document.fullscreenElement||displayMode.matches);
  if(on===immersive)return;
  if(on)scrollBefore=scrollY;
  immersive=on;
  document.body.classList.toggle('immersive',on);
  if(on){
    document.activeElement?.blur();
    revealTools();
  } else {
    clearTimeout(hideTools);
    game.classList.remove('show-tools');
    window.scrollTo(0,scrollBefore);
  }
  // ResizeObserver обновит проекцию, физика и состояние клавиш сохраняются.
}
async function toggleScreen(){
  if(document.fullscreenElement){
    try {await document.exitFullscreen();} catch {syncScreen();}
  } else if(inPage){
    inPage=false;
  } else if(displayMode.matches){
    toast('Чтобы свернуть окно браузера, нажми F11');
  } else {
    try {await game.requestFullscreen({navigationUI:'hide'});}
    catch {inPage=true;}
  }
  syncScreen();
}
$('fullscreen').onclick=$('screen-exit').onclick=toggleScreen;
document.addEventListener('fullscreenchange',syncScreen);
displayMode.addEventListener('change',syncScreen);
game.addEventListener('pointermove',e=>{if(e.pointerType==='mouse')revealTools();});
ctx.canvas.addEventListener('pointerdown',revealTools);

let keyboardNavigation=false;
document.addEventListener('pointerdown',()=>keyboardNavigation=false,true);
document.addEventListener('keydown',e=>{
  if(e.code==='Tab')keyboardNavigation=true;
  if(state==='gate'||document.querySelector('dialog[open]')||e.ctrlKey||e.altKey||e.metaKey||e.target.matches('input,select'))return;
  if((e.code==='Enter'||e.code==='Space')&&e.target.matches('button:focus-visible,a:focus-visible')&&keyboardNavigation)return;
  if(e.code==='Escape'&&immersive){
    if(inPage)toggleScreen();
    return;
  }
  if(e.code==='KeyF'){
    e.preventDefault();
    if(!e.repeat)toggleScreen();
    return;
  }
  const bit=keyboard[e.code];
  if(!bit&&!['Enter','Space','KeyR','KeyN','KeyP','Escape'].includes(e.code))return;
  e.preventDefault();
  if(e.repeat)return;
  audio.unlock();
  if(bit)press(e.code,bit);
  else if(e.code==='KeyR')restart();
  else if(e.code==='KeyN')newTrack();
  else if(e.code==='KeyP'||e.code==='Escape')pause();
  else if(state!=='running')proceed();
});
document.addEventListener('keyup',e=>release(e.code));
function inactive() {
  clearKeys();
  if(state==='running')pause();
}
window.addEventListener('blur',inactive);
document.addEventListener('visibilitychange',()=>{ if(document.hidden)inactive();else countdown(); });
document.addEventListener('pointerdown',audio.unlock,true);
document.addEventListener('click',e=>{
  if(e.target.closest('button')){audio.unlock();audio.tone(620,0,.065);}
},true);
$('sound').onclick=()=>{audio.toggle();soundButton();};
$('play').onclick=$('advance').onclick=proceed;
$('pause').onclick=pause;
$('restart').onclick=restart;
$('copy').onclick=()=>copy(share);
$('link').onclick=()=>copy(link());
$('paste').hidden=location.protocol!=='file:';
$('paste').onclick=()=>{
  const text=window.prompt('Вставь ссылку или результат друга');
  if(!text)return;
  try {
    random=parseRace(text.trim());
    select('seed');
  } catch(e) {notice(e.message);}
};
$('palette').onchange=()=>{
  lcd=$('palette').value==='lcd';
  storage.write('lcd',lcd);
  $('palette').blur();
  applyPalette();
};
function applyPalette() {
  document.querySelector('.viewport').classList.toggle('lcd',lcd);
  document.body.classList.toggle('classic',lcd);
  resize();
}
$('ghost').onclick=()=>{
  showGhost=!showGhost;
  storage.write('ghost',showGhost);
  $('ghost').setAttribute('aria-pressed',showGhost);
  if(showGhost&&!ghost)toast(oldBest?'Повтор недоступен. Побей рекорд, чтобы записать новый.':'Финишируй, чтобы сохранить призрака.');
  render();
};
for(const id of Object.keys(modes))$(id).onclick=()=>id==='seed'?newTrack():select(id);
for(const key of ['len','diff'])for(const btn of document.querySelectorAll('[data-'+key+']'))
  btn.onclick=()=>{random[key]=btn.dataset[key];select('seed');};
const previews=new Map();
function profile(i) {
  if(previews.has(i))return previews.get(i);
  const t=Tracks.create(Tracks.config({level:i}));
  const y=Array.from({length:181},(_,j)=>t.height(t.finish*j/180));
  // Миниатюра прорежена, но перепад учитывает даже узкие вершины.
  let min=0,max=0;
  for(const p of t.points) {
    min=Math.min(min,p.y);
    max=Math.max(max,p.y);
  }
  const rise=max-min;
  const pts=y.map((v,x)=>x+','+(42-(v-min)*35/Math.max(6,rise)).toFixed(1)).join(' ');
  const info={
    graphic:'<svg class="profile" viewBox="0 0 180 49" preserveAspectRatio="none" aria-hidden="true">'+
      '<polygon points="0,49 '+pts+' 180,49" fill="currentColor" opacity=".14"/>'+
      '<polyline points="'+pts+'" fill="none" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>',
    label:Math.round(t.finish)+' м · перепад '+Math.round(rise)+' м',
    key:t.settings.key
  };
  previews.set(i,info);
  return info;
}
function listRoutes(n) {
  const grid=$('numbers'),term=$('find-track').value.trim();
  const results=Tracks.routes.filter(r=>term?
    /^\d{1,3}$/.test(term)&&Number(term)===r.level:
    Math.floor((r.level-1)/25)===n);
  grid.replaceChildren();
  let cleared=0;
  for(const {level:i} of results) {
    const btn=document.createElement('button'),preview=profile(i),best=readBest(preview.key);
    const previous=!best&&i>=51&&(readBest('v4-level-'+i)||readBest('v3-level-'+i));
    const medal=medals.indexOf(best?.medal);
    if(best||previous)cleared++;
    if(previous)btn.title='Пройдена прежняя версия трассы';
    btn.innerHTML='<span class="route-name"><em>'+pad(i)+'</em>'+(best?time(best.seconds):'')+
      (medal>=0?medalIcon(medal):best||previous?' ✓':'')+'</span>'+preview.graphic+
      '<small>'+preview.label+'</small>';
    btn.setAttribute('aria-current',level===i);
    btn.onclick=()=>{
      level=i;storage.write('level',i);
      $('levels').close();
      select('campaign');
    };
    grid.append(btn);
  }
  $('completed').textContent=!results.length?'Введи номер трассы от 1 до 100.':term?'Найдено трасс · '+results.length+' из 100':
    'Лига '+(n+1)+' из 4  ·  '+['Лёгкая','Средняя','Сложная','Экстремальная'][n]+'  ·  Пройдено '+cleared+' из 25';
  grid.scrollTop=0;
  if(!term)grid.querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'});
}
function league(n) {
  const tabs=$('leagues'),search=$('find-track');
  tabs.replaceChildren();search.value='';
  Tracks.leagues.forEach((name,i)=>{
    const btn=document.createElement('button');
    btn.textContent=name;btn.setAttribute('aria-pressed',i===n);
    btn.onclick=()=>league(i);
    tabs.append(btn);
  });
  search.oninput=()=>{
    Array.from(tabs.children).forEach((el,i)=>el.setAttribute('aria-pressed',i===n&&!search.value.trim()));
    listRoutes(n);
  };
  listRoutes(n);
}
$('choose').onclick=()=>{
  if(mode==='seed')return newTrack();
  inactive();
  $('levels').showModal();
  league(settings.league);
};
for(const btn of document.querySelectorAll('.close'))btn.onclick=()=>btn.closest('dialog').close();
$('history').onclick=async()=>{
  inactive();
  try {
    const rows=await api.getLeaderboard();
    $('records').replaceChildren();
    for(const row of rows) {
      const div=document.createElement('div'),b=document.createElement('b');
      div.className='row record';
      b.textContent=row.score;
      const previous=/^v[34]-level-(?:5[1-9]|[6-9]\d|100)$|^[34]-seed-\d+-(?:hard|extreme)-/.test(row.key);
      div.append(row.title+(previous?' · прежняя трасса':'')+' · '+row.date,b);
      $('records').append(div);
    }
    if(!rows.length)$('records').innerHTML='<p>Твои рекорды появятся здесь после первого заезда.</p>';
    $('results').showModal();
  } catch(e){notice(e.message);}
};
function tick(mask) {
  if((mode!=='endless'||!USE_MOCK_AUTH)&&mask!==(inputs.at(-1)?.[1]??0))inputs.push([bike.ticks,mask]);
  if(ghost&&ghost.x<track.finish) {
    const log=oldBest.inputs;
    while(ghostIndex<log.length && log[ghostIndex][0]<=ghost.ticks)ghostIndex++;
    Physics.step(ghost,track,log[ghostIndex-1]?.[1]||0);
  }
  const lastFlips=bike.flips;
  Physics.step(bike,track,mask);
  if(mode==='endless') {
    if(bike.furthest>=nextFlag) {
      audio.tone(880);
      if(nextFlag%500===0)toast(reaction('far'));
      nextFlag+=100;
    }
  }
  if(bike.crash||bike.x>=track.finish)finish();
  else if(bike.flips>lastFlips)toast(reaction('flip'));
  else if(bike.impact>4.5) {
    audio.hit();
    const hit=axle(bike,bike.wheels[0].impact>bike.wheels[1].impact?bike.wheels[0]:bike.wheels[1]);
    spray({x:hit.x,y:hit.y-Physics.R},6);
  }
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt=clamp((now-lastTime)/1000,0,.1);
  lastTime=now;
  if(state==='running') {
    const mask=bits();
    accumulator=Physics.advance(accumulator,dt,()=>{
      tick(mask);
      return state==='running';
    });
    if(state==='running')audio.engine(bike,mask&1);
    effects(dt,mask&1);
    camera(dt);updateHud();render();
  } else if(state==='crashed'&&deadTime<.68) {
    deadTime+=dt;
    accumulator=Physics.advance(accumulator,dt,()=>Physics.bounce(bike,track,FIXED_DT));
    effects(dt,false);render();
  }
}
async function auth() {
  try {
    const user=await api.getCurrentUser();
    $('user').hidden=game.hidden=$('actions').hidden=!user;
    $('logout').hidden=!user||!USE_MOCK_AUTH;
    $('gate').hidden=!!user;
    if(!user) {
      state='gate';audio.engine(null);clearKeys();
      document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
      inPage=false;
      if(document.fullscreenElement===game)await document.exitFullscreen();
      syncScreen();
      $('caption').textContent='';
      return;
    }
    $('name').textContent=user.displayName;
    $('avatar').title=user.login;
    $('avatar').textContent=user.displayName.slice(0,1);
    if(user.avatarUrl) {
      const img=new Image();
      img.src=user.avatarUrl;img.alt=user.displayName;
      $('avatar').replaceChildren(img);
    }
    state='ready';
    select(mode);applyPalette();syncScreen();
    if(linkError) {
      notice('Ссылка не подходит. Открыта кампания.');
      linkError=false;
    }
  } catch(e){notice(e.message);}
}
$('logout').onclick=()=>{storage.write('logout',true);auth();};
$('login').onclick=()=>{
  if(!USE_MOCK_AUTH)return location.assign('/login/twitch?next='+encodeURIComponent(location.pathname+location.search));
  storage.write('logout',false);auth();
};
window.addEventListener('storage',e=>{ if(USE_MOCK_AUTH&&e.key==='gravity.logout')auth(); });
new ResizeObserver(()=>{ if(state!=='gate') resize(); }).observe(ctx.canvas);
document.fonts.ready.then(()=>{if(state!=='gate')render();});
auth();
requestAnimationFrame(frame);
