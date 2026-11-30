import express from 'express';
import {issueBatch,pendingBatches,supplierBatches} from './wholesale-batches.js';
import {walletEntry} from './wallet-checkout.js';
import { hashPassword } from './password-security.js';
import { randomUUID } from 'node:crypto';
import { permissionsFor, tenantDirectory, platformAdmin } from './tenant-access.js';
import { resolveCommunityConfiguration } from '../../frontend/public/tenant-service-policy.js';
import { serviceScope, serviceEnabled } from './service-scope.js';
import { inkoloTenantId, legacyTraderTenantId, traderCommunityId, traderAliases, serviceStorageTenant } from './trader-community-hierarchy.js';

const fail = (status, message) => { throw Object.assign(Error(message), { status }); };
const text = (value, max, required = true) => {
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) fail(400, 'Enter valid text fields.');
  return value.trim();
};
const weekdays=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const localDate=now=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Johannesburg',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const openToday=(data,now)=>!!data.orderDays?.includes(new Intl.DateTimeFormat('en-US',{timeZone:'Africa/Johannesburg',weekday:'short'}).format(now));
const integer = (value, min, max) => { if (!Number.isSafeInteger(value) || value < min || value > max) fail(400, 'Enter a valid whole number.'); return value; };
const actor = (state, id) => { const user = state.users.find(u => String(u.id) === String(id)); if (user?.status !== 'active') fail(403, 'Active account required.'); return user; };
const manages = (state, user, tenantId) => permissionsFor(state, user, tenantId).includes('users.manage') ||
  (tenantId === legacyTraderTenantId && traderAliases(state).length > 0 && user?.status === 'active' &&
    (permissionsFor(state, user, inkoloTenantId).includes('users.manage') || (state.tenantStaff || []).some(a => a.userId === String(user.id) && a.tenantId === legacyTraderTenantId && a.status === 'active' && a.permissions?.includes('users.manage'))));
