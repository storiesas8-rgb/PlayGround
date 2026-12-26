(() => {
  'use strict';
  const canvas = document.getElementById('game'), ctx = canvas.getContext('2d');
  const mini = document.getElementById('minimap'), mctx = mini.getContext('2d');
  const bigmap = document.getElementById('bigmap'), bctx = bigmap.getContext('2d');
  const W = 4800, CELL = 520, ROAD = 104, BLOCK = CELL - ROAD, TAU = Math.PI * 2;
  const colors = ['#d97655','#58a6a0','#d3ac69','#627ca2','#ba6c77','#a2a568','#d8d1b6','#8468a5','#43a1bd'];
  let vw = 0, vh = 0, dpr = 1, started = false, paused = false, mapOpen = false, last = 0, elapsed = 0;
  let cam = {x: 0, y: 0}, keys = {}, heat = 0, wanted = 0, player, cars = [], peds = [], cops = [], buildings = [], parks = [], lights = [], cash = 1250, health = 100, deliveries = 0;
  let toastTimer = 0, clockMinutes = 23 * 60 + 48;
  const rand = (a,b) => a + Math.random() * (b-a);
  const clamp = (v,a,b) => Math.max(a, Math.min(b,v));
  const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const hash = (x,y) => { let n = (x*374761393 + y*668265263) | 0; n = Math.imul(n ^ n>>>13, 1274126177); return ((n ^ n>>>16)>>>0)/4294967295; };
  function resize(){
    const r = canvas.getBoundingClientRect(); vw = r.width; vh = r.height; dpr = Math.min(1.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(vw*dpr); canvas.height = Math.round(vh*dpr); ctx.setTransform(dpr,0,0,dpr,0,0);
  }
  window.addEventListener('resize', resize); resize();
  function makeCity(){
    for(let gx=0; gx<Math.ceil(W/CELL); gx++) for(let gy=0; gy<Math.ceil(W/CELL); gy++){
      const x=gx*CELL+ROAD+13, y=gy*CELL+ROAD+13, h=hash(gx,gy);
      if(h<.13){ parks.push({x,y,w:BLOCK-26,h:BLOCK-26,seed:h}); continue; }
      const split = hash(gx+49,gy-17)>.56, n=split?2:1, gap=split?11:0;
      for(let i=0;i<n;i++){
        let bx=x+i*((BLOCK-26+gap)/n), bw=(BLOCK-26-gap*(n-1))/n;
        let margin=11+hash(gx*4+i,gy*3)*15, bh=BLOCK-26-margin*2;
        buildings.push({x:bx+margin,y:y+margin,w:bw-margin*2,h:bh,seed:hash(gx*8+i,gy*6),floors:2+Math.floor(hash(gx*2+i,gy*11)*11),hue:hash(gx*11+i,gy*4)});
      }
    }
    player={x:ROAD+250,y:ROAD+250,angle:-.3,speed:0,car:null,walkSpeed:0,damage:0};
    // Street traffic follows the rectangular street grid; parked cars create easy first rides.
    for(let i=0;i<42;i++){
      const vertical=Math.random()<.5, lane=Math.floor(rand(0,Math.ceil(W/CELL)))*CELL+ROAD*(Math.random()<.5?.34:.66);
      const pos=rand(60,W-60), dir=Math.random()<.5?1:-1;
      cars.push({x:vertical?lane:pos,y:vertical?pos:lane,angle:vertical?(dir>0?Math.PI/2:-Math.PI/2):(dir>0?0:Math.PI),speed:rand(0,1.3),cruise:rand(.35,1.05),color:colors[Math.floor(Math.random()*colors.length)],type:Math.random()<.18?'van':'sedan',parked:Math.random()<.44,driver:true,police:false,stolen:false});
    }
    for(let i=0;i<105;i++){
      const gx=Math.floor(rand(0,W/CELL)), gy=Math.floor(rand(0,W/CELL)), side=Math.floor(rand(0,4));
      const bx=gx*CELL+ROAD, by=gy*CELL+ROAD;
      const ped={x:bx+(side<2?rand(13,BLOCK-13):side===2?-7:BLOCK+7),y:by+(side>=2?rand(13,BLOCK-13):side===0?-7:BLOCK+7),angle:rand(0,TAU),speed:rand(.18,.42),color:colors[Math.floor(Math.random()*colors.length)],wait:rand(0,80),seed:Math.random()};
      peds.push(ped);
    }
    setMission();
  }
  function roundedRect(c,x,y,w,h,r){c.beginPath();c.roundRect(x,y,w,h,r);}
  function worldRect(x,y,w,h,fill,stroke){ctx.fillStyle=fill;ctx.fillRect(x-cam.x,y-cam.y,w,h);if(stroke){ctx.strokeStyle=stroke;ctx.strokeRect(x-cam.x,y-cam.y,w,h)}}
  function renderCity(){
    ctx.fillStyle='#192e2a';ctx.fillRect(0,0,vw,vh);
    const minX=Math.floor(cam.x/CELL)-1,maxX=Math.ceil((cam.x+vw)/CELL)+1,minY=Math.floor(cam.y/CELL)-1,maxY=Math.ceil((cam.y+vh)/CELL)+1;
    for(let gx=minX;gx<=maxX;gx++)for(let gy=minY;gy<=maxY;gy++){
      const x=gx*CELL-cam.x,y=gy*CELL-cam.y;
      ctx.fillStyle='#283b38';ctx.fillRect(x,y,CELL,CELL);
      ctx.fillStyle='#303d3b';ctx.fillRect(x+ROAD,y+ROAD,BLOCK,BLOCK);
      // asphalt grid and subtle lane paint
      ctx.fillStyle='#202b2c';ctx.fillRect(x,y,ROAD,CELL);ctx.fillRect(x,y, CELL,ROAD);
      ctx.fillStyle='rgba(232,208,156,.22)';
      for(let k=13;k<CELL-10;k+=34){ctx.fillRect(x+ROAD/2-1,y+k,2,14);ctx.fillRect(x+k,y+ROAD/2-1,14,2)}
      // intersections receive broad pedestrian crossings
      ctx.fillStyle='rgba(221,218,191,.3)';
      for(let k=0;k<ROAD;k+=13){ctx.fillRect(x+k,y+ROAD+6,7,5);ctx.fillRect(x+ROAD+6,y+k,5,7)}
      // curbs and sidewalk borders
      ctx.strokeStyle='rgba(190,197,173,.2)';ctx.lineWidth=2;ctx.strokeRect(x+ROAD+3,y+ROAD+3,BLOCK-6,BLOCK-6);
    }
    for(const p of parks){const x=p.x-cam.x,y=p.y-cam.y;if(x>vw+20||y>vh+20||x+p.w< -20||y+p.h< -20)continue;
      ctx.fillStyle='#315141';ctx.fillRect(x,y,p.w,p.h);ctx.strokeStyle='#7d9a71';ctx.lineWidth=2;ctx.strokeRect(x+8,y+8,p.w-16,p.h-16);
      ctx.strokeStyle='rgba(201,198,151,.55)';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(x+18,y+p.h*.52);ctx.lineTo(x+p.w-18,y+p.h*.52);ctx.moveTo(x+p.w*.5,y+18);ctx.lineTo(x+p.w*.5,y+p.h-18);ctx.stroke();
      for(let n=0;n<9;n++){let tx=x+18+hash(Math.floor(p.x+n),Math.floor(p.y))* (p.w-36),ty=y+18+hash(Math.floor(p.x),Math.floor(p.y+n+20))*(p.h-36);drawTree(tx,ty,5+hash(n,Math.floor(p.y))*4)}
    }
    for(const b of buildings){const x=b.x-cam.x,y=b.y-cam.y;if(x>vw+40||y>vh+40||x+b.w< -40||y+b.h< -40)continue;
      const hue=Math.floor(153+b.hue*29),light=24+Math.floor(b.seed*11);
      ctx.fillStyle='rgba(0,0,0,.24)';ctx.fillRect(x+7,y+9,b.w,b.h);
      ctx.fillStyle=`hsl(${hue},12%,${light}%)`;ctx.fillRect(x,y,b.w,b.h);
      ctx.fillStyle=`hsl(${hue},10%,${light+6}%)`;ctx.fillRect(x+5,y+5,b.w-10,7);
      ctx.strokeStyle='rgba(214,197,154,.25)';ctx.lineWidth=1;ctx.strokeRect(x+.5,y+.5,b.w-1,b.h-1);
      const cols=Math.max(2,Math.floor(b.w/22)),rows=Math.max(2,Math.floor(b.h/25));
      for(let ix=0;ix<cols;ix++)for(let iy=0;iy<rows;iy++){
        const lit=hash(Math.floor(b.x)+ix,Math.floor(b.y)+iy)>.57;
        ctx.fillStyle=lit?'rgba(246,192,109,.72)':'rgba(126,161,154,.2)';ctx.fillRect(x+9+ix*(b.w-18)/cols,y+17+iy*(b.h-23)/rows,4,5);
      }
      if(b.seed>.77){ctx.fillStyle='#e7a65a';ctx.shadowColor='#f08d48';ctx.shadowBlur=9;ctx.fillRect(x+b.w*.35,y+2,Math.min(31,b.w*.3),2);ctx.shadowBlur=0}
    }
    // Street lamps glow around the nearby blocks.
    for(let gx=minX;gx<=maxX;gx++)for(let gy=minY;gy<=maxY;gy++){
      const x=gx*CELL-cam.x,y=gy*CELL-cam.y;for(const [lx,ly] of [[ROAD*.16,ROAD*.16],[CELL-ROAD*.16,ROAD*.16],[ROAD*.16,CELL-ROAD*.16],[CELL-ROAD*.16,CELL-ROAD*.16]]){
        ctx.fillStyle='#c9a56d';ctx.beginPath();ctx.arc(x+lx,y+ly,2,0,TAU);ctx.fill();ctx.fillStyle='rgba(234,177,99,.09)';ctx.beginPath();ctx.arc(x+lx,y+ly,13,0,TAU);ctx.fill();
      }
    }
  }
  function drawTree(x,y,r){ctx.fillStyle='rgba(7,15,12,.28)';ctx.beginPath();ctx.ellipse(x+3,y+4,r+2,r*.65,0,0,TAU);ctx.fill();ctx.fillStyle='#476b4e';ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();ctx.fillStyle='rgba(152,176,112,.3)';ctx.beginPath();ctx.arc(x-r*.25,y-r*.25,r*.45,0,0,TAU);ctx.fill()}
  function drawCar(car){
    const x=car.x-cam.x,y=car.y-cam.y; if(x < -70||x>vw+70||y< -70||y>vh+70)return;
    ctx.save();ctx.translate(x,y);ctx.rotate(car.angle);
    ctx.fillStyle='rgba(0,0,0,.4)';roundedRect(ctx,-19,-10,42,23,6);ctx.fill();
    ctx.fillStyle=car.police?'#d8e1d7':car.color;roundedRect(ctx,-21,-10,42,20,6);ctx.fill();
    ctx.fillStyle=car.police?'#24383a':'rgba(19,35,39,.88)';roundedRect(ctx,-8,-7,15,14,4);ctx.fill();
    ctx.fillStyle='rgba(169,207,201,.45)';ctx.fillRect(-6,-6,5,12);
    ctx.fillStyle=car.police?'#e7e8d7':'#f1cb85';ctx.fillRect(15,-7,3,4);ctx.fillRect(15,3,3,4);
    ctx.fillStyle='#c45d53';ctx.fillRect(-19,-7,2,4);ctx.fillRect(-19,3,2,4);
    if(car.police){ctx.fillStyle='#f0f3ea';ctx.fillRect(-3,-10,8,2);ctx.fillStyle=elapsed%0.5<.25?'#f05a58':'#4c83de';ctx.fillRect(-3,-12,5,3);ctx.fillStyle=elapsed%0.5<.25?'#4c83de':'#f05a58';ctx.fillRect(2,-12,5,3)}
    if(car===player.car){ctx.strokeStyle='rgba(238,193,118,.8)';ctx.lineWidth=1;roundedRect(ctx,-23,-12,46,24,7);ctx.stroke()}
    ctx.restore();
  }
  function drawPed(p){const x=p.x-cam.x,y=p.y-cam.y;if(x< -20||x>vw+20||y< -20||y>vh+20)return;
    ctx.save();ctx.translate(x,y);ctx.rotate(p.angle);ctx.fillStyle='rgba(0,0,0,.3)';ctx.beginPath();ctx.ellipse(1,3,5,3,0,0,TAU);ctx.fill();ctx.fillStyle=p.color;ctx.beginPath();ctx.ellipse(0,0,3.2,5,0,0,TAU);ctx.fill();ctx.fillStyle='#dfb78a';ctx.beginPath();ctx.arc(0,-4,2.4,0,TAU);ctx.fill();ctx.restore();
  }
  function drawPlayer(){if(player.car)return;const x=player.x-cam.x,y=player.y-cam.y;
    ctx.save();ctx.translate(x,y);ctx.rotate(player.angle);ctx.fillStyle='rgba(0,0,0,.38)';ctx.beginPath();ctx.ellipse(1,4,7,4,0,0,TAU);ctx.fill();ctx.fillStyle='#e2b879';ctx.beginPath();ctx.arc(0,0,5,0,TAU);ctx.fill();ctx.fillStyle='#243a3a';ctx.fillRect(-3,1,6,6);ctx.fillStyle='#f2d4a3';ctx.beginPath();ctx.arc(2,-2,1.3,0,TAU);ctx.fill();ctx.restore();
  }
  function setMission(){
    let tx,ty,tries=0;do{const gx=Math.floor(rand(0,W/CELL)),gy=Math.floor(rand(0,W/CELL));tx=gx*CELL+ROAD/2;ty=gy*CELL+ROAD/2;tries++}while(player&&Math.hypot(tx-player.x,ty-player.y)<700&&tries<30);
    mission={x:tx,y:ty};
  }
  let mission={x:ROAD/2,y:ROAD/2};
  function drawMission(){const x=mission.x-cam.x,y=mission.y-cam.y;if(x< -70||x>vw+70||y< -70||y>vh+70)return;
    const pulse=.5+.5*Math.sin(elapsed*3.2);ctx.save();ctx.translate(x,y);ctx.strokeStyle=`rgba(240,190,115,${.35+pulse*.45})`;ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,13+pulse*5,0,TAU);ctx.stroke();ctx.fillStyle='rgba(231,174,94,.22)';ctx.beginPath();ctx.arc(0,0,9,0,TAU);ctx.fill();ctx.fillStyle='#f4c578';ctx.font='bold 14px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('✦',0,1);ctx.restore();
  }
  function setToast(text){const el=document.querySelector('.toast');el.querySelector('p').textContent=text;el.classList.add('show');toastTimer=2.2}
  function streetPosition(x,y){const rx=((x%CELL)+CELL)%CELL,ry=((y%CELL)+CELL)%CELL;return rx<ROAD||ry<ROAD}
  function blocked(x,y,r=12){if(x<12||y<12||x>W-12||y>W-12)return true;for(const b of buildings){if(x>b.x-r&&x<b.x+b.w+r&&y>b.y-r&&y<b.y+b.h+r)return true}return false}
  function update(dt){
    elapsed+=dt;clockMinutes=(clockMinutes+dt*.22)%1440;
    for(const car of cars){if(car.parked||car===player.car)continue;car.speed+=(car.cruise-car.speed)*dt*.6;car.x+=Math.cos(car.angle)*car.speed*60*dt;car.y+=Math.sin(car.angle)*car.speed*60*dt;if(car.x<0)car.x=W;if(car.x>W)car.x=0;if(car.y<0)car.y=W;if(car.y>W)car.y=0}
    for(const p of peds){p.wait-=dt;if(p.wait<=0){p.angle+=rand(-1.5,1.5);p.wait=rand(1,5)}let nx=p.x+Math.cos(p.angle)*p.speed*60*dt,ny=p.y+Math.sin(p.angle)*p.speed*60*dt;if(blocked(nx,ny,5)){p.angle+=Math.PI*rand(.55,1.45)}else{p.x=nx;p.y=ny}for(const car of cars){if(Math.hypot(car.x-p.x,car.y-p.y)<32){p.angle=Math.atan2(p.y-car.y,p.x-car.x);p.wait=1.2}}}
    if(player.car){
      const c=player.car,forward=(keys.w||keys.ArrowUp?1:0)-(keys.s||keys.ArrowDown?1:0),steer=(keys.d||keys.ArrowRight?1:0)-(keys.a||keys.ArrowLeft?1:0);
      c.speed+=forward*(keys[' ']?1.8:2.55)*dt;
      if(!forward)c.speed*=Math.pow(.985,dt*60);
      const road=streetPosition(c.x,c.y),max=road?5.8:2.05;c.speed=clamp(c.speed,-2.4,max);
      c.angle+=steer*dt*(.9+Math.min(1,Math.abs(c.speed)/3.3))*Math.sign(c.speed||1);
      let nx=c.x+Math.cos(c.angle)*c.speed*54*dt,ny=c.y+Math.sin(c.angle)*c.speed*54*dt;
      if(blocked(nx,ny,15)){c.speed*=-.26;heat=Math.min(5,heat+.03);health=Math.max(0,health-.04)}else{c.x=nx;c.y=ny}
      if(Math.abs(c.speed)>3.9){heat=Math.min(5,heat+dt*.06)}
      // Near misses make the sidewalk crowd scatter and alert patrols without stopping the run.
      for(const p of peds){const d=Math.hypot(c.x-p.x,c.y-p.y);if(d<24&&Math.abs(c.speed)>1){p.angle=Math.atan2(p.y-c.y,p.x-c.x);p.wait=1.5;if(d<13){p.x+=Math.cos(p.angle)*12;p.y+=Math.sin(p.angle)*12;heat=Math.min(5,heat+.22);c.speed*=.85;setToast('WATCH THE SIDEWALKS')}}}
      for(const other of cars){if(other===c)continue;if(Math.hypot(c.x-other.x,c.y-other.y)<27){c.speed*=-.3;other.speed*=.4;if(other.parked){other.parked=false;other.driver=true}heat=Math.min(5,heat+.12)}}
      player.x=c.x;player.y=c.y;player.angle=c.angle;
    }else{
      let dx=(keys.d||keys.ArrowRight?1:0)-(keys.a||keys.ArrowLeft?1:0),dy=(keys.s||keys.ArrowDown?1:0)-(keys.w||keys.ArrowUp?1:0),mag=Math.hypot(dx,dy)||1;
      player.walkSpeed+=(Math.hypot(dx,dy)>0?1-player.walkSpeed:-player.walkSpeed)*dt*6;
      const pace=keys.Shift?3.6:2.25,nx=player.x+dx/mag*pace*60*dt,ny=player.y+dy/mag*pace*60*dt;
      if(!blocked(nx,player.y,7))player.x=nx;if(!blocked(player.x,ny,7))player.y=ny;if(dx||dy)player.angle=Math.atan2(dy,dx);
      for(const c of cars){if(Math.hypot(player.x-c.x,player.y-c.y)<25&&Math.abs(c.speed)>1.5){health=Math.max(0,health-dt*5);player.x-=Math.cos(c.angle)*dt*30;player.y-=Math.sin(c.angle)*dt*30}}
    }
    updatePolice(dt);
    if(wanted>0){const tailing=cops.some(c=>dist(c,player)<360);heat=Math.max(0,heat-dt*(tailing ? 0.015 : 0.22));if(heat===0){wanted=0;setToast('THE STREETS ARE QUIET AGAIN')}}
    if(Math.hypot(player.x-mission.x,player.y-mission.y)<38){deliveries++;cash+=250+Math.max(0,Math.floor((5-wanted)*25));heat=Math.min(5,heat+.24);setToast(deliveries%3===0?'CLEAN GETAWAY. BONUS +$250':'PARCEL SECURED  •  +$250');setMission()}
    if(health<=0){health=100;cash=Math.max(0,cash-150);player.car=null;player.speed=0;setToast('YOU CAUGHT YOUR BREATH  •  -$150');player.x=ROAD+250;player.y=ROAD+250}
    cam.x=clamp(player.x-vw*.5,0,W-vw);cam.y=clamp(player.y-vh*.5,0,W-vh);
    if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)document.querySelector('.toast').classList.remove('show')}
    updateHud();
  }
  function updatePolice(dt){
    wanted=heat<.4?0:Math.min(5,Math.ceil(heat));
    const needed=wanted?Math.min(1+wanted,5):0;
    while(cops.length<needed){const a=rand(0,TAU),d=rand(500,850);cops.push({x:clamp(player.x+Math.cos(a)*d,50,W-50),y:clamp(player.y+Math.sin(a)*d,50,W-50),angle:a,speed:0,cruise:2.15+wanted*.24,color:'#d8e1d7',type:'sedan',parked:false,driver:true,police:true,stolen:false})}
    while(cops.length>needed)cops.pop();
    for(const c of cops){const target=player.car||player,ang=Math.atan2(target.y-c.y,target.x-c.x),delta=Math.atan2(Math.sin(ang-c.angle),Math.cos(ang-c.angle));c.angle+=clamp(delta,-dt*1.35,dt*1.35);c.speed=Math.min(c.cruise,c.speed+dt*1.4);let nx=c.x+Math.cos(c.angle)*c.speed*58*dt,ny=c.y+Math.sin(c.angle)*c.speed*58*dt;if(blocked(nx,ny,15)){c.angle+=Math.sign(delta||1)*1.25;c.speed*=.6}else{c.x=nx;c.y=ny}if(Math.hypot(c.x-target.x,c.y-target.y)<85&&wanted)health=Math.max(0,health-dt*1.3)}
  }
  function mapDraw(target,w,h,large=false){
    const scale=Math.min((w-18)/W,(h-18)/W),ox=(w-W*scale)/2,oy=(h-W*scale)/2;
    target.fillStyle='#13262a';target.fillRect(0,0,w,h);
    target.fillStyle='#1b3534';target.fillRect(ox,oy,W*scale,W*scale);
    target.strokeStyle='rgba(195,202,177,.2)';target.lineWidth=Math.max(1,scale*ROAD);
    for(let i=0;i<=W;i+=CELL){target.beginPath();target.moveTo(ox+i*scale,oy);target.lineTo(ox+i*scale,oy+W*scale);target.stroke();target.beginPath();target.moveTo(ox,oy+i*scale);target.lineTo(ox+W*scale,oy+i*scale);target.stroke()}
    target.fillStyle='#42634e';for(const p of parks)target.fillRect(ox+p.x*scale,oy+p.y*scale,p.w*scale,p.h*scale);
    target.fillStyle='rgba(190,166,123,.2)';for(const b of buildings)target.fillRect(ox+b.x*scale,oy+b.y*scale,b.w*scale,b.h*scale);
    target.fillStyle='#eab66c';target.beginPath();target.arc(ox+mission.x*scale,oy+mission.y*scale,large?5:3,0,TAU);target.fill();
    for(const c of cops){target.fillStyle='#ee6e61';target.beginPath();target.arc(ox+c.x*scale,oy+c.y*scale,large?4:2,0,TAU);target.fill()}
    target.fillStyle='#e8f0d7';target.beginPath();target.arc(ox+player.x*scale,oy+player.y*scale,large?5:3,0,TAU);target.fill();
    if(large){target.strokeStyle='rgba(235,185,111,.8)';target.lineWidth=1;target.strokeRect(ox+cam.x*scale,oy+cam.y*scale,vw*scale,vh*scale);target.fillStyle='#f1c276';target.font='11px DM Mono';target.fillText('PALM HEIGHTS',ox+ROAD*scale+8,oy+ROAD*scale-8);target.fillText('NEON CENTRAL',ox+W*.46*scale,oy+W*.46*scale-8);target.fillText('HARBOR EAST',ox+W*.72*scale,oy+W*.24*scale-8);target.fillText('OLD TOWN',ox+W*.24*scale,oy+W*.73*scale-8)}
  }
  function render(){
    ctx.clearRect(0,0,vw,vh);renderCity();drawMission();
    for(const p of peds)drawPed(p);for(const c of cars)drawCar(c);for(const c of cops)drawCar(c);drawPlayer();
    // Night tint, just transparent enough to keep the handmade city palette alive.
    ctx.fillStyle='rgba(8,18,35,.18)';ctx.fillRect(0,0,vw,vh);
    const glow=ctx.createRadialGradient(vw*.5,vh*.48,60,vw*.5,vh*.48,Math.max(vw,vh)*.68);glow.addColorStop(0,'rgba(9,12,25,0)');glow.addColorStop(1,'rgba(5,12,22,.24)');ctx.fillStyle=glow;ctx.fillRect(0,0,vw,vh);
    mapDraw(mctx,180,180,false);if(mapOpen)mapDraw(bctx,900,700,true);
  }
  function toggleMap(){mapOpen=!mapOpen;document.getElementById('map-overlay').classList.toggle('open',mapOpen);if(mapOpen)mapDraw(bctx,900,700,true)}
  function enterExit(){
    if(player.car){const c=player.car;player.car=null;c.speed=0;c.parked=true;player.x=c.x+Math.cos(c.angle+Math.PI/2)*25;player.y=c.y+Math.sin(c.angle+Math.PI/2)*25;if(blocked(player.x,player.y,7)){player.x=c.x-Math.cos(c.angle+Math.PI/2)*25;player.y=c.y-Math.sin(c.angle+Math.PI/2)*25}player.angle=c.angle;setToast('BACK ON THE STREET');return}
    let nearest=null,best=72;for(const c of [...cars,...cops]){const d=Math.hypot(player.x-c.x,player.y-c.y);if(d<best&&(!c.police)&&(c.parked||Math.abs(c.speed)<1.6)){nearest=c;best=d}}
    if(nearest){nearest.parked=false;nearest.stolen=true;player.car=nearest;player.x=nearest.x;player.y=nearest.y;player.angle=nearest.angle;heat=Math.min(5,heat+.16);if(nearest.driver)setToast('RIDE ACQUIRED  •  KEEP IT MOVING');else setToast('NICE RIDE. MAKE IT COUNT')}else setToast('GET CLOSER TO A PARKED RIDE  •  PRESS E');
  }
  function updateHud(){
    document.querySelectorAll('.stars i').forEach((el,i)=>el.classList.toggle('active',i<wanted));
    document.getElementById('clock').textContent=String(Math.floor(clockMinutes/60)).padStart(2,'0')+':'+String(Math.floor(clockMinutes%60)).padStart(2,'0');
    const speed=player.car?Math.round(Math.abs(player.car.speed)*21):0;document.getElementById('speed').textContent=String(speed).padStart(3,'0');document.getElementById('speed-fill').style.width=Math.min(100,speed/1.35)+'%';
    document.getElementById('vehicle-name').textContent=player.car?(player.car.police?'PATROL CRUISER':player.car.type==='van'?'NIGHT RUNNER VAN':'SENTINEL COUPE'):'ON FOOT';document.getElementById('gear').textContent=player.car?(player.car.speed<-.1?'R':speed>0?'D':'P'):'—';
    document.getElementById('health-fill').style.width=health+'%';document.getElementById('health-text').textContent=Math.round(health);
    document.getElementById('cash').textContent='$ '+cash.toLocaleString();const md=Math.floor(Math.hypot(player.x-mission.x,player.y-mission.y));document.getElementById('mission-distance').innerHTML=md>=1000?(md/1000).toFixed(1)+'<small>KM</small>':md+'<small>M</small>';
    document.getElementById('mission-progress').style.width=Math.min(100,deliveries%3*33.33)+'%';document.getElementById('objective').textContent=deliveries%3===0?'Pick up the night parcel':'Keep the night run going';
    const region=player.x>W*.68?'HARBOR EAST':player.x<W*.31?'PALM HEIGHTS':player.y>W*.68?'OLD TOWN':'NEON CENTRAL';document.getElementById('district-name').textContent=region;
  }
  function startGame(){started=true;document.getElementById('start-screen').classList.add('hidden');setToast('WELCOME TO THE DISTRICT  •  YOUR NIGHT STARTS NOW')}
  document.getElementById('start-button').addEventListener('click',startGame);
  document.getElementById('close-map').addEventListener('click',toggleMap);
  window.addEventListener('keydown',e=>{
    const k=e.key===' '? ' ':e.key.length===1?e.key.toLowerCase():e.key;
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key))e.preventDefault();
    if(k==='Escape'){paused=!paused;document.getElementById('pause-badge').classList.toggle('show',paused);return}
    if(k==='m'&&!e.repeat){toggleMap();return}
    if((k==='e'||k==='E')&&!e.repeat&&started&&!paused&&!mapOpen){enterExit();return}
    keys[k]=true;
  });
  window.addEventListener('keyup',e=>{const k=e.key===' '? ' ':e.key.length===1?e.key.toLowerCase():e.key;keys[k]=false});
  window.addEventListener('blur',()=>{keys={}});
  function bindHold(id,key){const el=document.getElementById(id);el.addEventListener('pointerdown',e=>{e.preventDefault();keys[key]=true;el.setPointerCapture(e.pointerId)});for(const ev of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(ev,()=>keys[key]=false)}
  const stick=document.getElementById('stick'),nub=stick.querySelector('i');let stickPointer=null;
  stick.addEventListener('pointerdown',e=>{e.preventDefault();stickPointer=e.pointerId;stick.setPointerCapture(e.pointerId);moveStick(e)});
  stick.addEventListener('pointermove',e=>{if(e.pointerId===stickPointer)moveStick(e)});
  function moveStick(e){const r=stick.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),len=Math.hypot(dx,dy),max=39,nx=len>max?dx/len*max:dx,ny=len>max?dy/len*max:dy;nub.style.transform=`translate(${nx}px,${ny}px)`;keys.ArrowLeft=nx< -11;keys.ArrowRight=nx>11;keys.ArrowUp=ny< -11;keys.ArrowDown=ny>11}
  function resetStick(){stickPointer=null;nub.style.transform='';keys.ArrowLeft=keys.ArrowRight=keys.ArrowUp=keys.ArrowDown=false}
  stick.addEventListener('pointerup',resetStick);stick.addEventListener('pointercancel',resetStick);
  document.getElementById('touch-enter').addEventListener('pointerdown',e=>{e.preventDefault();enterExit()});
  bindHold('touch-brake',' ');document.getElementById('touch-map').addEventListener('pointerdown',e=>{e.preventDefault();toggleMap()});
  makeCity();
  function frame(now){const dt=Math.min(.04,(now-last)/1000||0);last=now;if(started&&!paused&&!mapOpen)update(dt);render();requestAnimationFrame(frame)}
  requestAnimationFrame(frame);
})();
