// Existing repository and chat virtualization use the active scroll surface, not the whole window.
export const dockScrollHost=()=>document.querySelector(".awChatScroll[data-mounted]");
export const scrollY=()=>dockScrollHost()?.scrollTop??window.scrollY;
export const scrollHeight=()=>dockScrollHost()?.scrollHeight??document.documentElement.scrollHeight;
export const viewportHeight=()=>dockScrollHost()?.clientHeight??(window.visualViewport?.height||window.innerHeight);
export const viewportTop=()=>dockScrollHost()?.getBoundingClientRect().top??0;
export const viewportBottom=()=>dockScrollHost()?.getBoundingClientRect().bottom??(window.visualViewport?.height||window.innerHeight);
export function scrollTo(y){const host=dockScrollHost();if(host)host.scrollTop=y;else window.scrollTo(0,y)}
export function scrollBy(y){scrollTo(scrollY()+y)}
