export const churchCatalogueId='church-funeral-plan';
export function funeralCatalogue(state,community){
  const assignment=state.funeralCoverAssignments?.[community.id]??community.aliases?.map(id=>state.funeralCoverAssignments?.[id]).find(Boolean);
  return assignment?state.funeralCoverCatalogues?.[assignment]:state.funeralCoverConfig;
}
export function churchBenefits(coverAmountCents){return {
  mainMemberCents:coverAmountCents,spouseCents:coverAmountCents,child14To25Cents:coverAmountCents,
  child6To13Cents:coverAmountCents/2,child0To5Cents:coverAmountCents/4,stillbornCents:coverAmountCents/4,
  churchServiceCents:250000,commuterAdultCents:2500000,commuterChildCents:1000000
};}
export function churchFuneralCatalogue(){
  return {revision:0,catalogueId:churchCatalogueId,productCode:churchCatalogueId,name:'The Church Funeral Plan',logoUrl:'',paymentMethod:'cycle',
    source:'THE CHURCH FUNERAL PLAN - Single and Family flyer',administrator:'Infussion Financial Services (Pty) Ltd',underwriter:'African Unity Life Ltd',
    plans:[['single',[5400,6200,7000,7800]],['family',[8600,10200,11800,13400]]].flatMap(([type,prices])=>prices.map((sellingCents,i)=>{
      const coverAmountCents=(20000+i*5000)*100;
      return {id:`church-${type}-${coverAmountCents/100}`,name:`${type==='single'?'Single':'Family'} R${coverAmountCents/100}`,type,maxChildren:type==='family'?3:0,includesSpouse:type==='family',costCents:null,sellingCents,enabled:true,coverAmountCents};
    }))};
}
export function publicFuneralPlan(config,p){
  const result={id:p.id,name:p.name,type:p.type,maxChildren:p.maxChildren,includesSpouse:p.includesSpouse,amountCents:p.sellingCents};
  if(config.productCode===churchCatalogueId)Object.assign(result,{coverAmountCents:p.coverAmountCents,benefits:churchBenefits(p.coverAmountCents),adultMinAge:18,adultMaxAge:80,childMaxAge:20,studentMaxAge:25});
  return result;
}
