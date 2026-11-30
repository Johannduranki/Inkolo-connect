// Read-only developer catalogue. CSV goes to stdout; no Jira or deployment credentials required.
import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url));
const services=JSON.parse(readFileSync(resolve(root,'docs/services/catalogue.json'),'utf8'));
const byId=new Map(services.map(s=>[s.id,s]));
assert.equal(byId.size,services.length,'Duplicate service ID');
for(const s of services){
  assert.match(s.id,/^[a-z][a-z0-9-]*$/);
  assert.ok(s.entryPoints.length && Object.keys(s.operations).length);
  for(const p of [...s.entryPoints,...s.tests])assert.ok(existsSync(resolve(root,p)),s.id+': missing '+p);
  for(const d of s.dependsOn)assert.ok(byId.has(d)&&d!==s.id,s.id+': invalid dependency '+d);
  for(const v of Object.values(s.operations))assert.ok(v.length && new Set(v).size===v.length);
}
const codes=services.flatMap(s=>s.products);
assert.equal(new Set(codes).size,codes.length,'A product has multiple owners');
const [cmd='list',id]=process.argv.slice(2);
if(id&&!byId.has(id))throw Error('Unknown service: '+id);
if(cmd==='check'){
  const {serviceCatalogue}=await import('../backend/src/service-pricing.js');
  assert.deepEqual(codes.sort(),Object.keys(serviceCatalogue).sort(),'Update ownership when the product catalogue changes');
  console.log(services.length+' engineering services; '+codes.length+' product codes accounted for.');
}else if(cmd==='list'){for(const s of services)console.log(s.id.padEnd(18)+s.name);}
else if(cmd==='show'&&id){console.log(JSON.stringify(byId.get(id),null,2));}
else if(cmd==='jira'){
  const rows=[['Work item ID','Work type','Parent','Summary','Description','Component','Labels']];
  function row(type,parent,title,description,s){
    const n=rows.length;rows.push([n,type,parent,title,description,s.name,'duranki-'+s.id]);return n;
  }
  for(const s of id?[byId.get(id)]:services){
    const epic=row('Epic','',s.name,s.status+' | Entry points: '+s.entryPoints.join(', ')+' | Dependencies: '+(s.dependsOn.join(', ')||'none listed'),s);
    for(const [op,tasks] of Object.entries(s.operations)){
      const story=row('Story',epic,op,'Maintain or deliver this operation. Review existing implementation before estimating. '+s.status,s);
      for(const task of tasks)row('Sub-task',story,task,'Review: '+s.entryPoints.join(', ')+'. Verification: '+(s.tests.join(', ')||'add a focused suite before enabling this capability')+'. Document the operation-specific acceptance case and dependencies before implementation.',s);
    }
  }
  process.stdout.write(rows.map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n');
}else throw Error('Use list, show SERVICE, check, or jira [SERVICE].');
