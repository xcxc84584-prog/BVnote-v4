// Onboarding belongs to the current home visit and empty-list episode, not storage.
export function createRepoAttention({paint}){
 let dismissed=false,visible=false;
 function dismiss(){dismissed=true;paint(false)}
 function update(next){
  if(!next.visible){visible=false;dismissed=false;paint(false);return}
  if(!visible){visible=true;dismissed=false}
  if(next.loaded&&!next.empty)dismissed=false;
  paint(next.loaded&&next.empty&&next.available&&!dismissed);
 }
 return {update,dismiss};
}
