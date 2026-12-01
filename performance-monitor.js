// Bounded, content-free performance telemetry.
export class PerformanceMonitor {
 constructor({clock=()=>Date.now(),limit=100}={}){this.clock=clock;this.limit=limit;this.reset()}
 reset(){this.sequence=0;this.samples=new Map()}
 observe(metric,value){if(!/^(repositoryExpandMs|repositoryCollapseMs|chatLoadMs|imageLoadMs|httpLatencyMs|cacheUsedKB|preloadUsedKB|cacheHits|cacheMisses|evictionCount|averageFPS|longTaskMs)$/.test(metric)||!Number.isFinite(value)||value<0)return;const s=this.samples.get(metric)||{sum:0,count:0};s.sum+=value;s.count++;this.samples.set(metric,s)}
 snapshot(){const metrics=Object.fromEntries([...this.samples].map(([k,v])=>[k,{...v}]));this.samples.clear();return {sequence:++this.sequence,timestamp:this.clock(),metrics}}
}
export const perf=new PerformanceMonitor();
