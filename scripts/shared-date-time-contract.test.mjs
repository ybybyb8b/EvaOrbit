import { strict as assert } from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import path from "node:path";
import ts from "typescript";

const adapter = path.join("components", "date-time-input.tsx");
const fields = new Set(["date","time","datetime-local","month","week"]);
test("app forms use shared date/time pickers and confirmation, not system prompts", () => {
  const exceptions = [];
  for (const file of readdirSync("src",{recursive:true}).filter(file=>/\.[jt]sx?$/.test(file) && !/\.test\.[jt]sx?$/.test(file) && !file.split(path.sep).includes("tmp"))) {
    const source = ts.createSourceFile(file,readFileSync(path.join("src",file),"utf8"),ts.ScriptTarget.Latest);
    function flag(node, message) {
      exceptions.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line+1}: ${message}`);
    }
    function walk(node) {
      if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && node.tagName.getText(source)==="input") {
        const props = node.attributes.properties.filter(ts.isJsxAttribute);
        const type = props.find(p=>p.name.getText(source)==="type")?.initializer;
        const literal = type && (ts.isStringLiteral(type) ? type : ts.isJsxExpression(type) && type.expression && ts.isStringLiteral(type.expression) ? type.expression : null);
        const native = literal && fields.has(literal.text);
        if (native) flag(node,"use the shared date/time picker");
        if (file===adapter && type?.getText(source)==="{type}") {
          assert(props.some(p=>p.name.getText(source)==="hidden" && !p.initializer),"validation input must remain hidden");
        }
      }
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText(source)==="window" && node.expression.name.text==="confirm") {
        flag(node,"use the themed confirmation");
      }
      ts.forEachChild(node,walk);
    }
    walk(source);
  }
  assert.deepEqual(exceptions,[]);
});
