const size=n=>n?.size||0;
const fix=n=>{if(n)n.size=1+size(n.left)+size(n.right);return n};
function merge(a,b){if(!a)return b;if(!b)return a;if(a.priority<b.priority){a.right=merge(a.right,b);return fix(a)}b.left=merge(a,b.left);return fix(b)}
function split(n,k){if(!n)return [null,null];if(size(n.left)>=k){const [a,b]=split(n.left,k);n.left=b;return [a,fix(n)]}const [a,b]=split(n.right,k-size(n.left)-1);n.right=a;return [fix(n),b]}
export class RepositoryTree{
 constructor(rows=[]){this.root=null;this.byId=new Map();for(const r of rows)this.append(r)}
 get length(){return size(this.root)}
 append(row){if(this.byId.has(row.id))throw Error("duplicate");const n={row,left:null,right:null,size:1,priority:Math.random()};this.byId.set(row.id,n);this.root=merge(this.root,n)}
 get(id){return this.byId.get(id)?.row}
 update(row){const n=this.byId.get(row.id);if(!n)throw Error("missing");n.row=row}
 range(start=0,end=this.length){const out=[];function visit(n,base){if(!n||base>=end||base+size(n)<=start)return;const i=base+size(n.left);visit(n.left,base);if(i>=start&&i<end)out.push(n.row);visit(n.right,i+1)}visit(this.root,0);return out}
 move(start,count,to){if(![start,count,to].every(Number.isInteger)||start<0||count<1||start+count>this.length||to<0||to>this.length-count)throw Error("manageContinuous");const [a,rest]=split(this.root,start),[block,b]=split(rest,count),[l,r]=split(merge(a,b),to);this.root=merge(merge(l,block),r)}
 removeAt(i){if(!Number.isInteger(i)||i<0||i>=this.length)throw Error("missing");const [a,rest]=split(this.root,i),[n,b]=split(rest,1);this.root=merge(a,b);this.byId.delete(n.row.id);return n.row}
}
export function viewportRange(total,scroll,height,rowHeight,buffer=3){const start=Math.min(total,Math.max(0,Math.floor(scroll/rowHeight)-buffer));return [start,Math.max(start,Math.min(total,Math.ceil((scroll+height)/rowHeight)+buffer))]}
