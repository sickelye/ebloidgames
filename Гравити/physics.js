'use strict';
const Physics = (() => {
  // Метр, секунда, радиан. Масса системы байк + пилот принята за единицу.
  const FIXED_DT=1/120, R=.36, HALF=.86, REST=.54, TRAVEL=.31;
  const gravity=16, inertia=.86, sag=.085, spring=gravity/(2*sag);
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  function reset() {
    return {x:0,y:R+REST-sag,vx:0,vy:0,angle:0,omega:0,lean:0,leanSpeed:0,crouch:0,
      wheels:[-HALF,HALF].map(offset=>({offset,rimMass:offset<0 ? .069:.052,invStrokeMass:offset<0?14:16,compression:sag,strokeSpeed:0,
        spin:0,rpm:0,ground:true,load:gravity/2,impact:0})),
      ticks:0,air:0,takeoff:0,flips:0,impact:0,slip:false,crash:null,furthest:0};
  }
  function local(b,x,y) {
    const c=Math.cos(b.angle),s=Math.sin(b.angle);
    return {x:b.x+c*x-s*y,y:b.y+s*x+c*y};
  }
  // Передняя ось скользит вдоль вилки. Задняя описывает дугу вокруг шарнира.
  const pivotX=-.11,pivotY=-.23;
  const armSquared=(HALF+pivotX)**2+(REST+pivotY-sag)**2;
  function wheelX(w) {
    if(w.offset>0)return HALF-.43*(w.compression-sag);
    return pivotX-Math.sqrt(armSquared-(w.compression-REST-pivotY)**2);
  }
  const wheelPoint=w=>[wheelX(w),w.compression-REST];
  const axle=(b,w)=>local(b,wheelX(w),w.compression-REST);
  const helmet=b=>local(b,.13+.52*b.lean,1.04-.18*b.lean*b.lean-.16*b.crouch);
  // Проекция на каждый близкий отрезок, включая концы на выпуклых стыках.
  function contact(track,x,y,r) {
    const p=track.points;
    let best=r*r,hit=null;
    for (let i=track.segment(x-r);i<p.length-1 && p[i].x<=x+r;i++) {
      const a=p[i],dx=p[i+1].x-a.x,dy=p[i+1].y-a.y;
      const t=clamp(((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy),0,1);
      const u=x-a.x-t*dx,v=y-a.y-t*dy,dist=u*u+v*v;
      if (dist>=best) continue;
      best=dist;
      const len=Math.sqrt(dist);
      if (len<1e-8||v*dx<u*dy) {
        const l=Math.hypot(dx,dy);
        hit={nx:-dy/l,ny:dx/l,depth:r+len};
      } else hit={nx:u/len,ny:v/len,depth:r-len};
    }
    return hit;
  }
  function crash(b,reason) {
    b.crash=reason;
    b.vx*=.34;
    b.vy=Math.abs(b.vy)*.24+1.6;
    b.omega=-b.omega*.33;
  }
  function bounce(b,track,dt) {
    b.vy-=gravity*dt;
    b.x+=b.vx*dt;
    b.y+=b.vy*dt;
    b.angle+=b.omega*dt;
    const floor=track.height(b.x)+.62;
    if (b.y<floor) {
      b.y=floor;
      b.vy=Math.abs(b.vy)*.22;
      b.vx*=.77;
      b.omega*=.65;
    }
  }
  // Усилие мотора меняет скорость обода. Шина передаёт тягу на грунт
  // только через трение, а рама получает обратный момент даже в полёте.
  function wheelForces(b,w,gas,brake,dt) {
    const rear=w.offset<0, speed=w.rpm*R;
    let force=-.026*speed;
    if(brake) {
      if(b.vx>.1||speed>.1)force-=clamp(speed*w.rimMass/dt,0,rear?8:11);
      else if(rear)force-=clamp((3.7+speed)*1.6,-6,4.6);
    } else if(rear&&gas)force+=clamp((16.6-speed)*2.6,0,12.4);
    else if(!gas)force-=clamp(speed*.95,-.83,.83);
    w.rpm+=force*dt/(R*w.rimMass);
    b.omega+=R*force*dt/inertia;
    // Независимый ход, прогрессивный отбойник в конце хода и более
    // медленное распрямление. Пружина продолжает работать без земли.
    const q=w.compression;
    const stop=Math.max(0,q-.205);
    const damping=w.strokeSpeed>0?(rear?5.4:5.1):(rear?7.2:6.7);
    w.strokeSpeed-=dt*w.invStrokeMass*(spring*q+1350*stop*stop+damping*w.strokeSpeed);
  }
  // Контактное ограничение на скорость оси. Учитываем движение рамы,
  // ход конкретной подвески и вращение колеса в касательном направлении.
  function prepare(b,w,track,c,s,dt) {
    const x=wheelX(w),y=w.compression-REST;
    const rx=c*x-s*y,ry=s*x+c*y;
    const hit=contact(track,b.x+rx,b.y+ry,R+.18);
    w.ground=false;w.load=0;
    if(!hit)return null;
    const {nx,ny}=hit;
    const slope=w.offset>0?-.43:(y-pivotY)/(pivotX-x);
    const sx=c*slope-s,sy=s*slope+c;
    const normal=rx*ny-ry*nx,tangent=-rx*nx-ry*ny;
    const sn=nx*sx+ny*sy,st=ny*sx-nx*sy;
    const gap=.18-hit.depth;
    const speed=b.vx*nx+b.vy*ny+normal*b.omega+sn*w.strokeSpeed;
    if(gap+speed*dt>.004)return null;
    return {w,nx,ny,normal,tangent,sn,st,target:-gap/dt,jn:0,jt:0,
      impact:Math.max(0,-(b.vx*nx+b.vy*ny+normal*b.omega))};
  }
  function solve(b,p,dt) {
    const {w,nx,ny,normal,tangent,sn,st}=p;
    const lo=-w.compression/dt,hi=(TRAVEL-w.compression)/dt;
    const vn=b.vx*nx+b.vy*ny+normal*b.omega+sn*w.strokeSpeed;
    const base=1+normal*normal/inertia;
    let j=(p.target-vn)/(base+sn*sn*w.invStrokeMass);
    // При полном сжатии остаток удара принимает рама.
    const stroke=w.strokeSpeed+sn*j*w.invStrokeMass;
    if(stroke>hi||stroke<lo)j=(p.target-vn-sn*(clamp(stroke,lo,hi)-w.strokeSpeed))/base;
    j=Math.max(j,-p.jn);
    p.jn+=j;
    b.vx+=nx*j;
    b.vy+=ny*j;
    b.omega+=normal*j/inertia;
    w.strokeSpeed=clamp(w.strokeSpeed+sn*j*w.invStrokeMass,lo,hi);

    const slip=w.rpm*R-(b.vx*ny-b.vy*nx+tangent*b.omega+st*w.strokeSpeed);
    const grip=2.18*p.jn;
    const jt=clamp(p.jt+slip/(1+tangent*tangent/inertia+st*st*w.invStrokeMass+1/w.rimMass),-grip,grip);
    const change=jt-p.jt;
    p.jt=jt;
    b.vx+=ny*change;
    b.vy-=nx*change;
    b.omega+=tangent*change/inertia;
    w.strokeSpeed=clamp(w.strokeSpeed+st*change*w.invStrokeMass,lo,hi);
    w.rpm-=change/(R*w.rimMass);
  }
  function integrate(b,track,gas,brake,tilt,dt) {
    const c=Math.cos(b.angle),s=Math.sin(b.angle);
    // Пилот быстро переносит вес, плавно возвращается в центр.
    const frequency=tilt?27:19;
    b.leanSpeed+=dt*(frequency*frequency*(tilt-b.lean)-2*frequency*b.leanSpeed);
    b.lean=clamp(b.lean+b.leanSpeed*dt,-1,1);
    const grounded=b.wheels.some(w=>w.ground);
    const effort=grounded?(gas&&b.lean>0?8.3:11.2):15;
    // Короткое нажатие даёт импульс, удержание продолжает вращение.
    // После отпускания в полёте байк сохраняет угловой момент.
    const push=tilt*b.leanSpeed>0 ? .51*b.leanSpeed:0;
    const drag=grounded?3.8:.89+.012*b.omega*b.omega;
    b.omega-=dt*((b.lean*effort+push)/inertia+drag*b.omega);
    b.vy-=dt*gravity;
    b.vx-=dt*.026*b.vx;
    for(const w of b.wheels)wheelForces(b,w,gas,brake,dt);
    const rear=prepare(b,b.wheels[0],track,c,s,dt);
    const front=prepare(b,b.wheels[1],track,c,s,dt);
    // Несколько общих итераций: приземление на оба колеса не должно
    // искусственно крутить раму из-за порядка обхода осей.
    for(let i=0;i<5;i++){
      if(rear)solve(b,rear,dt);
      if(front)solve(b,front,dt);
    }
    for(const p of [rear,front]) {
      if(!p||p.jn<1e-7)continue;
      const w=p.w;
      w.ground=true;
      w.load=p.jn/dt;
      w.impact=Math.max(w.impact,p.impact);
      b.impact=Math.max(b.impact,p.impact);
      // Перенос центра масс меняет плечо именно при наличии опоры.
      b.omega-=.255*b.lean*((p.ny*c-p.nx*s)*p.jn-(p.nx*c+p.ny*s)*p.jt)/inertia;
      if(gas&&w.offset<0&&w.rpm*R-b.vx*p.ny+b.vy*p.nx>2)b.slip=true;
    }
    let groundedNow=false;
    for(const w of b.wheels){
      groundedNow ||= w.ground;
      w.compression=clamp(w.compression+dt*w.strokeSpeed,0,TRAVEL);
      if(w.compression===0||w.compression===TRAVEL)w.strokeSpeed=0;
      w.spin+=dt*w.rpm;
    }
    if(groundedNow) {
      if(b.air>.2)b.flips+=Math.floor(Math.abs(b.angle-b.takeoff)/(Math.PI*2)+.16);
      b.air=0;
      b.takeoff=b.angle;
    } else b.air+=dt;
    const load=(b.wheels[0].compression+b.wheels[1].compression)/2;
    const crouch=clamp((load-sag)*5,-.35,1);
    b.crouch+=(crouch-b.crouch)*dt*(crouch>b.crouch?26:10);
    b.omega=clamp(b.omega,-9,9);
    b.vx=clamp(b.vx,-9,30);
    b.vy=clamp(b.vy,-32,26);
    b.x+=b.vx*dt;
    b.y+=b.vy*dt;
    b.angle+=b.omega*dt;
    if (b.x<Math.max(-8,b.furthest-30)) {
      b.x=Math.max(-8,b.furthest-30);
      b.vx=Math.max(0,b.vx);
    }
    b.furthest=Math.max(b.x,b.furthest);
    const head=helmet(b);
    const touches=(p,r)=>p.y<=track.height(p.x)||contact(track,p.x,p.y,r);
    if (b.air>4 || b.y<track.height(b.x)-1) crash(b,'pit');
    else if (touches(head,.225)) crash(b,'head');
    else if (touches(local(b,.52,.31),.16)||touches(local(b,-.60,.19),.16)||touches(b,.22)) crash(b,'frame');
  }
  // Маска 1/2/4/8: газ, тормоз, назад, вперёд. Та же маска у призрака.
  function step(b,track,keys=0) {
    if(b.crash)return;
    b.ticks++;
    b.impact=0;
    b.slip=false;
    for(const w of b.wheels)w.impact=0;
    const tilt=Number(!!(keys&8))-Number(!!(keys&4));
    const n=Math.max(2,Math.ceil((Math.hypot(b.vx,b.vy)+Math.abs(b.omega)*1.6)*FIXED_DT/.105));
    for(let i=0;i<n&&!b.crash;i++)integrate(b,track,!!(keys&1),!!(keys&2),tilt,FIXED_DT/n);
  }
  // Оставляем долю шага следующему кадру, не догоняем время скрытой вкладки.
  function advance(remainder,dt,stepOnce) {
    remainder+=clamp(dt,0,.1);
    while(remainder+1e-10>=FIXED_DT) {
      remainder-=FIXED_DT;
      if(stepOnce()===false)return 0;
    }
    return Math.max(0,remainder);
  }
  return {advance,FIXED_DT,R,REST,TRAVEL,wheelPoint,axle,helmet,local,reset,step,bounce,contact};
})();
if (typeof module!=='undefined') module.exports=Physics;
