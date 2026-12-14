// Synthetic-only UI harness: no .env loader, database, authentication or private files.
import fs from 'node:fs';
import path from 'node:path';
import {createServer} from 'vite';
import {generateBackupArchive} from '../src/lib/backup-archive.ts';
import {BACKUP_VERSION,BACKUP_SCHEMA_VERSION,emptyBackupResources} from '../src/lib/data-backup.ts';
const repo=process.cwd(),root=path.join(repo,'tmp','backup-ui-harness');fs.mkdirSync(root,{recursive:true});
fs.writeFileSync(path.join(root,'index.html'),'<html><head><meta name="viewport" content="width=device-width, initial-scale=1"/><script src="/theme-init.js"></script><title>Backup synthetic preview</title></head><body><div id="root"></div><script type="module" src="/entry.tsx"></script></body></html>');
fs.writeFileSync(path.join(root,'entry.tsx'),`import React from 'react';import {createRoot} from 'react-dom/client';import {EncryptedBackupSettings} from '@/components/encrypted-backup-settings';import {SettingsDetail} from '@/components/settings-detail';import '@/app/globals.css';import '@/app/fonts.css';import '@/app/vintage-theme.css';import '@/app/spectrum-theme.css';createRoot(document.getElementById('root')!).render(<SettingsDetail title="账户与备份"><EncryptedBackupSettings/></SettingsDetail>);`);
const resources=emptyBackupResources();resources.memos=[{id:1,title:'Synthetic memo',content:'Recovery fixture only'}];
const document={backup_version:BACKUP_VERSION,exported_at:new Date().toISOString(),schema:{supabase_migration:BACKUP_SCHEMA_VERSION},source:{backend:'supabase',account_id:'10000000-0000-4000-8000-000000000001'},resources};
const chunks=[];for await(const chunk of generateBackupArchive(document,async()=>new Uint8Array()))chunks.push(chunk);const bytes=Buffer.concat(chunks);
const server=await createServer({configFile:false,envDir:root,root,publicDir:path.join(repo,'public'),define:{'process.env.NODE_ENV':JSON.stringify('development'),'process.env':'{}'},resolve:{alias:{'@':path.join(repo,'src')}},esbuild:{jsx:'automatic'},plugins:[{name:'synthetic-backup',configureServer(server){server.middlewares.use('/api/data-backup/export',(_req,res)=>{res.setHeader('X-EvaOrbit-Account',document.source.account_id);res.setHeader('Content-Type','application/zip');res.setHeader('X-EvaOrbit-Backup-Consistency','snapshot-verified');res.end(bytes);});}}],server:{host:'127.0.0.1',port:4396,strictPort:true,fs:{allow:[repo]}}});
await server.listen();console.log('BACKUP_SYNTHETIC_PREVIEW http://127.0.0.1:4396 PID '+process.pid);
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,async()=>{await server.close();process.exit(0);});
