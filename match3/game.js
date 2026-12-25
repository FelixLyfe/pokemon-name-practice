'use strict';

const $ = id => document.getElementById(id);
const CONFIG = [
  {name:'简单', kinds:7, seconds:100, goals:[300,480,660,840,1020], hints:5, shuffles:3},
  {name:'标准', kinds:9, seconds:85, goals:[400,550,700,850,1000], hints:3, shuffles:2},
  {name:'困难', kinds:11, seconds:70, goals:[450,570,690,810,930], hints:2, shuffles:1}
];
const friends=Array.from(document.querySelectorAll('image[data-name]'), icon=>icon.dataset);
const powers={row:'横向闪电',col:'纵向闪电',burst:'九格爆破',rainbow:'彩虹'};
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const storageKey='orchard.match3.v1';
const prefs={diff:1,best:[0,0,0],levels:[1,1,1],sound:false};
try {
  const saved=JSON.parse(localStorage.getItem(storageKey));
  if(saved){
    if([0,1,2].includes(saved.diff)) prefs.diff=saved.diff;
    prefs.sound=saved.sound===true;
    for(let i=0;i<3;i++){
      if(Number.isSafeInteger(saved.best?.[i]) && saved.best[i]>=0) prefs.best[i]=saved.best[i];
      if([1,2,3,4,5].includes(saved.levels?.[i])) prefs.levels[i]=saved.levels[i];
    }
  }
} catch {}
function save(){try {localStorage.setItem(storageKey,JSON.stringify(prefs));}catch{}}

const game={phase:'ready',level:1,diff:1,score:0,board:[],busy:false};
const board=$('board'), modal=$('modal');
let session=0, selection=-1, gesture=null, audioContext;
let cells=[];
function sizeBoard(count){
  if(cells.length===count)return;
  game.side=Math.sqrt(count);
  board.style.setProperty('--side-count',game.side);
  board.setAttribute('aria-label',game.side+' 行 '+game.side+' 列。滑动或依次点击相邻宝可梦交换位置。');
  cells=Array.from({length:count},(_,i)=>{
    const el=document.createElement('button');
    el.className='cell';
    el.classList.toggle('tinted',(row(i)+col(i))%2===1);
    el.dataset.i=i;
    el.tabIndex=i===0?0:-1;
    return el;
  });
  board.replaceChildren(...cells);
}
const row=i=>Math.floor(i/game.side), col=i=>i%game.side;
const adjacent=(a,b)=>Math.abs(row(a)-row(b))+Math.abs(col(a)-col(b))===1;
const isPlaying=()=>game.phase==='playing';
const canAct=()=>!game.busy&&!modal.open&&(game.phase==='ready'||isPlaying());
const art=k=>'<svg aria-hidden="true" viewBox="0 0 100 100"><use href="#friend'+k+'"/></svg>';

function tone(hz,duration=.12,delay=0){
  if(!prefs.sound)return;
  try{
    audioContext ||= new (window.AudioContext||window.webkitAudioContext)();
    const ac=audioContext;
    if(ac.state==='suspended') ac.resume().catch(()=>{});
    const at=ac.currentTime+delay, osc=ac.createOscillator(), amp=ac.createGain();
    osc.frequency.value=hz;
    amp.gain.setValueAtTime(.001,at);
    amp.gain.exponentialRampToValueAtTime(.078,at+.008);
    amp.gain.exponentialRampToValueAtTime(.001,at+duration);
    osc.connect(amp).connect(ac.destination);
    osc.start(at);osc.stop(at+duration+.02);
  }catch{}
}
function syncSound(){
  const el=$('sound');
  el.title=prefs.sound?'关闭音效':'开启音效';
  el.setAttribute('aria-label',el.title);
  el.setAttribute('aria-pressed',String(prefs.sound));
  el.querySelector('use').setAttribute('href',prefs.sound?'#volume':'#mute');
}
$('sound').onclick=()=>{prefs.sound=!prefs.sound;syncSound();save();tone(740);};

