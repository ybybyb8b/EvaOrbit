import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import {cleanDayMemoryPhoto} from "./day-memory-photo-server.ts";

const encode=(jpeg:Buffer)=>"data:image/jpeg;base64,"+jpeg.toString("base64");
const pixels=(width:number,height:number)=>sharp({create:{width,height,channels:3,background:"#d3c1b4"}});

test("Days accepts otherwise valid JPEGs with browser-added EXIF and never stores that metadata",async()=>{
  const original=await pixels(12,8).jpeg().withMetadata({orientation:6,exif:{IFD0:{Artist:"Synthetic"}}}).toBuffer();
  assert.ok((await sharp(original).metadata()).exif);
  const cleaned=await cleanDayMemoryPhoto({image:encode(original),taken:"2026-12-12"});
  const meta=await sharp(Buffer.from(cleaned.image.split(",")[1],"base64")).metadata();
  assert.equal(cleaned.taken,"2026-12-12");
  assert.equal(meta.exif,undefined);
  assert.equal(meta.xmp,undefined);
  assert.equal(meta.orientation,undefined);
  assert.deepEqual([meta.width,meta.height],[8,12]);
});

test("Days shrinks edge overshoot and leaves compliant JPEGs untouched",async()=>{
  const original={image:encode(await pixels(8,12).jpeg().toBuffer()),taken:null};
  assert.deepEqual(await cleanDayMemoryPhoto(original),original);
  const cleaned=await cleanDayMemoryPhoto({image:encode(await pixels(1602,10).jpeg().toBuffer()),taken:null});
  assert.equal((await sharp(Buffer.from(cleaned.image.split(",")[1],"base64")).metadata()).width,1600);
});

test("Days declines corrupt or mismatched input without saving it",async()=>{
  await assert.rejects(cleanDayMemoryPhoto({image:encode(Buffer.from("not an image")),taken:null}),/无法读取照片/);
  await assert.rejects(cleanDayMemoryPhoto({image:encode(await pixels(4,4).png().toBuffer()),taken:null}),/无法读取照片/);
});
