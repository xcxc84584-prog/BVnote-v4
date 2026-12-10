import {CORE} from "./linkcore.js?v=0127";
const P=CORE.performance;
// Bounded, content-free performance telemetry.
export class PerformanceMonitor {
 constructor({clock=()=>Date.now()}={}){this.clock=clock;this.reset()}
 reset(){this.sequence=0;this.samples=new Map()}
 observe(metric,value){if(!P.metrics.includes(metric)||!Number.isFinite(value)||value<0)return;const s=this.samples.get(metric)||{sum:0,count:0};if(s.count>=P.maxMetricCount||s.sum+value>P.maxMetricSum)return;s.sum+=value;s.count++;this.samples.set(metric,s)}
 snapshot(){const metrics=Object.fromEntries([...this.samples].map(([k,v])=>[k,{...v}]));this.samples.clear();return {sequence:++this.sequence,timestamp:this.clock(),metrics}}
}
export const perf=new PerformanceMonitor();
