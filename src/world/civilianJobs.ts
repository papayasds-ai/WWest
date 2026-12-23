import { WILLOW_RANCH } from './landscape';

export const civilianJobs = [
  { name:'Hay delivery', cargo:'a load of hay', destination:'Willow Ranch', x:WILLOW_RANCH.x, z:WILLOW_RANCH.z, pay:45 },
  { name:'County parcels', cargo:'the parcel sack', destination:'Cinderwash Post Office', x:-50, z:-66, pay:65 },
  { name:'Lodge supplies', cargo:'the lodge supplies', destination:'Willowwater Lodge', x:-35, z:-111, pay:85 },
] as const;

export type StableProgress = { owned: string[]; equipped: string; job: number | null };
