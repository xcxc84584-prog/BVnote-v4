// Pure, bounded graph-selection helpers. Never mutate the stored graph.
export function selectDescendants(nodes, selected){
 const children=new Map();
 for(const n of nodes){if(!n.parent)continue;const list=children.get(n.parent)||[];list.push(n.id);children.set(n.parent,list)}
 const known=new Set(nodes.map(n=>n.id));
 const result=new Set([...selected].filter(id=>known.has(id)));
 const queue=[...result];
 // Each valid node is enqueued at most once, even for malformed cyclic graphs.
 for(let i=0;i<queue.length;i++)for(const id of children.get(queue[i])||[]){
  if(!known.has(id)||result.has(id))continue;
  result.add(id);queue.push(id);
 }
 return result;
}
export function translatePositions(nodes,selected,dx,dy){
 if(!Number.isFinite(dx)||!Number.isFinite(dy))throw Error("invalid displacement");
 const ids=new Set(selected),result=new Map();
 for(const n of nodes)if(ids.has(n.id)){
  if(!Number.isFinite(n.x)||!Number.isFinite(n.y))throw Error("invalid position");
  result.set(n.id,{x:n.x+dx,y:n.y+dy});
 }
 return result;
}
