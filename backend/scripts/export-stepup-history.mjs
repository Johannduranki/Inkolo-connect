import {execFileSync} from 'node:child_process';
import {readFile,writeFile,copyFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {digest,sourceFields,prepareHistory} from '../src/stepup-history.js';

// Only the explicitly isolated, network-disabled source restore may be read.
const [source,destination]=process.argv.slice(2);
if(!source||!destination)throw Error('Usage: export-stepup-history.mjs SOURCE.sql PRIVATE_DIRECTORY');
const container='duranki-stepup-review-20261129';
const info=JSON.parse(execFileSync('docker',['inspect',container],{encoding:'utf8'}))[0];
if(info.HostConfig.NetworkMode!=='none'||info.Mounts.some(m=>m.Type!=='volume'||m.Destination!=='/var/lib/mysql')||Object.keys(info.NetworkSettings.Ports||{}).some(k=>info.NetworkSettings.Ports[k]))throw Error('Source restore must remain isolated');
const bytes=await readFile(source),sourceSha256=digest(bytes);
const restoredHash=execFileSync('docker',['exec',container,'sha256sum','/tmp/core-review.sql'],{encoding:'utf8'}).split(/\s/)[0];
if(restoredHash!==sourceSha256)throw Error('The restored source does not match this backup');
const date=/Dump completed on (\d{4}-\d{2}-\d{2})/.exec(bytes.subarray(-4096).toString())?.[1];
if(!date)throw Error('Backup date missing');
const sql=query=>execFileSync('docker',['exec',container,'mariadb','-uroot','-pisolated-review-only','--batch','--raw','--skip-column-names','core','-e',query],{encoding:'utf8',maxBuffer:256*1024*1024});
const tables={},counts={};
for(const [table,fields] of Object.entries(sourceFields)){
 const pairs=fields.flatMap(field=>["'"+field+"'",'`'+field+'`']).join(',');
 const text=sql('SELECT JSON_OBJECT('+pairs+') FROM `'+table+'` ORDER BY id');
 tables[table]=text.trim()?text.trimEnd().split('\n').map(JSON.parse):[];
 counts[table]=Number(sql('SELECT COUNT(*) FROM `'+table+'`').trim());
}
const snapshot={version:1,sourceSha256,sourceDate:date,counts,tables};
prepareHistory(snapshot);
const target=path.resolve(destination);
await mkdir(target,{recursive:true});
await copyFile(source,path.join(target,'source.sql'),1);
await writeFile(path.join(target,'history.private.json'),JSON.stringify(snapshot),{flag:'wx',mode:0o600});
console.log(JSON.stringify({sourceDate:date,sha256:sourceSha256,counts,exported:true}));
