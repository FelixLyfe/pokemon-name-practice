'use strict';
const $ = id => document.getElementById(id);
const allIds = DEX.slice(1).map(p => p.id);
const storageKey = 'pokemon-name-practice.v1';
const normalModes = ['all','1','2'];
const normalize = str => str.normalize('NFKC').replace(/\s+/gu,'');
const mistakes = () => Object.keys(state.errors).map(Number).filter(id => DEX[id]);
const round = () => state.rounds[state.mode];
const isReview = () => state.mode === 'review';
const current = () => DEX[round().order[round().pos]];
const generalPool = mode => mode === 'all' ? allIds : allIds.filter(id => DEX[id].gen === Number(mode));
const padded = id => '#' + String(id).padStart(3,'0');
const generation = id => DEX[id].gen === 1 ? '第一世代' : '第二世代';
const symbol = name => '<svg aria-hidden="true"><use href="#'+name+'"/></svg>';
let state = restore();
let audioContext, preloaded, composing = false;

function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && [...normalModes, 'review'].includes(saved.mode) && normalModes.includes(saved.base)
        && saved.errors && saved.rounds?.[saved.mode]) {
      for (const [mode,r] of Object.entries(saved.rounds)) {
        const ids = new Set(r.order);
        if (ids.size !== r.order.length || !r.order.every(id => Number.isInteger(id) && DEX[id])
            || !Number.isInteger(r.pos) || !r.order[r.pos]) throw Error('Invalid round');
        if (normalModes.includes(mode) && (generalPool(mode).length !== ids.size ||
            !generalPool(mode).every(id => ids.has(id)))) throw Error('Invalid pool');
      }
      return saved;
    }
  } catch {}
  return {mode:'all',base:'all',rounds:{},errors:{},sound:false};
}
function save() {
  try { localStorage.setItem(storageKey,JSON.stringify(state)); }
  catch { $('storageWarning').hidden=false; }
}
function newRound(mode) {
  const order = mode === 'review' ? mistakes() : [...generalPool(mode)];
  for (let i=order.length-1;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1));
    [order[i],order[j]] = [order[j],order[i]];
  }
  return {order,pos:0,correct:0,streak:0,best:0,hint:false,result:null,complete:false};
}
function switchMode(mode, reset=false) {
  if (mode==='review' && !mistakes().length) return;
  if (mode!=='review') state.base=mode;
  state.mode=mode;
  if (reset || !state.rounds[mode]) state.rounds[mode]=newRound(mode);
  $('answer').value='';
  render();
}
function sound(hit=true) {
  if (!state.sound) return;
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    const ctx=audioContext;
    if (ctx.state==='suspended') ctx.resume().catch(()=>{});
    (hit ? [523.25,659.25,784] : [330,247]).forEach((hz,i)=>{
      const at=ctx.currentTime+i*.085;
      const osc=ctx.createOscillator(), gain=ctx.createGain();
      osc.type='sine';
      osc.frequency.value=hz;
      gain.gain.setValueAtTime(.001,at);
      gain.gain.exponentialRampToValueAtTime(.075,at+.012);
      gain.gain.exponentialRampToValueAtTime(.001,at+.2);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);osc.stop(at+.21);
    });
  } catch {}
}
function updateAudio(){
  const label=state.sound?'关闭音效':'开启音效';
  $('audio').setAttribute('aria-label',label);
  $('audio').title=label;
  $('audio').setAttribute('aria-pressed',String(state.sound));
  $('audio').innerHTML=symbol(state.sound?'sound':'mute');
}
function updateCount(){
  const count=mistakes().length;
  $('missCount').textContent=count;
  $('missCount').classList.toggle('some',count>0);
}
function drawImage(p){
  const image=$('mon');
  const [x,y,right,bottom]=p.box;
  const max=Math.max(right-x,bottom-y);
  image.parentElement.style.setProperty('--aspect',String(max/(bottom-y)));
  image.style.width=63000/max+'%';
  image.style.transform='translate('+(-(x+right)/12.6)+'%,'+(-(y+bottom)/12.6)+'%)';
  if (image.dataset.id!==String(p.id)) {
    image.dataset.id=String(p.id);
    image.hidden=true;
    $('imageFail').hidden=true;
    image.src=p.src;
  }
  image.alt=round().result?p.name:'待辨认的宝可梦';
  const next=round().order[round().pos+1];
  if (next && !DEX[next].src.startsWith('data:')) {
    preloaded=new Image();
    preloaded.fetchPriority='low';
    preloaded.src=DEX[next].src;
  }
}
$('mon').onload=()=>{ $('mon').hidden=false; $('imageFail').hidden=true; };
$('mon').onerror=()=>{ $('mon').hidden=true; $('imageFail').hidden=false; };
$('imageFail').onclick=()=>{ $('mon').src=current().src; };

