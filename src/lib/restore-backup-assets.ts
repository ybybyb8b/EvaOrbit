import fs from "node:fs";
import path from "node:path";
import {randomUUID} from "node:crypto";
import {describeBusinessAsset} from "./business-assets.ts";
import type {BackupArchiveManifest} from "./backup-archive.ts";

/** Called inside the restore transaction; failures restore overwritten files too. */
export function installBackupAssets(manifest:BackupArchiveManifest,staging:string){
  const changes:{target:string;previous?:string}[]=[],temporary=new Set<string>();
  function rollback(){
    for(const change of [...changes].reverse()){
      if(change.previous)fs.copyFileSync(change.previous,change.target);
      else if(fs.existsSync(change.target))fs.unlinkSync(change.target);
    }
    for(const filename of temporary)if(fs.existsSync(filename))fs.unlinkSync(filename);
  }
  try{
    for(const ref of manifest.assets){
      const asset=describeBusinessAsset(ref),root=path.resolve(process.env[asset.directoryEnv]||path.join(process.cwd(),"data",asset.directory));
      const target=path.resolve(root,...asset.localPath.split("/"));
      if(path.relative(root,target).startsWith("..")||path.isAbsolute(path.relative(root,target)))throw new Error("Unsafe image restore target");
      fs.mkdirSync(path.dirname(target),{recursive:true});
      const actualRoot=fs.realpathSync(root),actualParent=fs.realpathSync(path.dirname(target)),relative=path.relative(actualRoot,actualParent);
      if(relative.startsWith("..")||path.isAbsolute(relative)||fs.existsSync(target)&&fs.lstatSync(target).isSymbolicLink())throw new Error("Image restore target is a symbolic link");
      const previous=fs.existsSync(target)?path.join(staging,`previous-${changes.length}`):undefined;
      if(previous)fs.copyFileSync(target,previous);
      changes.push({target,previous});
      const temp=target+".restore-"+randomUUID();temporary.add(temp);
      fs.copyFileSync(path.join(staging,...ref.path.split("/")),temp,fs.constants.COPYFILE_EXCL);
      // Windows does not consistently rename over an existing destination.
      if(fs.existsSync(target))fs.unlinkSync(target);
      fs.renameSync(temp,target);temporary.delete(temp);
    }
  }catch(error){try{rollback();}catch{throw Object.assign(new Error("Image rollback failed; recovery copies retained at "+staging),{preserveStaging:true});}throw error;}
  return rollback;
}
