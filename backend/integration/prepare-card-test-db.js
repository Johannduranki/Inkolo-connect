import mysql from 'mysql2/promise';
import {readFile} from 'node:fs/promises';
import {integrationDatabaseConfig} from './isolated-stores.js';
const config=integrationDatabaseConfig();
if(config.database!=='duranki_test_cards'||config.port!==13329)throw Error('Dedicated card fixture database required.');
const c=await mysql.createConnection({...config,multipleStatements:true});
try{for(const name of ['022_native_cycle_storage.sql','024_cycle_payment_methods.sql'])await c.query(await readFile(new URL('../database/'+name,import.meta.url),'utf8'));}finally{await c.end();}
