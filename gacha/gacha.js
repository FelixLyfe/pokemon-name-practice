'use strict';
const byId = id => document.getElementById(id);
const key = 'pokemon-gacha.v1';
const source = p => p.src.startsWith('data:') ? p.src : '../'+p.src;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const dialog = byId('result');
const picture = byId('resultImage');
const colors = ['#ff6359','#61baff','#ffcf33','#83dec0','#bb92ff','#ff93bd'];
const types = {一般:'#e8e5dd',火:'#ffd3bd',超能力:'#ffd2e5',岩石:'#e9dfb9',格斗:'#f5c6b8',钢:'#dae1ee',虫:'#d9eca6',草:'#c8efbd',毒:'#e9cdf1',水:'#bde7ff',冰:'#ceeff2',龙:'#cbcdff',地面:'#f5ddba',恶:'#d9cfca',电:'#ffed9d',妖精:'#ffd6e9',幽灵:'#ddd1ff',飞行:'#d4e3ff'};
let busy=false, recent=[], sound=false, ctx;
try {
  const saved=JSON.parse(localStorage.getItem(key));
  if(Array.isArray(saved?.recent)) recent=saved.recent.filter(id=>Number.isInteger(id)&&DEX[id]).slice(0,6);
  sound=saved?.sound===true;
} catch {}
function save(){
  try {localStorage.setItem(key,JSON.stringify({recent,sound}));} catch {}
}

// Positions, rotations and relative depth of the capsules in the glass hopper.
const balls=[
 [216,224,23,.91,2],[291,208,-35,.9,1],[363,211,19,.9,5],[431,241,37,.91,3],
 [172,281,-30,.95,4],[242,285,14,.93,0],[315,271,21,1,2],[396,287,-25,.99,1],
 [208,341,36,.96,2],[283,346,9,1,4],[368,344,-29,1,0],
 [247,170,23,.92,3],[328,179,-32,1,0],[405,202,30,.96,2],
 [181,226,-23,1.04,0],[263,247,36,1.08,1],[347,264,-18,1.07,4],[433,277,23,1,5],
 [202,311,27,1.02,2],[286,333,-16,1.07,3],[376,340,19,1.04,0]
].map(([x,y,angle,size,color])=>{
  const ball=document.createElementNS('http://www.w3.org/2000/svg','use');
  ball.setAttribute('href','#capsule');
  ball.style.color=colors[color];
  const move=(dx,dy,spin)=>ball.setAttribute('transform',
    'translate('+(x+dx)+' '+(y+dy)+') rotate('+(angle+spin)+') scale('+size+')');
  move(0,0,0);
  byId('pile').appendChild(ball);
  return {move,x,y};
});

