// Shared menu contract for fullscreen and the workspace dock. Data mutations
// remain in study-map / study-store, never in this navigation model.
export const nodeType=n=>!n?null:n.kind==="attachment"?"attachment":n.parent?"chat":"root";
export const multiPages=new Set(["multi","multiActions","multiMove"]);
export const selectionPages=new Set(["pick","single","node","create","manage","structure","nodeFiles","multi","multiActions","multiMove"]);
export function mapTools(page,type){
 switch(page){
 case "main":return ["studyCanvasSettings","studyNodeActions","studyMapFiles"];
 case "canvas":return ["studyToolbarBack","studyFit","studyArrange","studyGrid","studyCurve"];
 case "files":return ["studyToolbarBack","studyMapImport","studyMapExport"];
 case "pick":return ["studyToolbarBack","studySingleSelect","studyMultiSelect"]; 
 case "single":return ["studyToolbarBack","studyPickNode"];
 case "multi":return ["studyToolbarBack","studySelectAll","studySelectDescendants","studyMultiActions"]; 
 case "multiActions":return ["studyToolbarBack","studyBatchMove","studyBatchDelete","studyClearSelection"]; 
 case "multiMove":return ["studyToolbarBack","studyDragNode"];
 case "node":return ["studyToolbarBack","studyCreateGroup","studyManageGroup","studyStructureGroup",...(type==="attachment"?["studyFileGroup"]:[])];
 case "create":return ["studyToolbarBack","studyChild","studyAttachment",...(type==="chat"?["studyPeer"]:[])];
 case "manage":return ["studyToolbarBack","studyRename",...(type!=="attachment"?["studyCopy"]:[]),...(type!=="root"?["studyDelete"]:[])];
 case "structure":return ["studyToolbarBack","studyMove","studyLink"];
 case "nodeFiles":return ["studyToolbarBack","ws_view","ws_download","studyAddFiles"];
 case "move":return ["studyToolbarBack","studyDragNode"];
 case "link":return ["studyToolbarBack","studyTarget"];
 default:return [];
 }
}
export const toolbarBack=page=>({main:null,canvas:"main",files:"main",pick:"main",single:"pick",multi:"pick",multiActions:"multi",multiMove:"multiActions",node:"pick",create:"node",manage:"node",structure:"node",nodeFiles:"node",move:"structure",link:"structure"})[page]??null;
export const fileTools=editable=>["studyToolbarBack","ws_view",...(editable?["ws_edit"]:[]),"studyRename","studyFileDetails","ws_download"];
