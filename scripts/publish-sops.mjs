import {readFileSync,writeFileSync,mkdirSync,existsSync,lstatSync,readdirSync,copyFileSync} from 'node:fs';
import {resolve,dirname,join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import ts from '../frontend/node_modules/typescript/lib/typescript.js';
import {angularPaths,staticRoutes} from '../frontend/scripts/static-routes.mjs';
const repo=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const destination=resolve(process.argv.slice(2).find(v=>!v.startsWith('--'))||'D:/Duranki Platform Information');
const check=process.argv.includes('--check');
const read=p=>readFileSync(join(repo,p),'utf8');
const catalogue=JSON.parse(read('docs/services/catalogue.json'));
const procedures={...JSON.parse(read('docs/services/sop-procedures.json')),...JSON.parse(read('docs/services/sop-remaining-services.json'))};
const operations=JSON.parse(read('docs/services/sop-operations.json'));
const screens=JSON.parse(read('docs/services/sop-screens.json'));
const evidence=JSON.parse(read('docs/services/sop-verification.json'));
const stamp='2026-11-18';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const slug=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const files=new Map(),index=[];
const list=items=>'<ul>'+items.map(i=>'<li>'+esc(i)+'</li>').join('')+'</ul>';
const steps=items=>'<ol>'+items.map(i=>'<li>'+esc(i)+'</li>').join('')+'</ol>';
function page(path,title,body,status){
 const home=relative(dirname(join(destination,path)),join(destination,'START HERE.html')).replaceAll('\\','/');
 const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><style>body{font:17px/1.6 system-ui;margin:32px auto;max-width:1000px;padding:0 20px;color:#173f49;background:#fff;overflow-wrap:anywhere}h1{font-size:28px}a{color:#087a87}h1,h2{line-height:1.25}li{margin:8px 0}code{overflow-wrap:anywhere}small{color:#53616a}nav{border-bottom:1px solid #c8dadd;padding-bottom:14px}.status{border-left:4px solid #c18b20;padding:10px;background:#faf7eb}@media print{nav{display:none}}</style><nav><a href="'+esc(home)+'">Library index</a></nav><h1>'+esc(title)+'</h1><p class="status">'+esc(status)+'</p><small>Baseline '+stamp+' | Original Duranki local application | Not a production sign-off</small>'+body+'</html>';
 files.set(path,html);index.push({path,title,status});
}
const servicePath=s=>s.id==='grants'?'Trader/Trader Grant Distribution':s.id==='wholesale'?'Trader/Wholesale Ordering':s.id==='learning'?'Trader/Learning and Training':'Services/'+s.name;
function assert(value,message){if(!value)throw Error(message);}
for(const s of catalogue){
 const p=procedures[s.id];assert(p?.steps?.length&&p?.exceptions?.length&&p.role&&p.route,'Missing service procedure: '+s.id);
 for(const source of p.sources||[])assert(existsSync(join(repo,source)),'Missing SOP source: '+source);
 for(const op of Object.keys(s.operations)){
  const sequence=operations[s.id]?.[op];assert(sequence?.length,'Missing operation: '+s.id+' / '+op);
  for(const step of sequence)assert(typeof step==='string'?step.length>10:Number.isInteger(step)&&!!p.steps[step-1],'Invalid procedure step: '+s.id+' / '+op);
 }
}
const common='Confirm your own authenticated account and the intended tenant/community. Obtain the required operational approval before changing real records. Use synthetic fixtures for tests and keep sensitive evidence outside this library.';
const evidenceHtml='<h2>Verification status</h2><p>Procedure reviewed against source; this is not a claim that every UI journey or external provider was exercised.</p><p>'+esc(evidence.summary)+'</p><p>See Governance / Local Verification for exact checks and exclusions.</p>';
for(const s of catalogue){
 const folder=servicePath(s),p=procedures[s.id],status=p.review;
 let body='<h2>Purpose and access</h2><p>'+esc(s.name+'. '+s.status)+'</p><p>'+esc(p?.role||'Use only the role assigned for this service; access and scope must be verified before use.')+'</p>';
 if(p)body+='<p>Local entry: <code>'+esc(p.route)+'</code></p><h2>Procedure</h2>'+steps(p.steps)+'<h2>Exceptions and stop conditions</h2>'+list(p.exceptions);
 else body+='<h2>Before performing this service</h2>'+steps(['Check the stated readiness. Proposed or disconnected capabilities must not be used as live operations.','Ask the service owner to verify the current screen, assigned role and tenant scope.','Use the operation checklist below to complete a synthetic local walkthrough before approving this SOP.'])+'<p>This page does not invent UI instructions for unverified screens.</p>';
 body+='<h2>Operations and sub-operations</h2>'+Object.entries(s.operations).map(([op,sub])=>'<h3>'+esc(op)+'</h3>'+list(sub)).join('');
 body+='<h2>Prerequisites</h2><p>'+esc(common)+'</p><h2>Expected result</h2><p>'+esc(p.result||'The procedure records only its stated outcome; verify the returned status and reference. Do not infer a second payment, provider approval or external settlement.')+'</p>'+evidenceHtml+'<h2>Regression test entry points</h2>'+list(s.tests.length?s.tests:['No focused suite listed in the service catalogue; no automated coverage is claimed.'])+'<h2>Developer source map</h2>'+list([...new Set([...s.entryPoints,...(p.sources||[])])])+'<h2>Dependencies</h2>'+list(s.dependsOn);
 page(folder+'/SOP.html',s.name+' SOP',body,status);
 for(const [op,subs] of Object.entries(s.operations)){
  const link='../SOP.html';
  const sequence=operations[s.id][op].map(step=>typeof step==='string'?step:p.steps[step-1]);
  page(folder+'/Operations/'+slug(op)+'.html',s.name+' - '+op,'<p><a href="'+link+'">Parent service SOP</a></p><h2>Purpose and sub-operations</h2>'+list(subs)+'<h2>Role and prerequisites</h2><p>'+esc(p.role)+'</p><p>'+esc(common)+'</p><p>Entry: <code>'+esc(p.route)+'</code></p><h2>Procedure</h2>'+steps(sequence)+'<h2>Exceptions / escalation</h2>'+list(p.exceptions)+'<h2>Completion check</h2><p>Verify the stated outcome for this operation before proceeding. For unavailable or proposed features, completion means recording the blocker and stopping live use, not performing a fictitious transaction.</p>'+evidenceHtml,p.review);
 }
 for(const product of s.products)page('Product Register/'+product+'.html',product,'<p>Engineering owner: '+esc(s.name)+'</p><p>Readiness: '+esc(s.status)+'</p><p><a href="../'+esc(folder)+'/SOP.html">Open service SOP</a></p>','Product-to-SOP reference; availability is configuration-dependent');
}
const routeSource=read('frontend/src/app/app.routes.ts');
const routes=new Map([...angularPaths(routeSource).map(r=>[r,'frontend/src/app/app.routes.ts']),...Object.entries(staticRoutes).map(([r,f])=>[r,'frontend/public/'+f])]);
for(const f of readdirSync(join(repo,'frontend/public')).filter(f=>f.endsWith('.html')))routes.set('/'+f,'frontend/public/'+f);
for(const s of catalogue)for(const product of s.products)routes.set('/dashboard/services/'+product,['trader-training','grant-distribution'].includes(product)?'frontend/public/trader-training.html':'frontend/public/service-unavailable.html');
routes.set('/dashboard/services/loans','frontend/public/stepup-history.html');
const ast=ts.createSourceFile('routes.ts',routeSource,ts.ScriptTarget.Latest,true),roleMap=new Map();
function visit(n){if(ts.isObjectLiteralExpression(n)){const props=n.properties;const path=props.find(p=>p.name?.getText(ast)==='path');const data=props.find(p=>p.name?.getText(ast)==='data');if(path&&ts.isStringLiteral(path.initializer)&&data)roleMap.set('/'+path.initializer.text,data.initializer.getText(ast));}ts.forEachChild(n,visit);}visit(ast);
for(const [route,src] of routes){
 let headings=[];
 if(src.endsWith('.html')){const html=read(src);headings=[...html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/g)].map(m=>m[1].replace(/<[^>]*>/g,'').trim()).filter(Boolean);}
 const file=src.split('/').at(-1),guide=screens[route]||screens[file]||(file.includes('terms')?screens.terms:null);
 assert(guide,'Screen has no written procedure: '+route);
 for(const id of guide.services)assert(procedures[id],'Unknown screen service: '+id);
 const links=guide.services.map(id=>{const s=catalogue.find(s=>s.id===id);return '<li><a href="../'+esc(servicePath(s))+'/SOP.html">'+esc(s.name)+'</a></li>';}).join('');
 const errors=[...new Set([...guide.exceptions,...guide.services.flatMap(id=>procedures[id].exceptions)])];
 page('Dashboards/'+slug(route)+'.html',guide.title+' - '+route,'<h2>Access and prerequisites</h2><p>Local route: <code>'+esc(route)+'</code></p><p>Role: '+esc(guide.role)+'</p><p>'+esc(common)+'</p>'+(roleMap.has(route)?'<p>Angular route guard: <code>'+esc(roleMap.get(route))+'</code></p>':'')+'<h2>Procedure</h2>'+steps(guide.steps)+'<h2>Expected result</h2><p>'+esc(guide.result)+'</p><h2>Stop conditions and recovery</h2>'+list(errors)+'<h2>Related service procedures</h2><ul>'+links+'</ul>'+evidenceHtml+'<h2>Screen sections found in source</h2>'+list(headings.length?headings:['Dynamic Angular view; use the role-specific procedure above.'])+'<h2>Route source</h2><code>'+esc(src)+'</code>','Source-reviewed screen procedure; production/operator sign-off not implied');
}
page('Governance/Local Verification.html','Local SOP verification','<h2>Review date</h2><p>'+esc(evidence.date)+'</p><p>'+esc(evidence.summary)+'</p><h2>Checks performed</h2>'+list(evidence.checks)+'<h2>Not tested / not changed</h2>'+list(evidence.exclusions),'Evidence scope - do not generalise to untested systems');
page('Governance/Update Process.html','SOP update process','<h2>Required on every functionality change</h2>'+steps(['Read the existing SOP before changing behaviour.','Edit docs/services/sop-procedures.json or sop-remaining-services.json for service procedures, sop-operations.json for operation steps, sop-screens.json for screen procedures, and sop-verification.json for actual evidence. Update catalogue.json for ownership/operations. The publisher rejects missing mappings.','Update the affected procedure, risks, expected result and evidence. Never mark an untested workflow approved.','Run node scripts/publish-sops.mjs followed by node scripts/publish-sops.mjs --check. If D: is unavailable or access is denied, report the unsynchronised changes.','The publisher backs up changed generated pages under _History. Files not owned by its manifest are not replaced. Place personal notes in a separate Notes folder.','Review source changes against the linked tests and screens. Record operational sign-off separately from source review; documentation completeness is not production approval.'])+'<p>This is a required development step, not a scheduled job or background watcher. Developers and other tools must follow it. No deployment automation has been changed.</p>','Maintenance policy');
page('Governance/Privacy and Safety.html','Privacy and safety','<p>No credentials, real account identifiers, ID images, database records, balances, exports or logs belong in this library. Use role names and synthetic examples. Keep actual signed receipts and grant approvals in the authorised operational system, not this documentation folder.</p><p>The library documents the local original application. It does not replace Duranki-separated or certify Johann\'s server. Do not run integration tests against existing databases.</p>','Mandatory controls');
const overview='<p>Written procedures cover all '+catalogue.length+' engineering services, '+catalogue.flatMap(s=>s.products).length+' product references, '+routes.size+' routes/static screens and '+Object.values(operations).reduce((n,ops)=>n+Object.keys(ops).length,0)+' operations in the current catalogue. Proposed, demonstration and disconnected features have stop/escalation procedures, not fabricated live instructions. Source review is separate from browser testing, external integration validation and business approval.</p><p><a href="Governance/Local Verification.html">Read exactly what was tested</a></p><h2>Start with Trader</h2><p><a href="Trader/Trader Grant Distribution/SOP.html">Grant distribution</a> | <a href="Trader/Wholesale Ordering/SOP.html">Wholesale and delivery</a></p><h2>Library</h2>'+index.map(i=>'<p><a href="'+esc(i.path)+'">'+esc(i.title)+'</a><br><small>'+esc(i.status)+'</small></p>').join('');
page('START HERE.html','Duranki Platform Information',overview,'Local documentation library - review status shown on every page');
const hash=s=>createHash('sha256').update(s).digest('hex');
const manifestPath=join(destination,'sop-manifest.json');
const previous=existsSync(manifestPath)?JSON.parse(readFileSync(manifestPath,'utf8')):{};
for(const [p,content] of files){
 const target=join(destination,p);
 if(!target.startsWith(destination+'/')&&!target.startsWith(destination+'\\'))throw Error('Invalid target');
 for(let dir=destination;dir!==dirname(dir);dir=dirname(dir))if(existsSync(dir)&&lstatSync(dir).isSymbolicLink())throw Error('Linked destination is not supported');
 let dir=dirname(target);while(dir.startsWith(destination)){if(existsSync(dir)&&lstatSync(dir).isSymbolicLink())throw Error('Linked subfolder is not supported');if(dir===destination)break;dir=dirname(dir);}
 if(existsSync(target)){if(lstatSync(target).isSymbolicLink())throw Error('Linked file is not supported');const old=readFileSync(target,'utf8');if(old===content)continue;if(!previous[p]||previous[p]!==hash(old))throw Error('Preserving untracked or manually edited file: '+target);}
 if(check)throw Error('SOP out of date: '+p);
}
if(!check){
 const revision=new Date().toISOString().replaceAll(':','-');
 for(const [p,content] of files){const target=join(destination,p);if(existsSync(target)){if(readFileSync(target,'utf8')===content)continue;const backup=join(destination,'_History',revision,p);mkdirSync(dirname(backup),{recursive:true});copyFileSync(target,backup);}mkdirSync(dirname(target),{recursive:true});writeFileSync(target,content,'utf8');}
 mkdirSync(destination,{recursive:true});writeFileSync(manifestPath,JSON.stringify({...previous,...Object.fromEntries([...files].map(([p,c])=>[p,hash(c)]))},null,2));
}
console.log((check?'Verified ':'Published ')+files.size+' pages; '+routes.size+' routes/screens; '+Object.keys(procedures).length+' authored service procedures. Evidence scope is recorded separately.');

