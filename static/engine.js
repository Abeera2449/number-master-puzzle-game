// Browser implementation of the original Flask puzzle rules (for GitHub Pages).
const TOTAL_LEVELS = 50;
if (PUZZLE_LEVELS.length !== TOTAL_LEVELS) throw new Error("Expected exactly 50 level definitions");
const PuzzleEngine = (() => {
  function neighbors(index, size) {
    const row = Math.floor(index / size), col = index % size;
    return [[-1,0],[1,0],[0,-1],[0,1]].map(([dr,dc])=>[row+dr,col+dc])
      .filter(([r,c])=>r>=0&&r<size&&c>=0&&c<size).map(([r,c])=>r*size+c);
  }
  function connected(size, locked) {
    const allowed = Array.from({length:size*size},(_,i)=>i).filter(i=>!locked.includes(i));
    const seen = new Set([allowed[0]]), queue = [allowed[0]];
    for (let i=0;i<queue.length;i++) for(const n of neighbors(queue[i],size)) {
      if (!locked.includes(n)&&!seen.has(n)){seen.add(n);queue.push(n);}
    }
    return seen.size===allowed.length;
  }
  function chooseLocked(size, level) {
    if (![0,1].includes(level%4)) return [];
    const wanted=level%8===0?2:1;
    const candidates=Array.from({length:size*size-1},(_,i)=>i);
    for(let i=candidates.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[candidates[i],candidates[j]]=[candidates[j],candidates[i]];}
    for(let start=0;start<candidates.length;start++){
      const locked=[];
      for(const c of candidates.slice(start)){
        if(connected(size,[...locked,c]))locked.push(c);
        if(locked.length===wanted)return locked;
      }
    }
    return [];
  }
  const solved = board => board.every((v,i)=>v===(i===board.length-1?0:i+1));
  function newGame(level) {
    const def=PUZZLE_LEVELS[level-1], {size}=def;
    const locked=chooseLocked(size,level);
    const board=Array.from({length:size*size},(_,i)=>(i+1)%(size*size));
    let empty=board.length-1,previous=-1;
    const steps=24+((level-1)%20)*2+size*5;
    for(let i=0;i<steps;i++){
      let choices=neighbors(empty,size).filter(n=>!locked.includes(n)&&n!==previous);
      if(!choices.length)choices=neighbors(empty,size).filter(n=>!locked.includes(n));
      if(!choices.length)break;
      const chosen=choices[Math.floor(Math.random()*choices.length)];
      [board[empty],board[chosen]]=[board[chosen],board[empty]];
      [previous,empty]=[empty,chosen];
    }
    if(solved(board)){
      const chosen=neighbors(empty,size).find(n=>!locked.includes(n));
      [board[empty],board[chosen]]=[board[chosen],board[empty]];
    }
    return {...def,board,locked,move_limit:size*size*5+Math.floor(level/10)*2,time_limit:size*55+90+Math.floor(level/10)*8};
  }
  function move({board,size,index,locked}) {
    if(locked.includes(index)||!neighbors(board.indexOf(0),size).includes(index))return {ok:false,message:'Choose an unlocked tile beside the empty space.'};
    const next=board.slice(),empty=next.indexOf(0);
    [next[empty],next[index]]=[next[index],next[empty]];
    return {ok:true,board:next,won:solved(next)};
  }
  function hint({board,size,locked,labels}){
    const choices=neighbors(board.indexOf(0),size).filter(i=>!locked.includes(i));
    const index=choices.find(i=>board[i]!==i+1)??choices[0];
    return index===undefined?{ok:false}:{ok:true,index,label:labels[board[index]-1]};
  }
  return {newGame,move,hint,neighbors,solved};
})();