const admin = (state, user, tenantId) => { if (!manages(state, user, tenantId)) fail(403, 'Tenant administrator access required.'); };
const store = state => state.wholesalerOrders || { suppliers: [], offers: [], applications: [], orders: [], groups: [], audit: [] };
export const paidWholesaleAccess = (subscriptions, tenantId, communityId, now = new Date(), state = {}, legacyGroup = false) => {
  const aliases = traderAliases(state), trader = tenantId === legacyTraderTenantId && aliases.includes(communityId);
  return subscriptions.some(s => (trader && !legacyGroup ? s.serviceCode === 'wholesale-ordering' : ['marketplace','build-up-balance'].includes(s.serviceCode)) &&
    (trader ? [inkoloTenantId, legacyTraderTenantId].includes(s.tenantId) && aliases.includes(s.communityId) : s.tenantId === tenantId && s.communityId === communityId) &&
    ['cycle','wallet'].includes(s.provider) && s.status === 'active' && s.amountCents > 0 && new Date(s.paidUntil) > now);
};
function memberScope(state, user, communityId) {
  const membership = (state.memberCommunities || []).find(m => String(m.memberId) === String(user.id) && (m.communityId || m.churchId) === communityId);
  if (traderAliases(state).includes(communityId)) {
    if (serviceScope(state,{communityId}).tenantId !== inkoloTenantId || !(state.memberCommunities || []).some(m => String(m.memberId) === String(user.id) && m.tenantId === inkoloTenantId && traderAliases(state).includes(m.communityId || m.churchId))) fail(403,'Join Trader Connect to browse wholesale offers.');
    return legacyTraderTenantId;
  }
  const policy = state.cycleServiceAvailability;
  const config = membership && resolveCommunityConfiguration(membership, policy?.communities, policy?.tenants);
  if (!membership || !tenantDirectory(state).some(t => t.id === membership.tenantId)) fail(403, 'Join this community before browsing wholesalers.');
  // A missing published payment policy must not hide manual browsing from existing members.
  // Once published, explicit tenant/community restrictions remain authoritative.
  const communitySettings = state.communityServicePricing?.[config?.id || communityId];
  const hasOverrides=state.tenantServicePricing?.[membership.tenantId]?.marketplace||communitySettings?.marketplace||state.servicePricing?.marketplace?.enabled===false;
  const enabled=hasOverrides?serviceEnabled(state,serviceScope(state,{communityId}).community,'marketplace'):!policy||config?.serviceCodes?.some(c=>['marketplace','build-up-balance'].includes(c));
  if (!enabled) fail(403, 'Buy and Sell is not enabled for this community.');
  return serviceStorageTenant(state, membership.tenantId, communityId);
}
function find(rows, id) { const row = rows.find(r => r.id === id); if (!row) fail(404, 'Record not found.'); return row; }
function subscriberUnitPrice(offer) {
  return offer.subscriberUnitCents ?? Math.floor(offer.unitPriceCents * (10000 - offer.discountBps) / 10000);
}
export function wholesaleQuote(offer, quantity, groupQuantity = quantity) {
  const subtotalCents = offer.unitPriceCents * quantity;
  const progress = offer.thresholdType === 'quantity' ? groupQuantity : groupQuantity * offer.unitPriceCents;
  const qualified = progress >= offer.threshold;
  const discountCents = qualified ? Math.floor(subtotalCents / 10000) * offer.discountBps + Math.floor((subtotalCents % 10000) * offer.discountBps / 10000) : 0;
  return { subtotalCents, discountCents, totalCents: subtotalCents - discountCents, qualified, progress, threshold: offer.threshold };
}
function pendingGroup(data, offerId, communityId) { return data.orders.filter(o => o.offerId === offerId && o.communityId === communityId && o.mode === 'group' && o.status === 'collecting'); }
function groupView(data, offer, communityId) {
  const closed = data.groups.find(g => g.offerId === offer.id && g.communityId === communityId);
  const rows = closed ? data.orders.filter(o => o.offerId === offer.id && o.communityId === communityId && o.closedAt === closed.closedAt) : pendingGroup(data, offer.id, communityId);
  const quantity = closed?.quantity ?? rows.reduce((n, o) => n + o.quantity, 0);
  return { offerId: offer.id, communityId, quantity, traders: new Set(rows.map(o => o.userId)).size, ...wholesaleQuote(offer, quantity, quantity), closed: data.groups.some(g => g.offerId === offer.id && g.communityId === communityId) };
}
export function wholesaleView(state, userId, tenantId, communityId, subscriptions = [], now = new Date()) {
  const user = actor(state, userId), data = store(state);
  const tenants = tenantDirectory(state).filter(t => manages(state, user, t.id));
  if (traderAliases(state).length && manages(state, user, legacyTraderTenantId)) tenants.push({ id: legacyTraderTenantId, name: 'Trader Connect (Inkolo Connect)', communityId: traderCommunityId, parentTenantId: inkoloTenantId });
  const communities = (state.memberCommunities || []).filter(m => String(m.memberId) === String(user.id)).filter(m => {
    try { memberScope(state, user, m.communityId || m.churchId); return true; } catch { return false; }
  }).map(m => ({ id: m.communityId || m.churchId, name: m.communityName || m.churchName || m.communityId, tenantId: m.tenantId }));
  if (!tenantId && !communityId) return { tenants, communities, platformAdmin: platformAdmin(user) };
  const isAdmin = !!tenantId;
  if (isAdmin) admin(state, user, tenantId); else tenantId = memberScope(state, user, communityId);
  const traderShop = tenantId === legacyTraderTenantId && !isAdmin;
  const orderingEnabled = traderShop && serviceEnabled(state,serviceScope(state,{communityId}).community,'wholesale-ordering');
  const discountEligible = isAdmin || ((!traderShop || orderingEnabled) && paidWholesaleAccess(subscriptions, tenantId, communityId, now, state));
  const suppliers = data.suppliers.filter(s => s.tenantId === tenantId && (isAdmin || s.active));
  const supplierIds = new Set(suppliers.map(s=>s.id));
  const offers = data.offers.filter(o => supplierIds.has(o.supplierId) && (!traderShop || new Date(o.closesAt)>now)).map(o => traderShop ? {...o,subscriberUnitCents:subscriberUnitPrice(o)} : discountEligible ? o : {...o, discountBps: 0});
  const orders = data.orders.filter(o => o.tenantId === tenantId && (isAdmin || (o.userId === String(user.id) && o.communityId === communityId)));
  const applications = data.applications.filter(a => a.tenantId === tenantId && (isAdmin || a.userId === String(user.id)));
  const scopes = isAdmin ? (state.importedCommunities || []).filter(c => c.tenantId === tenantId).map(c => c.platformCommunityId || c.id) : [communityId];
  const batchView=isAdmin&&tenantId===legacyTraderTenantId?{batches:data.batches||[],pendingBatches:pendingBatches(orders)}:{};
  const pickups=new Map((data.batches||[]).map(b=>[b.id,b.pickup]));
  return { ...batchView, orderDays:data.orderDays||[],orderingOpen:openToday(data,now), admin: isAdmin, traderShop, memberId: isAdmin ? undefined : String(user.id), monthlyFeeCents: orderingEnabled ? state.servicePricing['wholesale-ordering'].amountCents : null, discountEligible, tenantId, suppliers, offers, applications, orders:orders.map(o=>({...o,pickup:pickups.get(o.batchId)})), groups: traderShop ? [] : offers.flatMap(o => scopes.map(c => groupView(data, o, c))), fulfilment: 'manual' };
}
function mySupplier(state,userId) {
  const id=actor(state,userId).wholesaleSupplierId;
  const supplier=id && store(state).suppliers.find(s=>s.id===id && s.active && s.tenantId===legacyTraderTenantId);
  if (!supplier) fail(403,'No active supplier catalogue is assigned to this login.');
  return supplier;
}
function loginTarget(state,userId,id) {
  const supplier=find(store(state).suppliers,id);
  admin(state,actor(state,userId),supplier.tenantId);
  if(supplier.tenantId!==legacyTraderTenantId || !supplier.active) fail(400,'Choose an active Trader Connect supplier.');
  if(state.users.some(u=>u.wholesaleSupplierId===id)) fail(409,'This supplier already has a login.');
  return supplier;
}
function phone(value){return String(value||'').replace(/\D/g,'').replace(/^27(\d{9})$/,'0$1');}
function createSupplierLogin(state,userId,body,passwordHash){
  const supplier=loginTarget(state,userId,body.supplierId), telephoneNumber=phone(body.telephoneNumber);
  if(!/^0\d{9}$/.test(telephoneNumber)) fail(400,'Enter a valid South African telephone number.');
  if(state.users.some(u=>phone(u.telephoneNumber)===telephoneNumber)) fail(409,'This telephone number already has a login.');
  const id=state.users.reduce((max,u)=>Math.max(max,Number(u.id)||0),0)+1;
  state.users.push({id,telephoneNumber,passwordHash,firstName:supplier.name,lastName:'Supplier',roles:['Member'],status:'active',wholesaleSupplierId:supplier.id});
  (state.profiles??=[]).push({userId:id,telephoneNumber});
  store(state).audit.push({id:randomUUID(),action:'supplier-login',recordId:supplier.id,actorId:String(userId),at:new Date().toISOString()});
  return {created:true};
}
export function wholesaleCommand(state, userId, action, body, now = new Date(), subscriptionsByUser = {}) {
  const user = actor(state, userId);
  const data = state.wholesalerOrders ??= { suppliers: [], offers: [], applications: [], orders: [], groups: [], audit: [] };
  const stamp = now.toISOString(); let result;
  if (action === 'supplier') {
    admin(state, user, body.tenantId);
    const existing = body.id ? find(data.suppliers, body.id) : null;
    if (existing && existing.tenantId !== body.tenantId) fail(403, 'Wrong tenant.');
    if (existing && body.revision !== existing.revision) fail(409, 'Supplier changed. Refresh before saving.');
    if (typeof body.active !== 'boolean') fail(400, 'Choose supplier availability.');
    const name = text(body.name, 120), contact = text(body.contact, 200, false);
    result = { id: existing?.id || randomUUID(), tenantId: body.tenantId, name, contact, active: body.active, fulfilment: 'manual', revision: (existing?.revision || 0) + 1 };
    if (existing) Object.assign(existing, result); else data.suppliers.push(result);
  } else if (action === 'offer' || action === 'my-product') {
    const supplier = action==='my-product' ? mySupplier(state,userId) : find(data.suppliers, body.supplierId);
    if(action==='offer') admin(state,user,supplier.tenantId);
    else {
      if(body.supplierId && body.supplierId!==supplier.id) fail(403,'Wrong supplier.');
      integer(body.subscriberUnitCents,0,integer(body.unitPriceCents,1,100000000)-1);
      body={...body,thresholdType:'quantity',threshold:1,discountBps:1};
    }
    const existing = body.id ? find(data.offers, body.id) : null;
    if (existing && existing.supplierId !== supplier.id) fail(403, 'Wrong supplier.');
    if (existing && body.revision !== existing.revision) fail(409,'Product changed. Refresh before saving.');
    // Trader stock orders retain their own product, unit and price snapshot. Older group offers do not.
    if (existing && data.orders.some(o => o.offerId === existing.id && !(action==='my-product' && o.mode==='individual' && Number.isSafeInteger(o.subscriberUnitCents)))) fail(409,'This offer has historical orders without fixed unit prices. Create a new offer.');
    if (!['quantity', 'value'].includes(body.thresholdType)) fail(400, 'Choose quantity or order value.');
    const closesAt = new Date(body.closesAt);
    if (!Number.isFinite(closesAt.getTime()) || closesAt <= now) fail(400, 'Choose a future closing date.');
    result = { id: existing?.id || randomUUID(), supplierId: supplier.id, tenantId: supplier.tenantId, product: text(body.product, 160), unit: text(body.unit, 60), unitPriceCents: integer(body.unitPriceCents, 1, 100000000), discountBps: integer(body.discountBps, 1, 10000), thresholdType: body.thresholdType, threshold: integer(body.threshold, 1, body.thresholdType === 'quantity' ? 1000000 : 10000000000), closesAt: closesAt.toISOString(), revision: (existing?.revision || 0) + 1 };
    if (supplier.tenantId === legacyTraderTenantId && body.subscriberUnitCents != null) result.subscriberUnitCents = integer(body.subscriberUnitCents, 0, result.unitPriceCents - 1);
    if (existing) Object.assign(existing, result); else data.offers.push(result);
  } else if (action === 'apply') {
    const tenantId = memberScope(state, user, body.communityId), supplier = find(data.suppliers, body.supplierId);
    if (!supplier.active || supplier.tenantId !== tenantId) fail(403, 'Supplier unavailable in this tenant.');
    const old = data.applications.find(a => a.supplierId === supplier.id && a.userId === String(user.id));
    if (old) return old;
    result = { id: randomUUID(), supplierId: supplier.id, tenantId, userId: String(user.id), businessName: text(body.businessName, 160), status: 'pending', supplierReference: '', createdAt: stamp };
    data.applications.push(result);
  } else if (action === 'review') {
    result = find(data.applications, body.id); admin(state, user, result.tenantId);
    if (result.status !== 'pending') fail(409, 'Application already reviewed.');
    if (!['approved', 'rejected'].includes(body.status)) fail(400, 'Choose approved or rejected.');
    const reference = text(body.supplierReference || '', 160, body.status === 'approved');
    Object.assign(result, { status: body.status, supplierReference: reference, reviewedAt: stamp });
  } else if (action === 'order') {
    const tenantId = memberScope(state, user, body.communityId), offer = find(data.offers, body.offerId), supplier = find(data.suppliers, offer.supplierId);
    if (offer.tenantId !== tenantId || !supplier.active) fail(403, 'Offer unavailable in this tenant.');
    const quantity = integer(body.quantity, 1, 1000000), requestId = text(body.requestId, 80);
    if (!/^[a-zA-Z0-9-]{16,80}$/.test(requestId) || !['individual','group'].includes(body.mode)) fail(400, 'Invalid order request.');
    const old = data.orders.find(o => o.userId === String(user.id) && o.requestId === requestId);
    if (old) {
      if (old.offerId !== offer.id || old.communityId !== body.communityId || old.quantity !== quantity || old.mode !== body.mode) fail(409, 'Order request already used with different details.');
      return old;
    }
    const traderShop = tenantId === legacyTraderTenantId && traderAliases(state).includes(body.communityId);
    if (traderShop) {
      if (!serviceEnabled(state,serviceScope(state,{communityId:body.communityId}).community,'wholesale-ordering') || !paidWholesaleAccess(subscriptionsByUser[String(user.id)] || [],tenantId,body.communityId,now,state)) fail(403,'An active paid Wholesale Ordering subscription is required.');
      if(!openToday(data,now))fail(409,'Wholesale ordering is closed today (South African time).');
      if (body.offerRevision !== offer.revision) fail(409,'Product price changed. Refresh and review before ordering.');
      if (body.mode !== 'individual') fail(400,'Choose an individual stock order.');
    } else if (!data.applications.some(a => a.userId === String(user.id) && a.supplierId === supplier.id && a.status === 'approved')) fail(403, 'An approved supplier account is required.');
    if (new Date(offer.closesAt) <= now) fail(409, 'This offer has closed.');
    if (body.mode === 'group' && data.groups.some(g => g.offerId === offer.id && g.communityId === body.communityId)) fail(409, 'This group has already closed.');
    const groupQuantity = pendingGroup(data, offer.id, body.communityId).reduce((n, o) => n + o.quantity, quantity);
    if (groupQuantity > 1000000) fail(400, 'Group quantity limit reached.');
    result = { id: randomUUID(), requestId, tenantId, communityId: body.communityId, userId: String(user.id), supplierId: supplier.id, supplierName: supplier.name, offerId: offer.id, product: offer.product, unit: offer.unit, unitPriceCents: offer.unitPriceCents, quantity, mode: body.mode, status: body.mode === 'group' ? 'collecting' : 'ready_manual', quote: body.mode === 'individual' ? wholesaleQuote(offer, quantity) : null, supplierReference: '', createdAt: stamp };
    result.discountEligible = paidWholesaleAccess(subscriptionsByUser[String(user.id)] || [], tenantId, body.communityId, now, state);
    if (body.mode === 'individual' && !result.discountEligible) result.quote = wholesaleQuote({...offer, discountBps: 0}, quantity);
    if (traderShop) {
      result.subscriberUnitCents = subscriberUnitPrice(offer);
      const subtotalCents = quantity * offer.unitPriceCents, totalCents = quantity * result.subscriberUnitCents;
      result.quote = {subtotalCents,totalCents,discountCents:subtotalCents-totalCents,qualified:true};
      if(body.walletAmountCents!==totalCents)fail(409,'Review and authorise this wallet order total.');
      if(totalCents)result.walletReceipt=walletEntry(state,user.id,'stock:'+requestId,totalCents,'Wholesale order: '+offer.product,now).reference;
    }
    data.orders.push(result);
  } else if(action==='ordering-days'){
    admin(state,user,legacyTraderTenantId);
    const days=body.days;
    if(!Array.isArray(days)||days.length!==2||new Set(days).size!==2||!days.every(d=>weekdays.includes(d)))fail(400,'Choose two different weekdays.');
    data.orderDays=weekdays.filter(d=>days.includes(d));result={id:legacyTraderTenantId,days:data.orderDays};
  } else if(action==='schedule-pickup'||action==='pickup-ready'){
    const supplier=mySupplier(state,userId);
    const batch=body.batchId?find(data.batches||[],body.batchId):action==='schedule-pickup'?issueBatch(state,supplier,body.revision,stamp):null;
    if(!batch||batch.supplierId!==supplier.id)fail(403,'Not your bulk order.');
    if(action==='schedule-pickup'){
      const date=body.date,place=text(body.place,240);
      if(batch.pickup?.date===date&&batch.pickup.place===place)return batch.pickup;
      if(batch.pickup)fail(409,'Pickup already scheduled.');
      if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<localDate(now)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)fail(400,'Choose a valid pickup date today or later.');
      batch.pickup={date,place};
    }else{
      if(!batch.pickup||batch.pickup.date>localDate(now))fail(409,'Pickup date has not arrived.');
      if(batch.pickup.readyAt)return batch.pickup;
      batch.pickup.readyAt=stamp;
    }
    result={id:batch.id,...batch.pickup};
  } else if(action==='acknowledge-pickup'){
    const order=find(data.orders,body.orderId);
    if(order.userId!==String(user.id)||order.tenantId!==legacyTraderTenantId)fail(403,'Only the ordering trader can acknowledge collection.');
    const batch=find(data.batches||[],order.batchId);
    if(!batch.pickup?.readyAt||!batch.deliveries.some(d=>d.orderId===order.id&&d.memberId===String(user.id)))fail(409,'Order is not ready for pickup.');
    if(body.received!==order.quantity||body.accepted!==true)fail(400,'Confirm the full ordered quantity only after collecting it.');
    if(order.traderReceipt)return order.traderReceipt;
    result=order.traderReceipt={id:order.id,received:order.quantity,by:String(user.id),at:stamp};
  } else if(action==='settle-invoice'||action==='confirm-delivery'){
    admin(state,user,legacyTraderTenantId);
    const batch=find(data.batches||[],body.batchId);
    const supplier=find(data.suppliers,batch.supplierId);
    if(supplier.tenantId!==legacyTraderTenantId)fail(403,'Wrong invoice scope.');
    const by=String(user.id);
    if(action==='settle-invoice'){
      const reference=text(body.reference,120);
      if(/[\x00-\x1f\x7f]/.test(reference))fail(400,'Invalid payment reference.');
      if(batch.settlement){
        if(batch.settlement.reference!==reference)fail(409,'Invoice already settled with a different reference.');
        return batch.settlement;
      }
      result=batch.settlement={id:batch.id,reference,recordedBy:by,recordedAt:stamp,amountCents:batch.totalCents};
    }else{
      const line=batch.deliveries.find(d=>d.orderId===body.orderId);
      if(!line)fail(404,'Delivery line not found on this invoice.');
      const order=find(data.orders,line.orderId);
      if(order.batchId!==batch.id||order.userId!==line.memberId||order.supplierId!==supplier.id||order.tenantId!==supplier.tenantId||!['submitted_manual','fulfilled'].includes(order.status))fail(409,'Order does not match this delivery.');
      const received=integer(body.received,0,line.quantity),prior=line.confirmation?.received??null;
      if(received===prior)return line.confirmation;
      if(body.previousReceived!==prior||received<(prior??0))fail(409,'Delivery changed. Refresh and review the quantities.');
      result=line.confirmation={id:line.orderId,received,recordedBy:by,recordedAt:stamp};
      Object.assign(order,{receivedQuantity:received,status:received===line.quantity?'fulfilled':'submitted_manual',updatedAt:stamp});
    }
    data.audit.push({id:randomUUID(),actorId:by,action,recordId:result.id,batchId:batch.id,at:stamp,...(action==='confirm-delivery'?{received:result.received}:{})});
    return result;
  } else if(action==='issue-batch'){
    admin(state,user,legacyTraderTenantId);
    const supplier=find(data.suppliers,body.supplierId);
    if(supplier.tenantId!==legacyTraderTenantId)fail(403,'Wrong supplier tenant.');
    const previous=data.batches?.find(b=>b.supplierId===supplier.id&&b.revision===body.revision);if(previous)return previous;
    result=issueBatch(state,supplier,body.revision,stamp);
  } else if (action === 'close-group') {
    const offer = find(data.offers, body.offerId); admin(state, user, offer.tenantId);
    if (data.groups.some(g => g.offerId === offer.id && g.communityId === body.communityId)) fail(409, 'Group already closed.');
    const rows = pendingGroup(data, offer.id, body.communityId), quantity = rows.reduce((n, o) => n + o.quantity, 0);
    if (!rows.length || !wholesaleQuote(offer, quantity).qualified) fail(409, 'The group has not reached the discount threshold.');
    for (const order of rows) {
      const eligible = paidWholesaleAccess(subscriptionsByUser[order.userId] || [], order.tenantId, order.communityId, now, state, true);
      Object.assign(order, { discountEligible: eligible, quote: wholesaleQuote(eligible ? offer : {...offer, discountBps: 0}, order.quantity, quantity), status: 'ready_manual', closedAt: stamp });
    }
    result = { id: randomUUID(), offerId: offer.id, communityId: body.communityId, quantity, closedAt: stamp }; data.groups.push(result);
  } else if (action === 'status') {
    result = find(data.orders, body.id);
    const canManage = manages(state, user, result.tenantId), own = result.userId === String(user.id);
    if (!canManage && !own) fail(403, 'Order access denied.');
    if (!canManage && result.mode === 'group' && result.closedAt) fail(409, 'This group is locked. Contact the tenant administrator to change it.');
    if(result.batchId)fail(409,'Use the invoice delivery list for batched orders.');
    const transitions = { collecting: ['cancelled'], ready_manual: ['submitted_manual','cancelled'], submitted_manual: ['fulfilled','cancelled'] };
    if (!transitions[result.status]?.includes(body.status) || (!canManage && !(body.status === 'cancelled' && ['collecting','ready_manual'].includes(result.status)))) fail(409, 'This order transition is not allowed.');
    if (body.status==='cancelled'&&result.walletReceipt)walletEntry(state,result.userId,'refund:'+result.walletReceipt,result.quote.totalCents,'Wholesale order refund',now,result.walletReceipt);
    if (body.status === 'submitted_manual') result.supplierReference = text(body.supplierReference, 160);
    Object.assign(result, { status: body.status, updatedAt: stamp });
  } else fail(404, 'Unknown action.');
  data.audit.push({ id: randomUUID(), actorId: String(user.id), action, recordId: result.id, at: stamp });
  return result;
}
export function createWholesalerRouter({ requireAuth, readState, updateState, databaseAvailable, paidSubscriptions = async () => [] }) {
  const router = express.Router(); router.use(requireAuth);
  router.use((_req,res,next) => databaseAvailable ? res.status(503).json({ message: 'Wholesaler storage requires the platform document adapter.' }) : next());
  router.get('/mine',(req,res,next)=>{try{const state=readState(),supplier=mySupplier(state,req.auth.sub);res.set('Cache-Control','no-store').json({name:supplier.name,pending:pendingBatches(store(state).orders).find(p=>p.supplierId===supplier.id),batches:supplierBatches(store(state),supplier.id),offers:store(state).offers.filter(o=>o.supplierId===supplier.id).map(o=>({...o,subscriberUnitCents:subscriberUnitPrice(o)}))});}catch(e){next(e);}});
  router.post('/supplier-login',async(req,res,next)=>{try{const body=req.body||{};loginTarget(readState(),req.auth.sub,body.supplierId);const hash=await hashPassword(body.password);res.status(201).json(await updateState(s=>createSupplierLogin(s,req.auth.sub,body,hash)));}catch(e){next(e);}});
  router.post('/my-products',async(req,res,next)=>{try{const rows=req.body?.items;if(!Array.isArray(rows)||!rows.length||rows.length>100)fail(400,'Upload 1 to 100 products at a time.');await updateState(s=>{for(const row of rows)wholesaleCommand(s,req.auth.sub,'my-product',row);});res.json({saved:rows.length});}catch(e){next(e);}});
  router.get('/', async(req,res,next) => { try { res.json(wholesaleView(readState(),req.auth.sub,req.query.tenantId,req.query.communityId,await paidSubscriptions(req.auth.sub))); } catch(e) { next(e); } });
  router.post('/:action', async(req,res,next) => { try {
    const body = req.body || {}, subscriptions = {};
    const ids = new Set([String(req.auth.sub)]);
    if (req.params.action === 'close-group') {
      const state = readState(), offer = find(store(state).offers, body.offerId);
      admin(state, actor(state, req.auth.sub), offer.tenantId);
      for (const order of pendingGroup(store(state), body.offerId, body.communityId)) ids.add(order.userId);
    }
    if (['order','close-group'].includes(req.params.action)) for (const id of ids) subscriptions[id] = await paidSubscriptions(id);
    res.json(await updateState(state => wholesaleCommand(state,req.auth.sub,req.params.action,body,new Date(),subscriptions)));
  } catch(e) { next(e); } });
  router.use((error,_req,res,next) => error.status ? res.status(error.status).json({message:error.message}) : next(error));
  return router;
}
