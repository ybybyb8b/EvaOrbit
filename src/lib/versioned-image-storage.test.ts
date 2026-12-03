import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs/promises";
import path from "node:path";
import {tmpdir} from "node:os";
import {readVersionedImage,writeVersionedImage} from "./versioned-image-storage.ts";

test("versioned local images preserve bytes, refuse overwrite and distinguish missing files from IO errors",async(context)=>{
  const root=await fs.mkdtemp(path.join(tmpdir(),"eo-versioned-images-"));
  try {
    const location={directory:path.join(root,"owner"),target:path.join(root,"owner","version.png")};
    const bytes=new Uint8Array([1,2,3]);
    assert.equal(await readVersionedImage(location.target,"image/png"),null);
    await writeVersionedImage(location,bytes);
    await assert.rejects(writeVersionedImage(location,new Uint8Array([9])),{code:"EEXIST"});
    assert.deepEqual(await readVersionedImage(location.target,"image/png"),{bytes,mime:"image/png"});
    context.mock.method(fs,"readFile",async()=>{throw Object.assign(new Error("Denied"),{code:"EACCES"});});
    await assert.rejects(readVersionedImage(location.target,"image/png"),{code:"EACCES"});
  } finally { await fs.rm(root,{recursive:true,force:true}); }
});
