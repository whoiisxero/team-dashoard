/* Decorative local mist: no data requests, and no animation on hidden pages. */
window.createStudioAtmosphere=(host,{baseHue=0,hoverHue=-70,artShift=-70}={})=>{
 if(!host)return null;
 host.classList.add('has-studio-atmosphere');
 const canvas=document.createElement('canvas');canvas.className='studio-atmosphere';canvas.setAttribute('aria-hidden','true');host.prepend(canvas);
 const ctx=canvas.getContext('2d',{alpha:true});
 if(!ctx)return {setActive(){},reset(){},destroy(){canvas.remove();host.classList.remove('has-studio-atmosphere');}};
 const shift=document.createElement('canvas');shift.className='studio-atmosphere-shift';shift.setAttribute('aria-hidden','true');canvas.after(shift);
 const shiftCtx=shift.getContext('2d',{alpha:true});
 host.style.setProperty('--atmosphere-base-hue',baseHue+'deg');host.style.setProperty('--atmosphere-hover-hue',hoverHue+'deg');host.style.setProperty('--atmosphere-art-shift',artShift+'deg');
 const lenses=[...host.querySelectorAll('.brand-wordmark,.brand-initial')].map(target=>{
  const original=target.querySelector('img'),lens=document.createElement('span'),image=original.cloneNode(false),isInitial=target.classList.contains('brand-initial');
  lens.className='studio-colour-lens '+(isInitial?'studio-initial-lens':'studio-logo-lens');lens.setAttribute('aria-hidden','true');
  image.removeAttribute('id');image.className='studio-lens-art';image.alt='';image.draggable=false;lens.append(image);target.append(lens);
  return {target,lens,image,original,isInitial};
 });
 const reduced=matchMedia('(prefers-reduced-motion:reduce)'),small=matchMedia('(max-width:680px)');
 const sprite=document.createElement('canvas');sprite.width=sprite.height=96;
 const brush=sprite.getContext('2d'),gradient=brush.createRadialGradient(48,48,0,48,48,48);
 gradient.addColorStop(0,'rgba(255,72,85,.3)');gradient.addColorStop(.28,'rgba(238,32,61,.16)');gradient.addColorStop(.62,'rgba(195,15,46,.065)');gradient.addColorStop(1,'rgba(145,8,35,0)');
 brush.fillStyle=gradient;brush.fillRect(0,0,96,96);
 let active=false,visible=true,raf=0,last=0,time=0,width=0,height=0,ratio=1,zones=[],smoke=[],embers=[],strength=-1,seed=7813,radius=72;
 const pointer={inside:false,x:0,y:0,dx:0,dy:0,strength:0,dirty:false,clientX:0,clientY:0};
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
 function tint(value){const next=Math.round(value*100)/100;if(next===strength)return;strength=next;host.style.setProperty('--atmosphere-strength',String(next));host.classList.toggle('is-stirred',next>.02);}
 function locateLenses(){for(const {target,lens,isInitial,original,image} of lenses){
  const rect=target.getBoundingClientRect();lens.style.setProperty('--lens-x',(pointer.clientX-rect.left)+'px');lens.style.setProperty('--lens-y',(pointer.clientY-rect.top)+'px');
  if(isInitial){const style=getComputedStyle(target);lens.style.padding=style.padding;lens.style.inset=-parseFloat(style.borderTopWidth||0)+'px';
   const source=original.getAnimations().find(a=>a.animationName==='studio-initial-rotate'),copy=image.getAnimations()[0];if(source&&copy&&source.currentTime!==null)copy.currentTime=source.currentTime;
  }
 }}
 function particle(warm=false){const zone=zones[random()<.79?0:Math.min(1,zones.length-1)],life=3.8+random()*4.2,age=warm?random()*life:0;
  return {zone,x:zone.x+(random()-.5)*zone.w,y:zone.y-zone.h*.88*age/life,age,life,size:23+random()*(small.matches?24:47),vx:(random()-.5)*9,vy:-(12+random()*19),phase:random()*Math.PI*2};
 }
 function spark(warm=false){const zone=zones[random()<.83?0:Math.min(1,zones.length-1)],life=2+random()*3.7,age=warm?random()*life:0;return {zone,x:zone.x+(random()-.5)*zone.w,y:zone.y-age*23,age,life,speed:17+random()*18,phase:random()*Math.PI*2,size:.45+random()*.7};}
 function measure(){const bounds=host.getBoundingClientRect();if(!bounds.width||!bounds.height)return;
  width=bounds.width+56;height=bounds.height+56;ratio=Math.min(devicePixelRatio||1,1.5);
  canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);ctx.setTransform(ratio,0,0,ratio,0,0);
  shift.width=canvas.width;shift.height=canvas.height;shiftCtx?.setTransform(ratio,0,0,ratio,0,0);
  radius=small.matches?48:72;host.style.setProperty('--atmosphere-radius',radius+'px');locateLenses();
  zones=[host.querySelector('.brand-logo'),host.querySelector('.brand-initial')].filter(Boolean).map(el=>{const r=el.getBoundingClientRect();return {x:r.left-bounds.left+28+r.width/2,y:r.top-bounds.top+28+r.height*.92,w:r.width*.91,h:Math.max(58,r.height*1.02)};});
  if(!zones.length)zones=[{x:width*.45,y:height*.7,w:width*.7,h:height*.65}];
  seed=7813;smoke=Array.from({length:small.matches?42:78},()=>particle(true));embers=Array.from({length:small.matches?12:23},()=>spark(true));
  pointer.x=pointer.clientX?pointer.x:width*.45;pointer.y=pointer.clientY?pointer.y:height*.6;
  if(active)paint(0);sync();
 }
 function drift(x,y,phase){return Math.sin(x*.011+y*.019+time*.57+phase)*10+Math.sin(y*.032-time*.33+phase)*5;}
 function ribbons(){
  for(let z=0;z<zones.length;z++){const zone=zones[z],count=z?4:small.matches?6:11;
   for(let i=0;i<count;i++){const phase=i*1.73+z*.7,base=zone.x-zone.w*.48+zone.w*(i+.5)/count,rise=zone.h*(.6+.22*Math.sin(phase+time*.16));
    const glow=ctx.createLinearGradient(0,zone.y,0,zone.y-rise);glow.addColorStop(0,'rgba(255,47,73,.015)');glow.addColorStop(.27,'rgba(237,29,63,.095)');glow.addColorStop(.68,'rgba(227,25,62,.045)');glow.addColorStop(1,'rgba(214,24,60,0)');
    ctx.beginPath();for(let j=0;j<=15;j++){const p=j/15,y=zone.y-rise*p,near=Math.max(0,1-Math.hypot(base-pointer.x,y-pointer.y)/(radius*1.5))*pointer.strength;
     const x=base+Math.sin(phase+p*4.8-time*.45)*(8+p*19)+Math.sin(p*8+time*.28+phase)*p*9+(pointer.x-base)*near*.13*p;
     if(!j)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
    ctx.strokeStyle=glow;ctx.lineWidth=(z?8:14)+4*Math.sin(phase);ctx.lineCap='round';ctx.shadowColor='rgba(238,34,68,.2)';ctx.shadowBlur=12;ctx.stroke();
   }
  }ctx.shadowBlur=0;
 }
 function paint(dt){
  ctx.clearRect(0,0,width,height);ctx.globalCompositeOperation='lighter';
  if(pointer.dirty){const rect=host.getBoundingClientRect(),x=clamp(pointer.clientX-rect.left+28,0,width),y=clamp(pointer.clientY-rect.top+28,0,height);pointer.dx=clamp(x-pointer.x,-42,42);pointer.dy=clamp(y-pointer.y,-32,32);pointer.x=x;pointer.y=y;pointer.dirty=false;
   host.style.setProperty('--atmosphere-x',(x-28)+'px');host.style.setProperty('--atmosphere-y',(y-28)+'px');locateLenses();
  }
  const target=pointer.inside?1:0;pointer.strength+= (target-pointer.strength)*(reduced.matches?1:Math.min(1,dt*5));tint(pointer.strength);
  ribbons();
  for(let i=0;i<smoke.length;i++){let p=smoke[i];if(dt){p.age+=dt;if(p.age>p.life||p.y< -p.size){p=smoke[i]=particle();}
    const dx=p.x-pointer.x,dy=p.y-pointer.y,distance=Math.hypot(dx,dy)||1,force=Math.max(0,1-distance/(radius*1.5))*pointer.strength;
    p.vx+=(Math.sin(p.phase+time*.28)*1.8-p.vx*.28)*dt;p.x+=(p.vx+drift(p.x,p.y,p.phase))*dt+(dx/distance*23+pointer.dx*.7)*force*dt;
    p.y+=p.vy*dt+(dy/distance*13+pointer.dy*.3)*force*dt;
   }
   const age=p.age/p.life,fade=Math.sin(Math.PI*age),size=p.size*(.66+age*.9);ctx.globalAlpha=fade*(small.matches ? .48 : .57);ctx.drawImage(sprite,p.x-size*.75,p.y-size,size*1.5,size*1.35);
  }
  ctx.globalAlpha=1;
  if(pointer.strength>.02){const size=radius;ctx.globalAlpha=pointer.strength*.65;ctx.drawImage(sprite,pointer.x-size,pointer.y-size*.7,size*2,size*1.4);ctx.globalAlpha=1;}
  for(let i=0;i<embers.length;i++){let p=embers[i];if(dt){p.age+=dt;if(p.age>p.life)p=embers[i]=spark();p.y-=p.speed*dt;p.x+=Math.sin(time*.7+p.phase)*dt*7+pointer.dx*pointer.strength*dt*.12;}
   ctx.globalAlpha=Math.sin(Math.PI*p.age/p.life)*.58;ctx.fillStyle='#ffb4bb';ctx.beginPath();ctx.ellipse(p.x,p.y,p.size,p.size*1.8,0,0,Math.PI*2);ctx.fill();
  }
  ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';pointer.dx*=.84;pointer.dy*=.84;
  if(shiftCtx){shiftCtx.clearRect(0,0,width,height);if(strength>.01)shiftCtx.drawImage(canvas,0,0,width,height);}
 }
 function stop(){if(raf)cancelAnimationFrame(raf);raf=0;last=0;}
 const shouldRun=()=>active&&visible&&!document.hidden&&!reduced.matches;
 function frame(stamp){raf=0;if(!shouldRun())return;const interval=small.matches?50:1000/30,elapsed=last?stamp-last:interval;
  if(elapsed>=interval-1){const dt=Math.min(elapsed/1000,.06);last=stamp-elapsed%interval;time+=dt;paint(dt);}raf=requestAnimationFrame(frame);
 }
 function sync(){if(shouldRun()){if(!raf)raf=requestAnimationFrame(frame);}else{stop();if(active&&visible&&!document.hidden&&reduced.matches)paint(0);}}
 function move(event){if(event.pointerType==='touch'||!active)return;pointer.inside=true;pointer.clientX=event.clientX;pointer.clientY=event.clientY;pointer.dirty=true;if(reduced.matches)paint(0);}
 function leave(){pointer.inside=false;pointer.dx=pointer.dy=0;if(reduced.matches)paint(0);}
 function reset(){stop();active=false;time=0;pointer.inside=false;pointer.strength=0;pointer.dirty=false;pointer.dx=pointer.dy=0;tint(0);ctx.clearRect(0,0,width,height);shiftCtx?.clearRect(0,0,width,height);}
 const resize=new ResizeObserver(measure);resize.observe(host);
 const intersection=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;sync();},{rootMargin:'64px'});intersection.observe(host);
 host.addEventListener('pointermove',move,{passive:true});host.addEventListener('pointerleave',leave,{passive:true});
 document.addEventListener('visibilitychange',sync);reduced.addEventListener('change',sync);small.addEventListener('change',measure);
 return {setActive(value){if(active===value)return;if(!value){reset();return;}active=true;measure();sync();},reset,destroy(){reset();resize.disconnect();intersection.disconnect();host.removeEventListener('pointermove',move);host.removeEventListener('pointerleave',leave);document.removeEventListener('visibilitychange',sync);reduced.removeEventListener('change',sync);small.removeEventListener('change',measure);canvas.remove();shift.remove();for(const {lens} of lenses)lens.remove();host.classList.remove('has-studio-atmosphere');for(const prop of ['base-hue','hover-hue','art-shift','strength','radius','x','y'])host.style.removeProperty('--atmosphere-'+prop);}};
};
