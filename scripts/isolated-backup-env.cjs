// Test/build preload: refuse to read any real .env file in this process or children.
/* eslint-disable @typescript-eslint/no-require-imports -- Node's --require preload runs before ESM initialization. */
const fs = require('node:fs');
const path = require('node:path');
const blocked = filename => typeof filename === 'string' && /^\.env(?:\.|$)/.test(path.basename(filename));
const missing = () => Object.assign(new Error('Environment files are disabled for isolated backup verification'), {code:'ENOENT'});
const originalRead = fs.readFileSync;
fs.readFileSync = function(filename, ...args) { if(blocked(filename))throw missing();return originalRead.call(this,filename,...args); };
const originalAsync = fs.readFile;
fs.readFile = function(filename, ...args) { if(blocked(filename)){const callback=args.at(-1);queueMicrotask(()=>callback(missing()));return;}return originalAsync.call(this,filename,...args); };
const originalPromise = fs.promises.readFile;
fs.promises.readFile = async function(filename,...args){if(blocked(filename))throw missing();return originalPromise.call(this,filename,...args);};
