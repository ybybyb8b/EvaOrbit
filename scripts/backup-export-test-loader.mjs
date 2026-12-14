import {resolve as ordinary} from './typescript-test-loader.mjs';
export async function resolve(specifier,context,nextResolve){
 if(specifier==='@/lib/supabase/server')return {url:new URL('./backup-export-test-client.mjs',import.meta.url).href,shortCircuit:true};
 return ordinary(specifier,context,nextResolve);
}
