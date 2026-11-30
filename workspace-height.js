// Fenwick tree over measured row heights: prefix sums and offset lookup in O(log n).
export class HeightTree{
 constructor(values){this.values=Float64Array.from(values);this.bit=new Float64Array(values.length+1);this.total=0;this.step=1;while(this.step*2<=values.length)this.step*=2;for(let i=0;i<values.length;i++){this.total+=values[i];this.bit[i+1]+=values[i];const p=i+1+((i+1)&-(i+1));if(p<this.bit.length)this.bit[p]+=this.bit[i+1]}}
 get length(){return this.values.length}
 prefix(n){if(n>=this.length)return this.total;let s=0;for(let i=Math.min(this.length,Math.max(0,n));i>0;i-=i&-i)s+=this.bit[i];return s}
 set(i,v){if(i<0||i>=this.length||!Number.isFinite(v)||v<=0)return;const d=v-this.values[i];this.values[i]=v;this.total+=d;for(let j=i+1;j<this.bit.length;j+=j&-j)this.bit[j]+=d}
 at(y){if(!this.length)return 0;let i=0,s=0,step=this.step;for(;step;step=Math.floor(step/2)){const n=i+step;if(n<=this.length&&s+this.bit[n]<=y){i=n;s+=this.bit[n]}}return Math.min(i,this.length-1)}
 range(y,height,overscan){return this.length?[this.at(Math.max(0,y-overscan)),Math.min(this.length,this.at(y+height+overscan)+1)]:[0,0]}
}

// Positions of consecutive visible rows require one prefix query, then linear accumulation.
export function* visibleOffsets(tree,lo,hi){let top=tree.prefix(lo);for(let i=lo;i<hi;i++){yield [i,top];top+=tree.values[i]}}
