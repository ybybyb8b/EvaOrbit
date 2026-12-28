import { strict as assert } from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import path from "node:path";
import ts from "typescript";

test("business choices must use the shared interface, not a visible browser select", () => {
  const exceptions = [];
  function inspect(dir) {
    for (const entry of readdirSync(dir,{withFileTypes:true})) {
      const file=path.join(dir,entry.name);
      if(entry.isDirectory()){inspect(file);continue;}
      if(!/\.[jt]sx$/.test(file))continue;
      const source=ts.createSourceFile(file,readFileSync(file,"utf8"),ts.ScriptTarget.Latest);
      function walk(node) {
        if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && node.tagName.getText(source)==="select") {
          const hidden=node.attributes.properties.some(attr=>ts.isJsxAttribute(attr)&&attr.name.getText(source)==="hidden"&&!attr.initializer);
          if(file!==path.join("src","components","choice-select.tsx")||!hidden) exceptions.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line+1}`);
        }
        ts.forEachChild(node,walk);
      }
      walk(source);
    }
  }
  inspect("src");
  assert.deepEqual(exceptions,[]);
});