function tumble(){
  const start=performance.now();
  // Two staggered bounces, with shorter travel towards the bottom of the pile.
  const frame=now=>{
    const time=now-start;
    balls.forEach(({move,x,y},i)=>{
      const t=(time-75-(350-y)*.65)/440;
      if(t<=0||t>=1.65){move(0,0,0);return;}
      const u=t<1?t:(t-1)/.65;
      const arc=4*u*(1-u)*(t<1?1:.32);
      const height=Math.max(8,Math.min(34,(y-146)*.73))*(y>300?.65:1);
      const direction=(i%2?1:-1)*(t<1?1:-1);
      move(arc*(direction*10+(300-x)*.055),-arc*height,direction*arc*36);
    });
    if(time<1000) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
function play(notes){
  if(!sound) return;
  try {
    ctx ||= new (window.AudioContext||window.webkitAudioContext)();
    if(ctx.state==='suspended')ctx.resume().catch(()=>{});
    for(const [delay,hz,length,volume] of notes){
      const at=ctx.currentTime+delay;
      const tone=ctx.createOscillator(), amp=ctx.createGain();
      tone.type=length<.1?'triangle':'sine';
      tone.frequency.setValueAtTime(hz,at);
      if(length<.1) tone.frequency.exponentialRampToValueAtTime(hz*.48,at+length);
      amp.gain.setValueAtTime(.001,at);
      amp.gain.exponentialRampToValueAtTime(volume,at+.007);
      amp.gain.exponentialRampToValueAtTime(.001,at+length);
      tone.connect(amp).connect(ctx.destination);
      tone.start(at);tone.stop(at+length+.01);
    }
  } catch {}
}
function syncAudio(){
  const btn=byId('audio');
  btn.setAttribute('aria-label',btn.title=sound?'关闭音效':'开启音效');
  btn.setAttribute('aria-pressed',String(sound));
  btn.querySelector('use').setAttribute('href',sound?'#sound':'#mute');
}
byId('audio').onclick=()=>{
  sound=!sound;
  syncAudio();save();
  if(sound)play([[0,784,.12,.07]]);
  else if(ctx)ctx.suspend().catch(()=>{});
};

function renderRecent(){
  const list=byId('historyList');
  list.replaceChildren();
  for(const id of recent){
    const p=DEX[id], li=document.createElement('li'), btn=document.createElement('button');
    const img=new Image();
    img.src=source(p);
    img.alt=p.name;
    btn.title=p.name;
    btn.setAttribute('aria-label','查看'+p.name);
    btn.onclick=()=>{if(!busy)show(p);};
    btn.append(img);
    li.append(btn);list.append(li);
  }
}
let selected;
function show(p){
  selected=p;
  byId('resultName').textContent=p.name;
  byId('resultNumber').textContent='#'+String(p.id).padStart(4,'0');
  const meta=byId('resultMeta');
  meta.textContent='第'+'一二三四五六七八九'[p.gen-1]+'世代 ';
  for(const type of TYPES[p.id]){
    const badge=document.createElement('span');
    badge.textContent=type;
    badge.style.background=types[type];
    meta.append(badge);
  }
  const [left,top,right,bottom]=p.box;
  picture.style.width=63000/Math.max(right-left,bottom-top)+'%';
  picture.style.transform='translate('+(-(left+right)/12.6)+'%,'+(-(top+bottom)/12.6)+'%)';
  picture.alt=p.name;
  picture.hidden=true;
  byId('retry').hidden=true;
  picture.src=source(p);
  dialog.showModal();
}
picture.onload=()=>{picture.hidden=false;byId('retry').hidden=true;};
picture.onerror=()=>{picture.hidden=true;byId('retry').hidden=false;};
byId('retry').onclick=()=>{picture.src=source(selected);};
byId('dismiss').onclick=()=>dialog.close();
dialog.addEventListener('click',event=>{
  if(event.target!==dialog)return;
  const {top,bottom,left,right}=dialog.getBoundingClientRect();
  if(event.clientX<left||event.clientX>right||event.clientY<top||event.clientY>bottom) dialog.close();
});

function draw(){
  if(busy)return;
  busy=true;
  if(dialog.open)dialog.close();
  const p=DEX[1+Math.floor(Math.random()*(DEX.length-1))];
  const prefetch=new Image();
  prefetch.src=source(p);
  byId('draw').disabled=byId('knobBtn').disabled=true;
  byId('drawText').textContent='扭蛋中…';
  byId('live').textContent='正在扭蛋';
  byId('prizeShell').style.color=colors[p.id%colors.length];
  byId('stage').classList.add('busy');
  if(!reduced.matches){
    tumble();
    play([[.12,590,.06,.085],[.23,700,.06,.085],[.34,730,.06,.08],[.44,820,.06,.08],
      [.54,930,.06,.08],[.65,1050,.06,.08],[.92,350,.09,.1],[1.07,440,.07,.08]]);
  }
  setTimeout(()=>{
    recent=[p.id,...recent].slice(0,6);
    save();renderRecent();
    byId('stage').classList.remove('busy');
    byId('draw').disabled=byId('knobBtn').disabled=false;
    byId('drawText').textContent='扭一次';
    byId('live').textContent='扭出了'+p.name;
    byId('draw').focus({preventScroll:true});
    busy=false;
    play([[0,659,.18,.06],[.09,831,.2,.06],[.18,988,.24,.06],[.28,1318,.35,.06]]);
    show(p);
  },reduced.matches?100:1410);
}
byId('draw').onclick=byId('knobBtn').onclick=byId('again').onclick=draw;
document.addEventListener('keydown',e=>{
  if(e.repeat&&['Enter',' '].includes(e.key))e.preventDefault();
});
syncAudio();
renderRecent();
