import {CORE} from "../linkcore.js";
const P=CORE.performance;
export const metricNames=new Set(P.metrics);
export function validateReport(r,now=Date.now()){if(!r||typeof r.id!=="string"||! /^[0-9a-f-]{36}$/i.test(r.id)||!Number.isSafeInteger(r.sequence)||r.sequence<1||!Number.isSafeInteger(r.timestamp)||r.timestamp>now+P.futureToleranceMs||r.timestamp<now-P.maxAgeMs||!r.metrics||typeof r.metrics!=="object"||Array.isArray(r.metrics))return null;const metrics={};for(const [k,v] of Object.entries(r.metrics)){if(!metricNames.has(k)||!v||!Number.isFinite(v.sum)||v.sum<0||v.sum>P.maxMetricSum||!Number.isSafeInteger(v.count)||v.count<1||v.count>P.maxMetricCount)return null;metrics[k]={sum:v.sum,count:v.count}}return {id:r.id,sequence:r.sequence,timestamp:r.timestamp,metrics}}
