export const limits=Object.freeze({min:.15,max:5,step:.01,tap:6,width:132,height:46,gapX:158,gapY:100,margin:32,wheelDelay:180,wheelFactor:.002,samples:600,folder:"cluster-study",file:"study-map.json",version:1});
export const words={
 studyHome:["返回首頁","Back to home","Retour à l’accueil","ホームに戻る","Volver al inicio","होम पर लौटें"],
 studyBack:["返回心智圖","Back to map","Retour à la carte","マップに戻る","Volver al mapa","नक्शे पर लौटें"],
 studyToList:["返回學習倉庫","Back to study repositories","Retour aux dépôts d’étude","学習リポジトリに戻る","Volver a los repositorios de estudio","अध्ययन रिपॉज़िटरी पर लौटें"],
 study:["討論學習區","Study & Discussion","Étude et discussion","学習・ディスカッション","Estudio y debate","अध्ययन और चर्चा"],
 studyList:["學習倉庫","Study repositories","Dépôts d’étude","学習リポジトリ","Repositorios de estudio","अध्ययन रिपॉज़िटरी"],
 studyEdit:["操作模式","Edit mode","Mode édition","編集モード","Modo de edición","संपादन मोड"],
 studyFit:["適應畫布","Fit to view","Ajuster à la vue","全体を表示","Ajustar a la vista","पूरा नक्शा"],
 studyZoom:["縮放倍率","Zoom","Zoom","倍率","Zoom","ज़ूम"],
 studyArrange:["自動排列","Auto arrange","Disposition auto","自動整列","Ordenar","स्वतः सजाएँ"],
 studyUndo:["復原排列","Undo layout","Annuler la disposition","整列を元に戻す","Deshacer diseño","लेआउट पूर्ववत करें"],
 studyGrid:["背景格點","Grid","Grille","グリッド","Cuadrícula","ग्रिड"],
 studyStyle:["MAP 外觀","Map style","Style de carte","マップ表示","Estilo de mapa","नक्शे की शैली"],
 studyCurve:["曲線連接","Curved lines","Courbes","曲線","Curvas","घुमावदार रेखाएँ"],
 studyChild:["建立子節點","Add child","Ajouter un enfant","子ノードを作成","Añadir hijo","चाइल्ड जोड़ें"],
 studyPeer:["建立同級節點","Add sibling","Ajouter au même niveau","同階層に追加","Añadir al mismo nivel","समान स्तर पर जोड़ें"],
 studyRename:["重新命名","Rename","Renommer","名前を変更","Renombrar","नाम बदलें"],
 studyMove:["移動節點","Move node","Déplacer","移動","Mover","नोड खिसकाएँ"],
 studyCopy:["複製節點（空聊天室）","Copy with empty chat","Copier sans messages","空のチャットに複製","Copiar sin mensajes","खाली चैट के साथ कॉपी करें"],
 studyLink:["建立／移除關聯","Toggle link","Ajouter ou retirer un lien","関連付けを切替","Alternar enlace","लिंक जोड़ें या हटाएँ"],
 studyTarget:["點選另一個節點","Select another node","Sélectionnez un autre nœud","別のノードを選択","Selecciona otro nodo","दूसरा नोड चुनें"],
 studyDelete:["刪除節點","Delete node","Supprimer le nœud","ノードを削除","Eliminar nodo","नोड हटाएँ"],
 studyWarn:["刪除此聊天室與全部文件？子節點將移至上一層。","Delete this chat and files? Children move up one level.","Supprimer ce chat et ses fichiers ? Les enfants remontent d’un niveau.","チャットとファイルを削除しますか？子は一階層上に移ります。","¿Eliminar chat y archivos? Los hijos suben un nivel.","चैट और फ़ाइलें हटाएँ? चाइल्ड एक स्तर ऊपर जाएँगे।"],
 studyNodes:["節點","Nodes","Nœuds","ノード","Nodos","नोड"],
 studyPair:["快速配對","Quick pairing","Association rapide","クイックペアリング","Vinculación rápida","त्वरित पेयरिंग"],
 studyPrevious:["原配對","Previous pairing","Association précédente","現在のペア","Vinculación anterior","पिछला मिलान"],
 studyNone:["尚未配對","Unpaired","Non associé","未設定","Sin vincular","अनपेयर"],
 studyRetry:["重試","Retry","Réessayer","再試行","Reintentar","पुनः प्रयास"],
 studyOffline:["請先連接 Local Agent","Connect Local Agent first","Connectez Local Agent","Local Agent に接続してください","Conecta Local Agent","पहले Local Agent जोड़ें"],
 studyConflict:["資料已變更，請重新開啟","Data changed. Reopen to refresh.","Données modifiées. Rouvrez la carte.","データが変更されました。再度開いてください。","Datos modificados. Vuelve a abrir.","डेटा बदला है। फिर खोलें।"]
};
export function zoomAt(v,[x,y],[nx,ny],factor){
 const s=Math.min(limits.max,Math.max(limits.min,v.s*factor));
 v.x=nx-(x-v.x)*s/v.s;
 v.y=ny-(y-v.y)*s/v.s;
 v.s=s;
}
export function reconcile(rows,data){
 const old=new Map(data.nodes?.map(n=>[n.id,n])),root=rows[0].id;
 const nodes=rows.map(({id},i)=>{
  const n=old.get(id);
  return {id,parent:i?n?.parent||root:null,x:Number.isFinite(n?.x)?n.x:i*limits.gapX,y:Number.isFinite(n?.y)?n.y:i?limits.gapY:0};
 });
 const index=new Map(nodes.map(n=>[n.id,n])),valid=new Set([root]);
 for(const node of nodes){
  let n=node;
  const path=new Set();
  while(!valid.has(n.id)){
   path.add(n.id);
   if(!index.has(n.parent)||path.has(n.parent)){n.parent=root;break}
   n=index.get(n.parent);
  }
  for(const id of path)valid.add(id);
 }
 const links=(data.links||[]).filter(([a,b])=>a!==b&&valid.has(a)&&valid.has(b));
 return {version:limits.version,revision:data.revision||0,nodes,links};
}
// Iterative traversal keeps deep trees off the JS call stack.
export function arrange(nodes){
 const children=new Map(nodes.map(n=>[n.id,[]]));
 for(const n of nodes)if(n.parent)children.get(n.parent).push(n);
 const order=[nodes[0]];order[0].y=0;
 for(const n of order)for(const child of children.get(n.id)){child.y=n.y+limits.gapY;order.push(child)}
 let x=0;
 for(const n of order.reverse()){
  const group=children.get(n.id);
  if(group.length)n.x=(group[0].x+group.at(-1).x)/2;
  else {n.x=x;x+=limits.gapX}
 }
}
