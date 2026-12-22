import test from "node:test";
import assert from "node:assert/strict";
import {isSplitTrainingLibraryPath,parseTrainingLibrarySection,trainingLibraryHref} from "./training-library-navigation.ts";

test("each training library entry targets its independent subpage",()=>{
  for(const section of ["video","exercise"] as const){
    const href=trainingLibraryHref(section);
    const url=new URL(href,"https://example.test");
    assert.equal(url.searchParams.get("view"),"training-library");
    assert.equal(parseTrainingLibrarySection(url.searchParams.get("section")),section);
    assert.equal(isSplitTrainingLibraryPath(href),true);
  }
});

test("invalid or repeated sections never create a new native route",()=>{
  for(const value of [null,undefined,["video"],"videos","../video","exercise&debug=1"]){
    assert.equal(parseTrainingLibrarySection(value),undefined);
  }
  for(const href of ["/health?view=training&section=video","/health?view=training-library&section=unknown","/health?view=training-library&section=video&section=exercise","https://example.test/health?view=training-library&section=video"]){
    assert.equal(isSplitTrainingLibraryPath(href),false);
  }
});
