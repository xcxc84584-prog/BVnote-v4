// Fenwick tree over measured row heights: prefix sums and offset lookup in O(log n).
export class HeightTree{
 constructor(values){this.values=Float64Array.from(values);this.bit=new Float64Array(values.length+1);this.total=0;this.revision=0;this.step=1;while(this.step*2<=values.length)this.step*=2;for(let i=0;i<values.length;i++){this.total+=values[i];this.bit[i+1]+=values[i];const p=i+1+((i+1)&-(i+1));if(p<this.bit.length)this.bit[p]+=this.bit[i+1]}}
 get length(){return this.values.length}
 prefix(n){if(n>=this.length)return this.total;let s=0;for(let i=Math.min(this.length,Math.max(0,n));i>0;i-=i&-i)s+=this.bit[i];return s}
 set(i,v){if(i<0||i>=this.length||!Number.isFinite(v)||v<=0)return;const d=v-this.values[i];if(!d)return;this.revision++;this.values[i]=v;this.total+=d;for(let j=i+1;j<this.bit.length;j+=j&-j)this.bit[j]+=d}
 at(y){if(!this.length)return 0;let i=0,s=0,step=this.step;for(;step;step=Math.floor(step/2)){const n=i+step;if(n<=this.length&&s+this.bit[n]<=y){i=n;s+=this.bit[n]}}return Math.min(i,this.length-1)}
 range(y,height,overscan){return this.length?[this.at(Math.max(0,y-overscan)),Math.min(this.length,this.at(y+height+overscan)+1)]:[0,0]}
}

// Positions of consecutive visible rows require one prefix query, then linear accumulation.
export function* visibleOffsets(tree,lo,hi){let top=tree.prefix(lo);for(let i=lo;i<hi;i++){yield [i,top];top+=tree.values[i]}}

// A render is only necessary when the viewport range or its measurements change.
export function rangeChanged(previous,tree,lo,hi){return !previous||previous.tree!==tree||previous.revision!==tree.revision||previous.lo!==lo||previous.hi!==hi}
// Fixed-priority FIFO dispatch; each job's dynamic priority is sampled once.
export function planReads(queue,active,limit,reserve){const buckets=[[],[],[],[]],stale=[],start=[],wait=[];for(const job of queue){const rank=job.priority();if(rank<0)stale.push(job);else buckets[Math.min(3,rank)].push(job)}for(let rank=3;rank>=0;rank--)for(const job of buckets[rank]){if(active<limit+(rank>=2?reserve:0)){start.push(job);active++}else wait.push(job)}return {stale,start,wait}}

// Keep short conversations containing expandable PS records in normal flow.
export function usePsFlowLayout(rows,{mode,batchMode,maxRows}){return mode==="chat"&&!batchMode&&rows.length<=maxRows&&rows.some(r=>r.psRecord?.type==="powershell")}