function render() {
  const r=round(), p=current(), length=r.order.length;
  const taken=r.pos+Number(!!r.result);
  $('modes').hidden=isReview();
  $('reviewBar').hidden=!isReview();
  document.querySelectorAll('[data-mode]').forEach(btn=>btn.setAttribute('aria-pressed',String(state.mode===btn.dataset.mode)));
  $('streak').textContent=r.streak;
  $('streak').parentElement.title='本轮连续答对 '+r.streak+' 题';
  const rate=r.correct===taken ? 100 : Math.min(99,Math.round(100*r.correct/taken));
  $('accuracy').textContent=taken ? rate+'%' : '—';
  $('accuracy').parentElement.title='本轮答对 '+r.correct+' / '+taken+' 题';
  $('num').textContent=r.pos+1;
  $('total').textContent=length;
  $('fill').style.width=(100*taken/length)+'%';
  $('fill').parentElement.setAttribute('aria-valuemax',length);
  $('fill').parentElement.setAttribute('aria-valuenow',taken);
  $('quiz').hidden=!!r.result;
  $('feedback').hidden=!r.result||r.complete;
  $('summary').hidden=!r.complete;
  $('reset').hidden=isReview()||r.complete;
  document.querySelector('.shortcut').hidden=r.complete;
  $('answer').setCustomValidity('');
  updateCount();
  drawImage(p);
  if (r.complete) {
    $('summary').querySelector('h2').textContent=isReview()?'复习完成！':'本轮完成！';
    $('score').textContent='共 '+length+' 题，答对 '+r.correct+' 题，最高连对 '+r.best+' 题。';
    $('again').hidden=isReview()&&!mistakes().length;
    $('again').innerHTML=(isReview()?'再练剩余错题':'再练一轮')+symbol('restart-icon');
    $('endReview').hidden=!isReview()&&!mistakes().length;
    $('endReview').textContent=isReview()?'返回原练习':'复习错题（'+mistakes().length+'）';
    $('status').textContent=$('score').textContent;
  } else if (r.result) {
    showAnswer(r,p);
  } else {
    $('clue').hidden=!r.hint;
    $('clue').textContent=r.hint?p.name[0]+' '+'○ '.repeat(p.name.length-1):'';
    $('hint').querySelector('span').textContent=r.hint?'收起提示':'给点提示';
    $('hint').setAttribute('aria-pressed',String(r.hint));
    $('status').textContent='第 '+(r.pos+1)+' 题。'+(r.hint?'首字是'+p.name[0]+'，共'+p.name.length+'个字。':'');
  }
  save();
}
const typeColor={一般:'#e8e5dd',火:'#ffd3bd',超能力:'#ffd2e5',岩石:'#e9dfb9',格斗:'#f5c6b8',钢:'#dae1ee',虫:'#d9eca6',草:'#c8efbd',毒:'#e9cdf1',水:'#bde7ff',冰:'#ceeff2',龙:'#cbcdff',地面:'#f5ddba',恶:'#d9cfca',电:'#ffed9d',妖精:'#ffd6e9',幽灵:'#ddd1ff',飞行:'#d4e3ff'};
function showAnswer(r,p) {
  const {ok,revealed,removed}=r.result;
  const verdict=ok?'答对了！':revealed?'正确答案':'答错了，记住它吧';
  $('verdict').classList.toggle('missed',!ok);
  $('verdict').innerHTML=symbol(ok?'check':revealed?'eye':'close')+verdict;
  $('solution').textContent=p.name;
  $('detail').textContent=padded(p.id)+' · '+generation(p.id)+'　';
  for(const type of TYPES[p.id]){
    const el=document.createElement('span');
    el.style.background=typeColor[type];
    el.textContent=type;
    $('detail').appendChild(el);
  }
  $('note').textContent=ok?(removed?'已从错题本移除':r.hint?'下次试试不用提示':'已连续答对 '+r.streak+' 题'):
    (state.errors[p.id]?'已记入错题本':'已从错题本移除');
  $('next').querySelector('span').textContent=r.pos===r.order.length-1?'查看本轮成绩':'下一题';
  $('status').textContent=verdict+' '+p.name+'。'+$('note').textContent;
}
function submit(revealed=false) {
  const r=round();
  if (r.result || r.complete || composing) return;
  const guess=normalize($('answer').value);
  if (!revealed && !guess) {
    $('answer').setCustomValidity('请先输入名字，或点「查看答案」。');
    $('answer').reportValidity();return;
  }
  const p=current();
  const ok=!revealed&&guess===normalize(p.name);
  const removed=ok && isReview() && !!state.errors[p.id];
  if (ok){
    r.correct++; r.streak++;
    r.best=Math.max(r.best,r.streak);
    if (removed) delete state.errors[p.id];
  } else {
    r.streak=0;
    state.errors[p.id]=(state.errors[p.id]||0)+1;
  }
  r.result={ok,revealed,removed};
  $('answer').value='';
  sound(ok);
  render();
}
function advance(){
  const r=round();
  if(!r.result||r.complete) return;
  if (r.pos===r.order.length-1) r.complete=true;
  else { r.pos++; r.result=null; r.hint=false; }
  render();
  if(!r.complete && matchMedia('(pointer:fine)').matches) $('answer').focus({preventScroll:true});
}
$('answer').addEventListener('compositionstart',()=>{composing=true;});
$('answer').addEventListener('compositionend',()=>{composing=false;});
$('answer').addEventListener('input',()=>$('answer').setCustomValidity(''));
$('quiz').addEventListener('submit',e=>{e.preventDefault();submit();});
$('reveal').onclick=()=>submit(true);
$('next').onclick=advance;
$('hint').onclick=()=>{round().hint=!round().hint;render();};
$('audio').onclick=()=>{state.sound=!state.sound;updateAudio();save();sound();};
for (const btn of document.querySelectorAll('[data-mode]')) {
  btn.onclick=()=>{if(state.mode!==btn.dataset.mode) switchMode(btn.dataset.mode);};
}
$('leaveReview').onclick=()=>switchMode(state.base);
$('again').onclick=()=>switchMode(state.mode,true);
$('endReview').onclick=()=>isReview()?switchMode(state.base):switchMode('review',true);

