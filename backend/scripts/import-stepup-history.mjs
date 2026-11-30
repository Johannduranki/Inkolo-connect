import {readFile,writeFile} from 'node:fs/promises';
import mysql from 'mysql2/promise';
import {digest,prepareHistory} from '../src/stepup-history.js';
import {readSqlDocument} from '../src/mysql-platform-store.js';
import {importHistory} from '../src/mysql-stepup-history.js';
const [snapshotFile,configFile,mode]=process.argv.slice(2);
if(!snapshotFile||!configFile||!['--check','--apply'].includes(mode))throw Error('Usage: import-stepup-history.mjs PRIVATE_SNAPSHOT LOCAL_CONFIG --check|--apply');
const config=JSON.parse(await readFile(configFile,'utf8'));
if(!['127.0.0.1','localhost'].includes(config.DB_HOST))throw Error('Only a local database is allowed');
const connection=await mysql.createConnection({host:config.DB_HOST,port:Number(config.DB_PORT),user:config.DB_USER,password:config.DB_PASSWORD,database:config.DB_NAME,multipleStatements:false});
try{
 const bytes=await readFile(snapshotFile),snapshot=JSON.parse(bytes),before=await readSqlDocument(connection);
 const history=prepareHistory(snapshot,before.state.users);
 let result={dryRun:true};
 if(mode==='--apply'){
  await writeFile(snapshotFile+'.platform-before-'+Date.now()+'.private.json',JSON.stringify(before),{flag:'wx',mode:0o600});
  const schema=await readFile(new URL('../database/025_stepup_history.sql',import.meta.url),'utf8');
  for(const statement of schema.split(';').filter(s=>s.trim()))await connection.query(statement);
  result=await importHistory(connection,history,digest(bytes));
  const after=await readSqlDocument(connection);
  if(before.sha256!==after.sha256)throw Error('Platform changed during import; inspect concurrent activity. No platform write was performed by this importer.');
 }
 console.log(JSON.stringify({...result,sourceDate:history.sourceDate,records:history.records.length,members:history.members.length,linked:history.members.filter(m=>m.currentUserId).length,withHistory:history.members.filter(m=>m.summary.hasHistory).length,orphanRecords:history.orphanRecords,collectionsEnabled:false}));
}finally{await connection.end();}
