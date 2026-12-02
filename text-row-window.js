// Maintain only visible rows, preserving DOM identity and document order.
export class TextRowWindow {
 constructor(host,{create,update,position}){this.host=host;this.create=create;this.update=update;this.position=position;this.rows=new Map()}
 reconcile(items,origin){let created=0,reused=0,updated=0,removed=0;const keep=new Set(items.map(x=>x.line));for(const [line,entry] of this.rows)if(!keep.has(line)){entry.node.remove();this.rows.delete(line);removed++}let previous=null;for(const item of items){let entry=this.rows.get(item.line);if(!entry){entry={node:this.create(item),value:item.value,parsed:item.parsed,origin};this.position(entry.node,item.line,origin);this.rows.set(item.line,entry);created++}else{reused++;if(entry.value!==item.value||entry.parsed!==item.parsed){this.update(entry.node,item);entry.value=item.value;entry.parsed=item.parsed;updated++}if(entry.origin!==origin){this.position(entry.node,item.line,origin);entry.origin=origin}}const next=previous?previous.nextSibling:this.host.firstChild;if(next!==entry.node)this.host.insertBefore(entry.node,next);previous=entry.node}return {created,reused,updated,removed}}
 clear(){this.rows.clear();this.host.replaceChildren()}
}
