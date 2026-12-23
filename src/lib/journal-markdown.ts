import type { Root } from "mdast";
import type { Node, Parent } from "unist";

function preserveSoftBreaks(parent: Parent) {
  const children: Node[] = [];
  for (const node of parent.children) {
    if (node.type === "text" && "value" in node && typeof node.value === "string" && node.value.includes("\n")) {
      node.value.split("\n").forEach((part, index) => {
        if (index > 0) children.push({ type: "break" });
        if (part) children.push({ type: "text", value: part } as Node);
      });
    } else {
      if ("children" in node && Array.isArray(node.children)) preserveSoftBreaks(node as Parent);
      children.push(node);
    }
  }
  parent.children = children;
}

/**
 * Journal acts like a writing surface, so Return displays a new line.
 * Transform parsed soft breaks, not the source: Markdown syntax, stored text,
 * explicit hard breaks, and code (a different AST node type) stay intact.
 */
export function remarkJournalLineBreaks() {
  return (tree: Root) => {
    preserveSoftBreaks(tree);
    const layout: Root["children"] = [];
    let previous: Root["children"][number] | undefined;
    for (const child of tree.children) {
      const visible = !["definition", "footnoteDefinition", "html"].includes(child.type);
      // Normal paragraph spacing represents one blank line. Add room only
      // for extra empty lines between visible top-level Markdown blocks.
      if (visible && previous?.position && child.position) {
        const extraBlankLines = child.position.start.line - previous.position.end.line - 2;
        if (extraBlankLines > 0) layout.push({
          type: "paragraph", children: [],
          data: {
            hName: "div",
            hProperties: {
              ariaHidden: "true",
              dataJournalBlankLines: extraBlankLines,
              style: `block-size: ${extraBlankLines * 1.8}em`,
            },
          },
        });
      }
      layout.push(child);
      previous = visible ? child : undefined;
    }
    tree.children = layout;
  };
}
