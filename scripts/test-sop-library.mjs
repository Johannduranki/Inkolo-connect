import {readFileSync,existsSync,mkdtempSync,writeFileSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const destination=process.argv[2]||'D:/Duranki Platform Information';
const manifest=JSON.parse(readFileSync(join(destination,'sop-manifest.json'),'utf8'));
for(const file of Object.keys(manifest)){
 const html=readFileSync(join(destination,file),'utf8');
 assert.ok(!/DRAFT: operation inventory|DRAFT dashboard guide|DRAFT operation checklist|awaiting detailed walkthrough/.test(html),file+': unfinished placeholder');
 if(file.startsWith('Dashboards/')||file.includes('/Operations/')){
  assert.ok(html.includes('<h2>Procedure</h2><ol>'),file+': missing ordered procedure');
  assert.ok(html.includes('Verification status'),file+': missing evidence scope');
 }
 for(const match of html.matchAll(/href="([^"]+)"/g)){const link=match[1].replaceAll('&amp;','&');assert.ok(existsSync(resolve(destination,dirname(file),link)),file+': broken link '+link);}
}
const temp=mkdtempSync(join(tmpdir(),'duranki-sop-check-'));
const run=(...args)=>execFileSync(process.execPath,['scripts/publish-sops.mjs',temp,...args],{stdio:'pipe'});
run();run('--check');
const file=join(temp,'Services','Identity and access','SOP.html'),original=readFileSync(file,'utf8');
writeFileSync(file,original+'manual note');
assert.throws(()=>run(),/Preserving untracked or manually edited file/);
assert.ok(readFileSync(file,'utf8').endsWith('manual note'));
writeFileSync(file,original);
const metadata=JSON.parse(readFileSync(join(temp,'sop-manifest.json'),'utf8'));
const {createHash}=await import('node:crypto');
const older=original.replace('Source','Prior source')+'\nprevious generated version';
writeFileSync(file,older);metadata['Services/Identity and access/SOP.html']=createHash('sha256').update(older).digest('hex');
writeFileSync(join(temp,'sop-manifest.json'),JSON.stringify(metadata));
run();run('--check');
const history=join(temp,'_History',readdirSync(join(temp,'_History'))[0],'Services','Identity and access','SOP.html');
assert.equal(readFileSync(history,'utf8'),older);
console.log('Verified '+Object.keys(manifest).length+' pages and local links; unchanged reruns, manual-edit refusal and history preservation passed in an isolated temporary folder.');

