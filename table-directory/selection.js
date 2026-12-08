// Selection stores only IDs/ranks, or an all-selected flag and exception IDs.
export class TableSelection {
 constructor(){this.clear()}
 clear(){this.all=false;this.picks=new Map()}
 has(id){return this.all?!this.picks.has(id):this.picks.has(id)}
 count(total){return this.all?Math.max(0,total-this.picks.size):this.picks.size}
 toggleAll(total){const enable=this.count(total)!==total;this.clear();this.all=enable}
 toggle(id,rank,mode){
  if(mode==="move"&&!this.picks.has(id)&&this.picks.size){const {from,count}=this.block();if(rank!==from-1&&rank!==from+count)return false}
  if(mode==="move"&&this.picks.has(id)&&this.picks.size>1){const {from,count}=this.block();if(rank!==from&&rank!==from+count-1)return false}
  if(this.picks.has(id))this.picks.delete(id);else this.picks.set(id,rank);return true
 }
 block(){const entries=[...this.picks].sort((a,b)=>a[1]-b[1]);const from=entries[0]?.[1]??-1;return {from,count:entries.length,ids:entries.map(x=>x[0]),contiguous:entries.every((x,i)=>x[1]===from+i)}}
 payload(){return {all:this.all,ids:[...this.picks.keys()]}}
 afterMove(ids,to){this.clear();ids.forEach((id,i)=>this.picks.set(id,to+i))}
}
