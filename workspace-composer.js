// Measure actual wrapped text rather than counting characters.
export function resizeComposer(input){
 if(!input.clientWidth)return;
 const style=getComputedStyle(input),border=(parseFloat(style.borderTopWidth)||0)+(parseFloat(style.borderBottomWidth)||0);
 input.style.overflowY="hidden";
 input.style.height="0px";
 const needed=input.scrollHeight+border;
 input.style.height=needed+"px";
 input.style.overflowY=input.scrollHeight>input.clientHeight+1?"auto":"hidden";
}
