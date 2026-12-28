import test from "node:test";
import assert from "node:assert/strict";
import {journalInsertScrollDelta} from "../app/journal/journal-insert-scroll.ts";

const visible={top:84,bottom:740};
test("leave already visible cards untouched",()=>assert.equal(journalInsertScrollDelta({top:100,bottom:400},visible),0));
test("only move as far as needed to reveal card below toolbar",()=>assert.equal(journalInsertScrollDelta({top:700,bottom:795},visible),55));
test("bring a card hidden above viewport back into view",()=>assert.equal(journalInsertScrollDelta({top:-30,bottom:35},visible),-114));
test("oversized card aligns top instead of jumping to document end",()=>assert.equal(journalInsertScrollDelta({top:400,bottom:1600},visible),316));
test("skip when keyboard leaves no available space",()=>assert.equal(journalInsertScrollDelta({top:100,bottom:400},{top:84,bottom:70}),0));
