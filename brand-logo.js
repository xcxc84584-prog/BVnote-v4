// Canonical Cluster Portal V2 geometry and animation. Generated HTML/CSS and
// the standalone SVG are checked by the release script.
const facets=[
 "M100 12L176.2 56L150.2 71L100 42Z",
 "M176.2 56V144L150.2 129V71Z",
 "M176.2 144L100 188V158L150.2 129Z",
 "M100 188L23.8 144L49.8 129L100 158Z",
 "M23.8 144V56L49.8 71V129Z",
 "M23.8 56L100 12V42L49.8 71Z"
];
const perimeter="M100 12L176.2 56V144L100 188L23.8 144V56Z";
export const portalCSS=`
.portal-mark{--portal-bg:var(--bg,#181818);--portal-primary:var(--border,#a1a1a1);--portal-highlight:var(--text,#ffffff);display:inline-block;vertical-align:middle;flex:none;stroke:none;fill:none}
.portal-mark.portal-inline[width="32"]{width:32px;height:32px;stroke:none}
.portal-mark.portal-inline[width="80"]{width:80px;height:80px;stroke:none}
.portal-mark .portal-bg{fill:var(--portal-bg);stroke:none}
.portal-mark .portal-facets{stroke:var(--portal-bg);stroke-width:1.2;stroke-linejoin:round}
.portal-mark .portal-primary{fill:var(--portal-primary)}
.portal-mark .portal-highlight{fill:var(--portal-highlight)}
.portal-mark .portal-stop-primary{stop-color:var(--portal-primary)}
.portal-mark .portal-stop-highlight{stop-color:var(--portal-highlight)}
.portal-mark .portal-index{fill:none;stroke:var(--portal-primary);stroke-linejoin:round}
.portal-mark .portal-core{animation:portal-breathe 5s ease-in-out infinite}
.portal-mark .portal-energy{fill:none;stroke:var(--portal-highlight);stroke-width:2.4;stroke-linecap:round;stroke-dasharray:24 504;opacity:0}
.portal-mark[data-portal-mode="boot"] .portal-facet>path,.portal-mark[data-portal-mode="loading"] .portal-facet>path{animation:portal-activate .6s ease-out backwards;animation-delay:var(--portal-delay)}
.portal-mark[data-portal-mode="loading"] .portal-energy{opacity:.95;animation:portal-flow 2.8s linear infinite}
.portal-mark[data-portal-mode="loading"] .portal-index-inner{stroke:var(--portal-highlight)}
.portal-mark[data-portal-mode="loading"] .portal-facet[data-pending]{opacity:.42}
.portal-mark[data-portal-mode="loading"] .portal-facet:not([data-pending]){opacity:1}
@keyframes portal-breathe{0%,100%{opacity:1}50%{opacity:.72}}
@keyframes portal-activate{from{opacity:.15}to{opacity:1}}
@keyframes portal-flow{from{stroke-dashoffset:0}to{stroke-dashoffset:-528}}
@media(prefers-reduced-motion:reduce){.portal-mark .portal-core,.portal-mark[data-portal-mode] .portal-facet>path,.portal-mark[data-portal-mode] .portal-energy{animation:none}.portal-mark .portal-core{opacity:1}}
`.trim();
export function portalContent(id){
 const gradient=(suffix,a,b)=>`<linearGradient id="${id}-${suffix}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" class="portal-stop-${a}"/><stop offset="1" class="portal-stop-${b}"/></linearGradient>`;
 return `<defs>${gradient("top","highlight","primary")}${gradient("bottom","primary","highlight")}</defs><rect class="portal-bg" width="200" height="200" rx="26"/><g class="portal-facets">${facets.map((d,i)=>`<g class="portal-facet" style="--portal-delay:${i*100}ms"><path d="${d}" ${i===0||i===3?`fill="url(#${id}-${i===0?"top":"bottom"})"`:'class="portal-primary"'}${i===2?' opacity=".83"':i===5?' opacity=".8"':""}/></g>`).join("")}</g><path class="portal-index" d="M100 49L144.2 74.5V125.5L100 151L55.8 125.5V74.5Z" opacity=".55" stroke-width="1"/><path class="portal-index portal-index-inner" d="M100 65L130.3 82.5V117.5L100 135L69.7 117.5V82.5Z" stroke-width="1.8"/><g class="portal-core"><path class="portal-highlight" d="M100 77L123 100L100 123L77 100Z"/><path class="portal-primary" d="M100 77L123 100H100Z" opacity=".6"/><path class="portal-primary" d="M77 100L100 123V100Z" opacity=".45"/></g><path class="portal-energy" d="${perimeter}" pathLength="528"/>`;
}
export function portalMarkup(id,{className="",mode="idle",label=false,size}={}){
 return `<svg xmlns="http://www.w3.org/2000/svg" class="${className?className+" ":""}portal-mark" data-portal-logo="${id}" data-portal-mode="${mode}" viewBox="0 0 200 200"${size?` width="${size}" height="${size}"`:""} ${label?'role="img" aria-label="Cluster Note"':'aria-hidden="true"'} focusable="false">${portalContent(id)}</svg>`;
}
let sequence=0;
export function createBrandLogo(className,mode="idle"){
 const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
 svg.setAttribute("class",className+" portal-mark");
 svg.setAttribute("viewBox","0 0 200 200");
 svg.setAttribute("aria-hidden","true");
 svg.setAttribute("focusable","false");
 const id="portal-live-"+ ++sequence;
 svg.setAttribute("data-portal-logo",id);
 svg.setAttribute("data-portal-mode",mode);
 svg.innerHTML=portalContent(id);
 return svg;
}
// The same committed work units that feed the native progress element drive
// facet activation. Null means indeterminate; animation never fabricates progress.
export function setBrandProgress(svg,value,max=100){
 if(!svg)return;
 const ratio=Number.isFinite(value)&&Number.isFinite(max)&&max>0?Math.max(0,Math.min(1,value/max)):null;
 const mode=ratio===1?"idle":"loading";
 if(svg.dataset.portalMode!==mode)svg.dataset.portalMode=mode;
 const done=ratio===null?6:Math.floor(ratio*6);
 svg.querySelectorAll(".portal-facet").forEach((facet,i)=>facet.toggleAttribute("data-pending",i>=done));
}
export function standalonePortal(colors={}){
 const valid=(value,fallback)=>typeof value==="string"&&/^(?:#[0-9a-f]{6}|rgb\(\d{1,3},\d{1,3},\d{1,3}\))$/i.test(value)?value:fallback;
 const bg=valid(colors.bg,"#181818"),primary=valid(colors.border,"#a1a1a1"),highlight=valid(colors.text,"#ffffff");
 return portalMarkup("portal-asset",{size:200,label:true}).replace(">",` style="--bg:${bg};--border:${primary};--text:${highlight}"><style>${portalCSS}</style>`);
}
export function updateBrandFavicon(colors,doc=globalThis.document){
 const link=doc?.querySelector?.('link[rel~="icon"]');
 if(!link?.setAttribute||!link.getAttribute)return;
 const src="data:image/svg+xml,"+encodeURIComponent(standalonePortal(colors));
 if(link.getAttribute("href")!==src)link.setAttribute("href",src);
}
