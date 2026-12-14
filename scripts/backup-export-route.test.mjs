import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

test('actual export route: single snapshot bypasses 1000 row cap, no-id keys, consistency and account rejection',()=>{
 const child=spawnSync(process.execPath,['--experimental-loader',pathToFileURL(path.resolve('scripts/backup-export-test-loader.mjs')).href,'--input-type=module','--eval',`
  import assert from 'node:assert/strict';import {fixture} from './scripts/backup-export-test-client.mjs';import {GET,HEAD} from './src/app/api/data-backup/export/route.ts';import {verifyBusinessArchive} from './src/lib/backup-archive-verify.ts';
  const request=()=>new Request('http://synthetic.invalid/api/data-backup/export?format=archive');
  const response=await GET(request());assert.equal(response.status,200);assert.equal(response.headers.get('X-EvaOrbit-Backup-Consistency'),'snapshot-verified');
  const result=await verifyBusinessArchive(response.body);assert.equal(fixture.calls,2);assert.equal(result.backup.resources.important_date_categories.length,2001);assert.equal(result.backup.resources.training_suggestion_exclusions.length,1);assert.equal(result.backup.resources.weight_settings[0].reminder_time,'09:30');assert.equal(result.backup.source.account_id,fixture.account);
  fixture.calls=0;fixture.changed=true;const changed=await GET(request());await assert.rejects(changed.arrayBuffer(),/发生变化/);
  fixture.denied=true;const denied=await GET(request());assert.equal(denied.status,403);
  assert.equal((await HEAD()).status,403);fixture.denied=false;assert.equal((await HEAD()).headers.get('X-EvaOrbit-Account'),fixture.account);
 `],{encoding:'utf8',env:{...process.env,EVAORBIT_DATA_BACKEND:'supabase',EVAORBIT_ALLOWED_EMAIL:'backup@example.invalid'}});
 assert.equal(child.status,0,child.stderr||child.stdout);
});
