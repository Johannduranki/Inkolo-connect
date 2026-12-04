import {funeralState,person} from './funeral.js';
import {churchFuneralCatalogue,churchCatalogueId} from '../../src/funeral-catalogue.js';
export function churchState(){
 const state=funeralState();
 state.users=[{id:'member',status:'active',firstName:'Synthetic',lastName:'Member'}];
 state.profiles=[{userId:'member',dateOfBirth:'1990-01-01'}];
 state.funeralCoverCatalogues={[churchCatalogueId]:churchFuneralCatalogue()};
 state.funeralCoverAssignments={'community-test':churchCatalogueId};
 return state;
}
export function churchApplication(type='family'){
 return {communityId:'community-test',catalogueId:churchCatalogueId,revision:0,planId:'church-'+type+'-20000',member:{},spouse:null,children:[],accepted:true,
 applicant:{telephoneNumber:'0990000101',address:'1 Test Street',city:'Test City'},
 beneficiary:{firstName:'Synthetic',lastName:'Beneficiary',relationship:'Sibling',contactNumber:'0990000102',idNumber:syntheticId('2001-02-03')}};
}
export function syntheticId(date){
 const prefix=date.replaceAll('-','').slice(2)+'500008';
 for(let i=0;i<10;i++){const id=prefix+i;let sum=0;for(let j=0;j<13;j++){let n=Number(id[j]);if(j%2){n*=2;if(n>9)n-=9;}sum+=n;}if(sum%10===0)return id;}
}
export const child=()=>({...person(),dateOfBirth:(new Date().getUTCFullYear()-10)+'-01-01'});
