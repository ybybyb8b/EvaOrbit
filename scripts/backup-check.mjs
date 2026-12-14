import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
const mode=process.argv[2];if(!['build','test','lint'].includes(mode))throw new Error('Use build, test or lint');
const root=path.resolve('tmp/backup-check-'+mode);fs.mkdirSync(root,{recursive:true});
const safeKeys=['PATH','Path','SystemRoot','SYSTEMROOT','WINDIR','COMSPEC','PATHEXT','TEMP','TMP','LOCALAPPDATA','APPDATA','USERPROFILE','ProgramFiles','ProgramFiles(x86)','NUMBER_OF_PROCESSORS'];
const env=Object.fromEntries(safeKeys.filter(key=>process.env[key]).map(key=>[key,process.env[key]]));
Object.assign(env,{NODE_ENV:mode==='build'?'production':'test',NODE_OPTIONS:`--require ${JSON.stringify(path.resolve('scripts/isolated-backup-env.cjs'))}`,NEXT_TELEMETRY_DISABLED:'1',EVAORBIT_DATA_BACKEND:'sqlite',EVAORBIT_SQLITE_PATH:path.join(root,'synthetic.sqlite'),PERSONAL_HUB_DB_PATH:path.join(root,'synthetic.sqlite'),EVAORBIT_NEXT_DIST_DIR:'.next-backup-verification'});
for(const key of ['TRACKER_ICON','CAT_AVATAR','RELATION_PHOTO','MEDIA_COVER','SUBSCRIPTION_ICON','SOFTWARE_ICON','AVATAR'])env['EVAORBIT_'+key+'_DIR']=path.join(root,key);
let args;
if(mode==='build')args=['node_modules/next/dist/bin/next','build'];
else if(mode==='lint')args=['node_modules/eslint/bin/eslint.js','.'];
else args=['--test','--test-timeout=90000',...fs.readdirSync('src/lib').filter(name=>name.endsWith('.test.ts')).map(name=>'src/lib/'+name),...fs.readdirSync('scripts').filter(name=>name.endsWith('.test.mjs')).map(name=>'scripts/'+name)];
const previousTypes=mode==='build'?fs.readFileSync('next-env.d.ts','utf8'):null;
const child=spawn(process.execPath,args,{env,stdio:'inherit'});console.log(`Isolated ${mode} PID ${child.pid}`);child.on('exit',code=>{
 if(mode==='build'){
  // Remove only this harness's generated include entries, preserving concurrent edits.
  const config=JSON.parse(fs.readFileSync('tsconfig.json','utf8'));config.include=config.include.filter(value=>!value.startsWith('.next-backup-verification/'));fs.writeFileSync('tsconfig.json',JSON.stringify(config,null,2)+'\n');
  const current=fs.readFileSync('next-env.d.ts','utf8');
  fs.writeFileSync('next-env.d.ts',current.replace(/import "\.\/.next-backup-verification\/types\/([^"\n]+)";/g,(line,suffix)=>previousTypes.split(/\r?\n/).find(value=>value.startsWith('import ')&&value.endsWith('/'+suffix+'";'))??line));
 }
 process.exitCode=code??1;
});
