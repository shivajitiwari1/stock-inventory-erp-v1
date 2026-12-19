import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {backup,sha,hex} from './vault.mjs'
const keyFile='storage/private/recovery.key'
if(!fs.existsSync(keyFile))fs.writeFileSync(keyFile,hex(32),{flag:'wx',mode:0o600})
const source=execFileSync('tar.exe',['-czf','-','--exclude=docs/private','app','lib','database','components','docs','scripts','services','tests','proxy.ts','package.json','package-lock.json','next.config.ts','tsconfig.json','eslint.config.mjs'],{maxBuffer:64*1024*1024})
const key=fs.readFileSync(keyFile,'utf8')
await backup('stock_inventory_erp',null,'storage',{user:process.env.DB_BACKUP_USER,password:process.env.DB_BACKUP_PASSWORD},key,{'checkpoint.tar.gz':{sha:sha(source),bytes:source.length,content:source.toString('base64')}})