function message(text,delay=1100){
  $('announce').textContent=text;
  $('banner').textContent=text;
  $('banner').hidden=false;
  game.bannerUntil=game.duration-game.remaining+delay;
}
function clearMarks(){
  game.hintUntil=0;
  for(const c of cells)c.classList.remove('hinted','selected');
  selection=-1;
}
function drawTile(i,tile){
  const el=cells[i];
  if(el.dataset.uid===String(tile.id))return;
  el.dataset.uid=tile.id;
  const badge=tile.special?'<i class="badge '+tile.special+'"></i>':'';
  el.innerHTML='<span class="tile">'+art(tile.kind)+badge+'</span>';
  el.classList.toggle('power',!!tile.special);
  el.setAttribute('aria-label',(row(i)+1)+'行'+(col(i)+1)+'列，'+friends[tile.kind].name+(powers[tile.special]||''));
}
function paint(next){
  game.board=next;
  next.forEach((tile,i)=>drawTile(i,tile));
}
function hud(){
  $('level').textContent=game.level;
  $('goal').textContent=game.goal;
  $('score').textContent=game.score;
  $('pointsBar').style.width=Math.min(100,100*game.score/game.goal)+'%';
  $('best').textContent=Math.max(prefs.best[game.diff],game.score);
  const ready=game.phase==='ready';
  $('tipText').textContent=ready ? game.side+' × '+game.side+' 棋盘 · '+game.kinds+' 种宝可梦' : '交换相邻宝可梦，三个相同就消除';
  $('setup').hidden=!ready;
  $('running').hidden=ready;
  $('hints').textContent=game.hints;
  $('shuffles').textContent=game.shuffles;
  $('hint').disabled=game.busy||!game.hints;
  $('shuffle').disabled=game.busy||!game.shuffles;
  for(const b of document.querySelectorAll('[data-diff]')) b.setAttribute('aria-pressed',String(+b.dataset.diff===game.diff));
}
function drawTime(){
  const seconds=Math.max(0,Math.ceil(game.remaining/1000));
  $('time').textContent=[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
  $('timerBar').style.width=(100*game.remaining/game.duration)+'%';
  document.querySelector('.timeStat').classList.toggle('low',seconds<=10);
}
function tick(){
  if(!isPlaying())return;
  game.remaining=Math.max(0,game.deadline-performance.now());
  // Hints and reshuffle notices use playing time, so pausing freezes them too.
  const elapsed=game.duration-game.remaining;
  if(game.hintUntil && elapsed>=game.hintUntil)clearMarks();
  if(game.bannerUntil && elapsed>=game.bannerUntil){
    game.bannerUntil=0;
    $('banner').hidden=true;
  }
  drawTime();
  if(!game.busy && game.remaining===0)finish(false);
}
setInterval(tick,85);
function record(){
  if(game.score>prefs.best[game.diff]){prefs.best[game.diff]=game.score;save();}
}
function setup(diff=prefs.diff,level=prefs.levels[diff],play=false){
  session++;
  document.querySelector('.tray').getAnimations({subtree:true}).forEach(a=>a.cancel());
  $('effects').replaceChildren();
  if(modal.open)modal.close();
  gesture=null;
  clearMarks();
  $('banner').hidden=true;
  $('banner').textContent='';
  $('announce').textContent='';
  cells.forEach(c=>c.classList.remove('moving'));
  const conf=CONFIG[diff],duration=(conf.seconds-5*(level-1))*1000;
  Object.assign(game,{phase:'ready',busy:false,score:0,diff,level,goal:conf.goals[level-1],
    kinds:conf.kinds,remaining:duration,duration,deadline:0,bannerUntil:0,
    hints:conf.hints,shuffles:conf.shuffles,chain:0});
  prefs.diff=diff;prefs.levels[diff]=level;
  const initial=Match3.create(game.kinds);
  sizeBoard(initial.length);
  paint(initial);hud();drawTime();
  if(play)start();
}
function start(){
  if(game.phase!=='ready')return;
  clearMarks();
  game.phase='playing';
  game.deadline=performance.now()+game.remaining;
  tone(523);tone(784,.17,.09);
  hud();save();
}
$('start').onclick=start;
document.querySelectorAll('[data-diff]').forEach(b=>{
  b.onclick=()=>{
    const diff=+b.dataset.diff;
    if(game.phase!=='ready'||game.diff===diff)return;
    setup(diff,1);
    save();
    tone(440+diff*70);
  };
});

// During a turn the buttons stay in place for keyboard and touch. Animate just the artwork.
function animate(node,frames,duration,easing='ease-out'){
  if(motion.matches||!node.animate)return Promise.resolve();
  return node.animate(frames,{duration,easing}).finished.catch(()=>{});
}
function shift(i,dx,dy,fall=false){
  const el=cells[i];
  el.classList.add('moving');
  const frames=[{transform:'translate('+dx+'px,'+dy+'px)'}];
  if(fall)frames.push({transform:'translateY(3px)',offset:.83});
  frames.push({transform:'none'});
  return animate(el.firstElementChild,frames,fall?Math.min(325,145+Math.sqrt(Math.abs(dy))*10):145,
    fall?'cubic-bezier(.32,.06,.76,.95)':'ease-in-out').then(()=>el.classList.remove('moving'));
}
function drop(next,mode){
  const old=new Map(game.board.map((t,i)=>[t.id,i]));
  const sx=cells[1].offsetLeft-cells[0].offsetLeft;
  const sy=cells[game.side].offsetTop-cells[0].offsetTop;
  const above=Array(game.side).fill(0);
  next.forEach((t,i)=>{if(!old.has(t.id))above[col(i)]++;});
  paint(next);
  const animations=[];
  next.forEach((t,i)=>{
    const from=old.get(t.id);
    if(from===i)return;
    const dx=from===undefined?0:(col(from)-col(i))*sx;
    const dy=from===undefined?-above[col(i)]*sy:(row(from)-row(i))*sy;
    if(t.special&&from===undefined)animations.push(animate(cells[i].firstChild,
      [{transform:'scale(.15)'},{transform:'scale(1.17)'},{transform:'none'}],230));
    else animations.push(shift(i,dx,dy,mode==='gravity'));
  });
  return Promise.all(animations);
}
function effect(i,cls){
  const el=document.createElement('div'),rect=cells[i].getBoundingClientRect(),area=$('effects').getBoundingClientRect();
  el.className=cls;
  el.style.left=rect.left+rect.width/2-area.left+'px';
  el.style.top=rect.top+rect.height/2-area.top+'px';
  $('effects').appendChild(el);
  return el;
}
function burst(hit,depth,points){
  const animations=[];
  const mid=hit.cleared[Math.floor(hit.cleared.length/2)];
  if(!motion.matches){
    const label=effect(mid,'bonus'+(depth>1?' chain':''));
    label.style.left=Math.max(21,Math.min(79,100*(col(mid)+.5)/game.side))+'%';
    label.textContent=(depth>1?depth+' 连消  ':'')+'+'+points;
    animate(label,[{opacity:0,transform:'translate(-50%,0) scale(.5)'},{opacity:1,offset:.18,transform:'translate(-50%,-55%) scale(1.05)'},{opacity:1,offset:.65},{opacity:0,transform:'translate(-50%,-160%)'}],670).then(()=>label.remove());
    for(const i of hit.triggered){
      const power=game.board[i].special;
      const beam=effect(i,'beam');
      if(power==='row'){beam.style.width='100%';beam.style.height='7px';beam.style.left='50%';}
      else if(power==='col'){beam.style.height='100%';beam.style.width='7px';beam.style.top='50%';}
      else {beam.style.width='32%';beam.style.aspectRatio='1';beam.style.borderRadius='50%';}
      animate(beam,[{opacity:.98,transform:'translate(-50%,-50%) scale(.2)'},{opacity:0,transform:'translate(-50%,-50%) scale(1)'}],280).then(()=>beam.remove());
    }
  }
  for(const i of hit.cleared){
    const kind=game.board[i].kind;
    if(!motion.matches){
      for(let j=0;j<(hit.cleared.length>12?2:5);j++){
        const particle=effect(i,'particle'), angle=j*1.256+i,dx=Math.round(30*Math.cos(angle)),dy=Math.round(30*Math.sin(angle));
        particle.style.background=friends[kind].color;
        animate(particle,[{opacity:1,transform:'scale(.5)'},{opacity:1,transform:'translate('+dx+'px,'+(dy-8)+'px)'},{opacity:0,transform:'translate('+dx*1.35+'px,'+(dy+16)+'px) scale(.25)'}],355).then(()=>particle.remove());
      }
    }
    animations.push(animate(cells[i].firstChild,[{transform:'scale(1)'},{transform:'scale(1.13)',offset:.32},{transform:'scale(.1)',opacity:0}],175));
  }
  return Promise.all(animations);
}
function settle(){
  game.busy=false;
  record();hud();
  if(game.score>=game.goal)finish(true);
  else tick();
}
async function reshuffle(free=false){
  if(!free&&(!isPlaying()||game.busy||game.shuffles<=0))return;
  const token=session;
  clearMarks();
  game.busy=true;
  if(!free)game.shuffles--;
  else message('没有可消组合，自动洗牌');
  hud();tone(392);tone(587,.13,.11);
  await drop(Match3.shuffle(game.board,game.kinds),'shuffle');
  if(session===token)settle();
}
async function move(a,b){
  if(!canAct()||!adjacent(a,b))return;
  if(game.phase==='ready')start();
  tick();
  if(!isPlaying())return;
  const token=session;
  clearMarks();
  game.busy=true;hud();
  const before=game.board, swapped=Match3.swap(before,a,b);
  let hit=Match3.step(swapped,game.kinds,[a,b]);
  await drop(swapped,'swap');
  if(token!==session)return;
  if(!hit){
    tone(178,.09);
    await drop(before,'swap');
    if(token===session)settle();
    return;
  }
  let depth=0;
  do{
    depth++;
    game.chain=Math.max(game.chain,depth);
    const points=10*hit.cleared.length*Math.min(5,depth);
    game.score+=points;
    hud();
    tone([523,659,784,988,1175,1318][Math.min(depth-1,5)],.16);
    if(hit.triggered.length)tone(1320,.2,.07);
    await burst(hit,depth,points);
    if(token!==session)return;
    await drop(hit.board,'gravity');
    if(token!==session)return;
    hit=Match3.step(game.board,game.kinds);
  }while(hit);
  $('announce').textContent=(depth>1?depth+' 连消。':'')+'当前得分 '+game.score;
  if(game.score<game.goal&&!Match3.findMove(game.board))await reshuffle(true);
  else settle();
}

function select(i){
  if(!canAct())return;
  const prev=selection;
  clearMarks();
  if(prev===i)return;
  if(prev>=0&&adjacent(prev,i)){move(prev,i);return;}
  selection=i;
  cells[i].classList.add('selected');
  tone(416,.06);
}
function focusAt(i){
  cells.forEach((c,j)=>c.tabIndex=j===i?0:-1);
  cells[i].focus({preventScroll:true});
}
board.addEventListener('pointerdown',e=>{
  const c=e.target.closest('.cell');
  if(!c||!canAct()||!e.isPrimary||e.button!==0)return;
  gesture={id:e.pointerId,index:+c.dataset.i,x:e.clientX,y:e.clientY};
  board.setPointerCapture(e.pointerId);
});
board.addEventListener('pointerup',e=>{
  if(!gesture||e.pointerId!==gesture.id)return;
  const {index:i,x,y}=gesture;
  gesture=null;
  if(!canAct())return;
  const dx=e.clientX-x,dy=e.clientY-y;
  if(Math.max(Math.abs(dx),Math.abs(dy))<Math.max(9,cells[i].offsetWidth*.28))select(i);
  else{
    const b=i+(Math.abs(dx)>Math.abs(dy)?Math.sign(dx):game.side*Math.sign(dy));
    if(b>=0&&b<cells.length&&adjacent(i,b))move(i,b);
  }
});
board.addEventListener('pointercancel',()=>{gesture=null;});
board.addEventListener('click',e=>{
  const c=e.target.closest('.cell');
  if(e.detail===0&&c)select(+c.dataset.i);
});
board.addEventListener('keydown',e=>{
  const i=Number(e.target.dataset.i);
  const d={ArrowUp:-game.side,ArrowDown:game.side,ArrowLeft:-1,ArrowRight:1}[e.key];
  if(d){
    e.preventDefault();
    if(i+d>=0&&i+d<cells.length&&adjacent(i,i+d))focusAt(i+d);
  }
});
$('hint').onclick=()=>{
  if(!isPlaying()||game.busy||!game.hints)return;
  const pair=Match3.findMove(game.board);
  if(!pair){reshuffle(true);return;}
  game.hints--;clearMarks();hud();
  pair.forEach(i=>cells[i].classList.add('hinted'));
  $('announce').textContent='交换第 '+(row(pair[0])+1)+' 行第 '+(col(pair[0])+1)+' 列和第 '+(row(pair[1])+1)+' 行第 '+(col(pair[1])+1)+' 列';
  game.hintUntil=game.duration-game.remaining+3400;
  tone(830);
};
$('shuffle').onclick=()=>reshuffle();

function openPanel(title,content){
  $('heading').textContent=title;
  $('message').replaceChildren();
  if(typeof content==='string')$('message').innerHTML=content;
  else $('message').appendChild(content);
  $('choices').replaceChildren();
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
}
function option(id,label,style,handler){
  const button=document.createElement('button');
  button.id=id;
  button.textContent=label;
  button.className=style;
  button.onclick=handler;
  $('choices').append(button);
  if(style==='primary')button.focus({preventScroll:true});
}
function finish(won){
  game.phase=won?'won':'lost';
  clearMarks();gesture=null;
  const last=won&&game.level===5;
  record();
  if(won){prefs.levels[game.diff]=last?1:game.level+1;save();}
  const title=last?'五关全通！':won?'第 '+game.level+' 关通过！':'时间到！';
  const face=art(won?3:5).replace('<svg ','<svg class="face" ');
  const detail=won?'最高 '+game.chain+' 连消 · 剩余 '+Math.ceil(game.remaining/1000)+' 秒':'还差 '+(game.goal-game.score)+' 分就能过关';
  openPanel(title,face+'<p><strong>'+game.score+'</strong> / '+game.goal+' 分</p><p>'+detail+'</p>');
  const next=won?(last?1:game.level+1):game.level;
  option('continue',last?'再闯五关':won?'进入第 '+next+' 关':'再试一次','primary',()=>setup(game.diff,next,true));
  option('options','返回选难度','quiet',()=>setup());
  (won?[523,659,784,1047]:[440,349,262]).forEach((note,i)=>tone(note,.24,i*.105));
}
function freeze(){
  if(!isPlaying())return false;
  tick();
  if(!isPlaying())return false;
  // A retry can interrupt a scored cascade before settle() runs.
  record();
  game.phase='paused';gesture=null;
  document.querySelector('.tray').getAnimations({subtree:true}).forEach(a=>a.pause());
  return true;
}
function resume(){
  if(game.phase!=='paused'||document.hidden)return;
  modal.close();
  game.phase='playing';
  game.deadline=performance.now()+game.remaining;
  document.querySelector('.tray').getAnimations({subtree:true}).forEach(a=>{if(a.playState==='paused')a.play();});
}
function pause(){
  if(!freeze())return;
  openPanel('游戏暂停','<p>'+CONFIG[game.diff].name+' · 第 '+game.level+' 关</p><p>还剩 '+$('time').textContent+'，已得 '+game.score+' 分</p>');
  option('resume','继续游戏','primary',resume);
  option('retry','重新挑战本关','minor',()=>setup(game.diff,game.level,true));
  option('options','返回选难度','quiet',()=>setup());
}
function closeGuide(){
  if(game.phase==='paused')resume();else modal.close();
}
$('help').onclick=()=>{
  if(isPlaying()&&!freeze())return;
  openPanel('怎么玩？',$('rules').content.cloneNode(true));
  option('closeHelp',game.phase==='paused'?'回到游戏':'知道了','primary',closeGuide);
};
$('pause').onclick=pause;
modal.addEventListener('cancel',e=>{
  e.preventDefault();
  if($('closeHelp')) closeGuide();
  else if(game.phase==='paused')resume();
  else setup();
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
document.addEventListener('keydown',e=>{
  if(modal.open||e.repeat)return;
  if(e.key==='Escape'&&isPlaying()){e.preventDefault();pause();}
});
window.addEventListener('pagehide',()=>{record();pause();});
syncSound();setup();