const modal=$('modal');
function openModal(title,html='',zoom=false) {
  $('modalTitle').textContent=title;
  $('modalBody').innerHTML=html;
  $('modalActions').replaceChildren();
  modal.classList.toggle('zoom',zoom);
  if(!modal.open) modal.showModal();
  $('modalBody').scrollTop=0;
}
function action(label,onclick,primary=true,id='') {
  const b=document.createElement('button');
  b.className=primary?'primary':'cap';
  if(id) b.id=id;
  b.textContent=label;
  b.onclick=()=>{modal.close();onclick?.();};
  $('modalActions').appendChild(b);
}
$('closeModal').onclick=()=>modal.close();
modal.addEventListener('click',e=>{
  if(e.target!==modal)return;
  const box=modal.getBoundingClientRect();
  if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom) modal.close();
});
$('enlarge').onclick=()=>{
  openModal('查看大图','',true);
  const img=new Image();
  img.src=current().src;
  img.alt=$('mon').alt;
  img.onclick=()=>modal.close();
  $('modalBody').appendChild(img);
};
$('reset').onclick=()=>{
  openModal('重新开始本轮？','<p>将重新打乱当前范围的题目，清空本轮进度、连对和正确率。错题本和其他范围的练习不受影响。</p>');
  action('取消',null,false);
  action('重新开始',()=>switchMode(state.mode,true));
};
$('how').onclick=()=>{
  openModal('练习说明','<h3>看图说名字</h3><p>从第一、第二世代的 251 种宝可梦中随机出题，每轮不重复。输入图鉴里的简体中文名，按回车提交，再按一次进入下一题。</p>'+
   '<h3>想不起来时</h3><p>点「给点提示」看首字和字数。答错或直接查看答案都会计入错题。进入错题复习后，答对就会自动移出错题本。</p>'+
   '<h3>随时接着练</h3><p>三个出题范围分别保存进度。练习记录仅保存在当前浏览器，清除网站数据会重置记录。</p>'+
   '<small>本页为非官方练习工具，练习结果不代表道馆购买资格。名称、属性与图片来自<a href="https://dex.pokemon.cn/play/pokedex" target="_blank" rel="noreferrer">宝可梦官方图鉴</a>。<br>© Pokémon. © Nintendo / Creatures Inc. / GAME FREAK inc.</small>');
  action('知道了');
};
$('mistakes').onclick=()=>{
  const ids=mistakes().sort((a,b)=>state.errors[b]-state.errors[a]||a-b);
  openModal('错题本'+(ids.length?' · '+ids.length:''));
  if(!ids.length){
    $('modalBody').innerHTML='<div class="blank">'+symbol('ball')+'<h3>还没有错题</h3><p>答错或查看答案的宝可梦会收在这里。</p></div>';
    action('继续练习');
    return;
  }
  for(const id of ids){
    const p=DEX[id];
    const row=document.createElement('div');
    row.className='mistake';
    row.innerHTML='<img loading="lazy" alt=""><div><b></b><div class="meta"></div></div>';
    row.querySelector('img').src=p.src;
    row.querySelector('b').textContent=p.name;
    row.querySelector('.meta').textContent=padded(id)+' · '+generation(id);
    const badge=document.createElement('span');
    badge.className='meta';badge.style.marginLeft='auto';
    badge.textContent='错 '+state.errors[id]+' 次';
    row.appendChild(badge);
    $('modalBody').appendChild(row);
  }
  if(isReview()) action('继续复习');
  else action('复习错题（'+ids.length+'）',()=>switchMode('review',true),true,'reviewBtn');
};
document.addEventListener('keydown',e=>{
  if(modal.open||e.isComposing||composing||e.keyCode===229||e.key!=='Enter'||e.altKey||e.metaKey||e.ctrlKey) return;
  if(e.repeat) { e.preventDefault(); return; }
  if(e.target.closest('button')) return;
  e.preventDefault();
  if (round().result) advance();
  else if (e.target===$('answer')) submit();
  else $('answer').focus();
});
updateAudio();
if (!round()) state.rounds.all=newRound('all');
render();
