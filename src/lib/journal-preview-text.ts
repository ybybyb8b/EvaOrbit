import {fromMarkdown} from "mdast-util-from-markdown";

// Timeline snapshots contain a small, inert snippet, never the diary body or an asset URL.
export function compactJournalText(text: string, limit: number) {
  const value=text
    .replace(/(?:https?:\/\/|www\.|data:image\/|blob:|r2-day:)[^\s)<>"']+/gi, "")
    .replace(/[\s\u200b]+/g," ").trim();
  const characters=Array.from(value);
  return characters.length>limit ? characters.slice(0,limit-1).join("").trimEnd()+"…" : value;
}

export function journalTimelineExcerpt(markdown: string) {
  type TextNode = {type:string;value?:string;children?:TextNode[]};
  function visit(node:TextNode):string {
    if (node.type==="text"||node.type==="inlineCode") return node.value??"";
    if (["image","imageReference","definition","html","code"].includes(node.type)) return "";
    if (node.type==="break") return " ";
    return (node.children??[]).map(visit).join(["root","list","listItem","blockquote"].includes(node.type)?" ":"");
  }
  return compactJournalText(visit(fromMarkdown(markdown)).replace(/~~/g,""),112);
}
