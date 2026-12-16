import assert from "node:assert/strict";
import { test } from "node:test";
import { selectDropdownLayout, selectPanelLayout } from "./select-dropdown-layout.ts";

test("dropdown attaches below the field and bounds long lists without changing field geometry", () => {
  const field = { left: 40, top: 120, bottom: 164, width: 300 };
  assert.deepEqual(selectDropdownLayout(field, { left: 0, top: 0, width: 1280, height: 900 }, 3000), { left: 40, top: 170, width: 300, maxHeight: 320 });
});

test("dropdown stays inside the visible viewport when keyboard space shrinks or scroll offsets move", () => {
  for (const viewport of [{ left: 0, top: 0, width: 402, height: 360 }, { left: 20, top: 180, width: 320, height: 240 }]) {
    for (const top of [100, 350, 600]) {
      const layout = selectDropdownLayout({ left: 2, top, bottom: top + 44, width: 600 }, viewport, 3000);
      assert.ok(layout.left >= viewport.left + 12);
      assert.ok(layout.left + layout.width <= viewport.left + viewport.width - 12);
      assert.ok(layout.top >= viewport.top + 12);
      assert.ok(layout.top + layout.maxHeight <= viewport.top + viewport.height - 12);
    }
  }
});

test("history dropdown keeps a gap on either side of its anchor, even with a shifted keyboard viewport", () => {
  const viewport = { left: 0, top: 120, width: 402, height: 210 };
  for (const top of [126, 180, 255, 280]) {
    const field = { left: 20, top, bottom: top + 44, width: 300 };
    const layout = selectDropdownLayout(field, viewport, 1000, true);
    assert.ok(layout.top >= viewport.top + 12);
    assert.ok(layout.top + layout.maxHeight <= viewport.top + viewport.height - 12);
    if (layout.maxHeight >= 44) {
      assert.ok(layout.top >= field.bottom + 6 || layout.top + layout.maxHeight <= field.top - 6);
    }
  }
});

test("full date picker anchors where there is room and otherwise centers within the keyboard viewport", () => {
  const viewport={left:0,top:0,width:402,height:874};
  const field={left:18,top:680,bottom:728,width:176};
  assert.deepEqual(selectPanelLayout(field,viewport,340,342),{left:18,top:332,width:342,height:340,maxHeight:850,alignment:"above"});
  assert.equal(selectPanelLayout({...field,top:120,bottom:168},viewport,340,342).alignment,"below");
  const compact=selectPanelLayout(field,{left:0,top:150,width:402,height:310},340,342);
  assert.deepEqual(compact,{left:30,top:162,width:342,height:286,maxHeight:286,alignment:"center"});
});

test("full date picker stays inside the padded viewport even with narrow or offscreen anchors", () => {
  const viewport={left:20,top:80,width:270,height:500};
  for(const field of [
    {left:-50,top:90,bottom:138,width:650},
    {left:280,top:540,bottom:588,width:200},
    {left:23,top:3,bottom:50,width:190},
  ]) {
    const box=selectPanelLayout(field,viewport,335,342);
    assert(box.left>=32&&box.left+box.width<=278);
    assert(box.top>=92&&box.top+box.height<=568);
  }
});
