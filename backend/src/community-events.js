import {randomUUID} from 'node:crypto';
import {memberServiceScope} from './service-scope.js';
import {findMembership} from './community-registration.js';

const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
export function canPublishEvents(state,userId,community) {
  if (!community) return false;
  const user=state.users.find(u=>String(u.id)===String(userId));
  return user?.status==='active' && user.roles?.includes('Community Coordinator') &&
    !!findMembership(state,userId,community) && (state.communityCoordinators||[]).some(g=>
      String(g.userId)===String(userId)&&g.tenantId===community.tenantId&&g.communityId===community.id&&g.status==='active');
}
function scope(state,userId,id){
  if(typeof id!=='string'||!id.trim())fail(400,'Choose a community.');
  if(!state.users.some(u=>String(u.id)===String(userId)&&u.status==='active'))fail(403,'Active membership required.');
  return memberServiceScope(state,userId,id).community;
}
const publicEvent=({id,title,date,venue,details})=>({id,title,date,venue,details});
export function communityEvents(state,userId,id){
  const c=scope(state,userId,id);
  return (state.communityEventPosts||[]).filter(e=>e.tenantId===c.tenantId&&e.communityId===c.id)
    .sort((a,b)=>a.date.localeCompare(b.date)||a.title.localeCompare(b.title)).map(publicEvent);
}
export function publishEvent(state,userId,body){
  const c=scope(state,userId,body?.communityId);
  if(!canPublishEvents(state,userId,c))fail(403,'Community administrator access is required here.');
  const field=(key,max,required=true)=>{
    const v=body[key]??'';
    if(typeof v!=='string'||v.trim().length>max||(required&&!v.trim()))fail(400,'Check the event '+key+'.');
    return v.trim();
  };
  const title=field('title',100),date=field('date',10),venue=field('venue',160),details=field('details',1000,false);
  const instant=Date.parse(date+'T12:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(instant)||new Date(instant).toISOString().slice(0,10)!==date)fail(400,'Choose a valid event date.');
  const event={id:randomUUID(),communityId:c.id,tenantId:c.tenantId,authorId:String(userId),createdAt:new Date().toISOString(),title,date,venue,details};
  (state.communityEventPosts??=[]).push(event);return publicEvent(event);
}
