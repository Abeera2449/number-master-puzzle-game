const $ = id => document.getElementById(id);
const themes = ['neon','ocean','sunset','emerald','purple'];
const themeNames = ['DARK NEON','OCEAN BLUE','SUNSET ORANGE','EMERALD','CYBER PURPLE'];
const storageKey = 'nm_progress_50_v1';
function read(key,fallback){try{const v=localStorage.getItem(key);return v===null?fallback:JSON.parse(v);}catch{return fallback;}}
function validLevel(n){return Number.isInteger(n)&&n>=1&&n<=TOTAL_LEVELS;}
function cleanCompleted(v){return Array.isArray(v)?[...new Set(v.filter(validLevel))]:[];}
const saved=read(storageKey,null);
let completed=cleanCompleted(saved?.completed??read('nm_completed',[]));
let themeIndex=Number(saved?.themeIndex??read('nm_theme',0));
if(!Number.isInteger(themeIndex)||themeIndex<0)themeIndex=0;
themeIndex%=themes.length;
const firstIncomplete=()=>Array.from({length:TOTAL_LEVELS},(_,i)=>i+1).find(n=>!completed.includes(n));
let resumeLevel=validLevel(saved?.resumeLevel)?saved.resumeLevel:(firstIncomplete()??TOTAL_LEVELS);
let checkpoint=saved?.checkpoint??null;
let level=resumeLevel,size=3,board=[],labels=[],locked=[],mode='',moves=0,movesLeft=0,secondsLeft=0,timerId=null,ended=true;
let puzzle=null,loading=false,busy=false,generation=0;
const flask=document.body.dataset.engine==='flask';
async function api(action,payload){
  if(!flask)return action==='new'?PuzzleEngine.newGame(payload.level):PuzzleEngine[action](payload);
  const response=await fetch(action==='new'?`/api/new?level=${payload.level}`:`/api/${action}`,action==='new'?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const data=await response.json();
  if(action==='new'&&!response.ok)throw new Error('Unable to load puzzle.');
  return data;
}
function persist(){
  try{localStorage.setItem(storageKey,JSON.stringify({completed,themeIndex,resumeLevel,checkpoint}));}
  catch{$('saveNote').textContent='Browser storage unavailable. Progress cannot be saved.';}
}
function saveActive(){
  if(!puzzle||ended||loading)return;
  resumeLevel=level;
  checkpoint={puzzle:{...puzzle,board:board.slice()},moves,movesLeft,secondsLeft};
  persist();
}
function validCheckpoint(c,n){
  if(!c||!c.puzzle||c.puzzle.level!==n)return false;
  const p=c.puzzle,def=PUZZLE_LEVELS[n-1],total=def.size*def.size;
  return p.size===def.size&&p.mode===def.mode&&Array.isArray(p.labels)&&JSON.stringify(p.labels)===JSON.stringify(def.labels)&&
    Array.isArray(p.board)&&p.board.length===total&&p.board.every(v=>Number.isInteger(v)&&v>=0&&v<total)&&new Set(p.board).size===total&&
    !PuzzleEngine.solved(p.board)&&Array.isArray(p.locked)&&p.locked.every(i=>Number.isInteger(i)&&i>=0&&i<total-1&&p.board[i]===i+1)&&
    Number.isInteger(c.moves)&&c.moves>=0&&Number.isInteger(c.movesLeft)&&c.movesLeft>0&&c.moves+c.movesLeft===p.move_limit&&
    Number.isInteger(c.secondsLeft)&&c.secondsLeft>0&&c.secondsLeft<=p.time_limit;
}
function fmtTime(s){return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');}
function stageName(n){return n<=20?'BEGINNER STAGE':n<=40?'CHALLENGE STAGE':'EXPERT STAGE';}
function setTheme(){document.body.dataset.theme=themes[themeIndex];$('themeName').textContent=themeNames[themeIndex]+' THEME';}
function renderLevels(){
  $('levelGrid').innerHTML='';
  for(let n=1;n<=TOTAL_LEVELS;n++){
    const b=document.createElement('button');
    b.className='level-btn'+(n===level?' active':'')+(completed.includes(n)?' done':'');
    b.type='button';b.disabled=false;b.textContent=n;b.title=completed.includes(n)?`Level ${n} completed`:`Play level ${n}`;
    b.addEventListener('click',()=>loadLevel(n));$('levelGrid').appendChild(b);
  }
  $('progressFill').style.width=(completed.length/TOTAL_LEVELS*100)+'%';
  $('progressText').textContent=`${completed.length} of ${TOTAL_LEVELS} levels completed · All levels open`;
}
function stopTimer(){if(timerId!==null){clearInterval(timerId);timerId=null;}}
function startTimer(){
  stopTimer();$('timer').textContent=fmtTime(secondsLeft);
  timerId=setInterval(()=>{if(ended||loading||document.hidden)return;secondsLeft=Math.max(0,secondsLeft-1);$('timer').textContent=fmtTime(secondsLeft);if(secondsLeft===0)finishGame('time');else saveActive();},1000);
}
function renderBoard(){
  const el=$('board');el.style.gridTemplateColumns=`repeat(${size},1fr)`;el.innerHTML='';
  board.forEach((tile,index)=>{
    const b=document.createElement('button');
    const isLocked=locked.includes(index),isCorrect=tile!==0&&tile===index+1;
    b.className='tile'+(tile===0?' empty':'')+(isCorrect?' correct':'')+(isLocked?' locked':'');
    b.textContent=tile===0?'':labels[tile-1];b.disabled=tile===0||isLocked||ended||loading;
    b.setAttribute('aria-label',tile===0?'Empty space':`${labels[tile-1]}${isLocked?', locked':''}`);
    if(isLocked){const icon=document.createElement('span');icon.className='lock-icon';icon.textContent='🔒';b.appendChild(icon);}
    b.addEventListener('click',()=>moveTile(index));el.appendChild(b);
  });
}
function renderShapeKey(names){
  const key=$('shapeKey');key.classList.toggle('hidden',mode!=='shapes');key.textContent='';
  if(mode==='shapes'){const title=document.createElement('b');title.textContent='Shape guide: ';key.appendChild(title);key.appendChild(document.createTextNode(labels.map((symbol,i)=>`${symbol} = ${names[i]}`).join(' · ')));}
}
function updateControls(){ $('hintBtn').disabled=ended||loading||busy;$('retryBtn').disabled=loading; }
async function loadLevel(n,restore=false){
  if(!validLevel(n))return;
  const id=++generation;stopTimer();loading=true;ended=true;busy=false;level=n;
  $('winModal').classList.add('hidden');$('failModal').classList.add('hidden');
  $('status').textContent='LOADING';$('levelTitle').textContent='Level '+level;$('stageLabel').textContent=stageName(level);
  $('message').textContent='Loading puzzle…';renderLevels();renderBoard();updateControls();
  const c=restore&&validCheckpoint(checkpoint,n)?checkpoint:null;
  try{
    const data=c?c.puzzle:await api('new',{level:n});
    if(id!==generation)return;
    puzzle=data;size=data.size;mode=data.mode;board=data.board.slice();labels=data.labels;locked=data.locked;
    moves=c?c.moves:0;movesLeft=c?c.movesLeft:data.move_limit;secondsLeft=c?c.secondsLeft:data.time_limit;
    loading=false;ended=false;
    $('status').textContent='IN PROGRESS';$('modeTitle').textContent=data.mode_title;$('objective').textContent=data.objective;
    $('boardSize').textContent=`${size} × ${size}`;$('movesLeft').textContent=movesLeft;
    $('message').textContent=c?'Welcome back! Your saved puzzle has been restored.':'Move a tile beside the empty square. Green tiles are already in their target positions.';
    $('howTo').textContent=mode==='shapes'?'Arrange each shape in the target sequence shown in the shape guide. Locked tiles cannot move.':'Move only a tile next to the empty space. Arrange every tile in the target order described above. Locked tiles cannot move.';
    renderShapeKey(data.shape_names);renderBoard();renderLevels();setTheme();startTimer();updateControls();saveActive();
  }catch(error){if(id!==generation)return;loading=false;ended=true;$('status').textContent='LOAD ERROR';$('message').textContent='Could not load the puzzle. Use Retry or select another level.';updateControls();}
}
async function moveTile(index){
  if(ended||loading||busy||board[index]===0||locked.includes(index))return;
  const id=generation;busy=true;updateControls();
  try{
    const data=await api('move',{board,size,index,locked});
    if(id!==generation||ended)return;
    if(!data.ok){$('message').textContent=data.message||'That move is not allowed.';return;}
    board=data.board;moves++;movesLeft--;$('movesLeft').textContent=movesLeft;renderBoard();
    if(data.won)winLevel();else if(movesLeft<=0)finishGame('moves');else saveActive();
  }catch{if(id===generation&&!ended)$('message').textContent='Move failed. Please try again.';}
  finally{if(id===generation){busy=false;updateControls();}}
}
function winLevel(){
  ended=true;stopTimer();$('status').textContent='COMPLETED';
  if(!completed.includes(level))completed.push(level);
  themeIndex=(themeIndex+1)%themes.length;setTheme();
  const allDone=completed.length===TOTAL_LEVELS;
  resumeLevel=allDone?level:(level<TOTAL_LEVELS?level+1:firstIncomplete());checkpoint=null;persist();
  const score=Math.max(0,1000-moves*8-(puzzle.time_limit-secondsLeft)*2);
  $('winText').textContent=`Level ${level} cleared in ${moves} moves. Remaining time: ${fmtTime(secondsLeft)}. Score: ${score} points.`;
  $('nextBtn').disabled=allDone;$('nextBtn').textContent=allDone?'All levels complete!':level===TOTAL_LEVELS?'Next unfinished level →':'Next level →';
  $('winModal').classList.remove('hidden');renderBoard();renderLevels();updateControls();
}
function finishGame(reason){
  if(ended)return;ended=true;stopTimer();$('status').textContent='GAME OVER';renderBoard();updateControls();
  resumeLevel=level;checkpoint=null;persist();
  $('failTitle').textContent=reason==='time'?"Time's Up!":'Out of Moves!';
  $('failText').textContent=reason==='time'?'The countdown reached zero. Retry this level and plan your moves carefully.':'You used all available moves. Retry the level to try again.';
  $('failModal').classList.remove('hidden');
}
async function hint(){
  if(ended||loading||busy)return;const id=generation;busy=true;updateControls();
  try{
    const data=await api('hint',{board,size,locked,labels});
    if(id!==generation||ended)return;
    if(data.ok){const tile=$('board').children[data.index];tile.classList.add('hint-flash');$('message').textContent=`Hint: try moving tile ${data.label}.`;setTimeout(()=>tile.classList.remove('hint-flash'),1000);}
    else $('message').textContent='No hint is available right now.';
  }catch{if(id===generation&&!ended)$('message').textContent='Hint unavailable. Please try again.';}
  finally{if(id===generation){busy=false;updateControls();}}
}
$('retryBtn').addEventListener('click',()=>loadLevel(level));
$('hintBtn').addEventListener('click',hint);
$('winReplay').addEventListener('click',()=>loadLevel(level));
$('failRetry').addEventListener('click',()=>loadLevel(level));
$('winClose').addEventListener('click',()=>$('winModal').classList.add('hidden'));
$('failClose').addEventListener('click',()=>$('failModal').classList.add('hidden'));
$('nextBtn').addEventListener('click',()=>{if(completed.length<TOTAL_LEVELS)loadLevel(resumeLevel);});
window.addEventListener('pagehide',saveActive);
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveActive();});
setTheme();renderLevels();loadLevel(resumeLevel,true);
