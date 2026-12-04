export const memberCapabilities: Record<string,{native?:string;issue?:string;detail?:string;route?:string}>;
export function catalogueCapability(code:string,mode?:string):typeof memberCapabilities[string];
export function reconcileMemberCatalogue(existing:any[],rows:any[],loaded?:boolean,context?:any):any[];
export function enabledMemberService(service:any,configuration:any):boolean;
export function scopedMemberCatalogue(services:any[],configuration:any,configuredOnly?:boolean):any[];
export function programmeContext(data:any,communityId:any):any;
export function canonicalMemberCode(code:string):string;
