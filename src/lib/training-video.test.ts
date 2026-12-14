import assert from "node:assert/strict";
import test from "node:test";
import { importTrainingVideoCover, isBilibiliVideoUrl, resolveTrainingVideo, trainingVideoCover, trainingVideoInput } from "./training-video.ts";
import { parseTrainingPlanWrite, trainingDayDraft, trainingTemplate } from "./training-plan.ts";
import { parseTrainingSessionDetails } from "./validation.ts";

test("share text, safe redirects, part titles and snapshots work without changing old links", async () => {
  const url = "https://www.bilibili.com/video/BV17x411w7KC/?p=2";
  assert.deepEqual(trainingVideoInput(`【训练视频-哔哩哔哩】 ${url}&share_source=copy`), { url, title: "训练视频" });
  assert.equal(trainingVideoInput("https://example.com/video?a=1").url, "https://example.com/video?a=1");
  for (const value of ["https://b23.tv.evil.com/abc", "https://user@b23.tv/abc", "https://b23.tv:444/abc", "http://127.0.0.1/a", "https://www.bilibili.com/other"]) assert.equal(isBilibiliVideoUrl(value), false);
  const calls: string[] = [];
  const request: typeof fetch = async input => {
    calls.push(String(input));
    return calls.length === 1 ? new Response(null, { status: 302, headers: { location: url } }) : Response.json({ code: 0, data: { bvid: "BV17x411w7KC", title: "核心训练", pic: "http://i2.hdslb.com/bfs/archive/abc123.jpg?token=old", pages: [{ page: 2, part: "拉伸" }] } });
  };
  assert.deepEqual(await resolveTrainingVideo("https://b23.tv/abc", request), { url, title: "核心训练 · P2 拉伸", cover: "https://i2.hdslb.com/bfs/archive/abc123.jpg@320w_180h_1c.webp" });
  assert.equal(calls.length, 2);
  const short = "https://bili2233.cn/fQxReoK";
  assert.equal(isBilibiliVideoUrl(short), true);
  assert.equal(isBilibiliVideoUrl("https://bili2233.cn.example.com/a"), false);
  assert.deepEqual(trainingVideoInput(`【跟练分享】 ${short}`), { url: short, title: "跟练分享" });
  calls.length = 0;
  assert.equal((await resolveTrainingVideo(short, request)).url, url);
  assert.equal(calls[0], short);
  await assert.rejects(resolveTrainingVideo(short, async input => {
    assert.equal(String(input), short);
    return new Response(null, { status: 302, headers: { location: "https://169.254.169.254/private" } });
  }));
  let redirects = 0;
  await assert.rejects(resolveTrainingVideo("https://b23.tv/abc", async () => { redirects++; return new Response(null, { status: 302, headers: { location: "https://127.0.0.1/private" } }); }));
  assert.equal(redirects, 1);
  await assert.rejects(resolveTrainingVideo(url, async () => Response.json({ code: -412 })));

  const template = trainingTemplate();
  template.days[0].videoUrls = [url];
  template.days[0].videoTitles = { [url]: "核心训练", unused: "discard" };
  const plan = parseTrainingPlanWrite({ ...template, expectedVersion: 0 });
  assert.deepEqual(plan.days[0].videoTitles, { [url]: "核心训练" });
  const draft = trainingDayDraft({ ...plan, version: 1, updatedAt: "" });
  assert.equal(parseTrainingSessionDetails(draft.sessionDetails)?.videos[0].title, "核心训练");
  template.days[0].videoTitles[url] = "later";
  assert.equal(draft.sessionDetails.videos[0].title, "核心训练");
  assert.equal(parseTrainingSessionDetails({ plan: null, exercises: [], videos: [{ url, completed: false }] })?.videos[0].title, undefined);
});

test("training video covers only use HTTPS Bilibili artwork", () => {
  assert.equal(trainingVideoCover("//i0.hdslb.com/bfs/archive/cover123.png#discard"), "https://i0.hdslb.com/bfs/archive/cover123.png@320w_180h_1c.webp");
  for (const value of [undefined, "https://i0.hdslb.com.evil.com/bfs/archive/a.jpg", "https://i0.hdslb.com:8100/bfs/archive/a.jpg", "https://i0.hdslb.com/private/a.jpg", "https://user@i0.hdslb.com/bfs/archive/a.jpg", "ftp://i0.hdslb.com/bfs/archive/a.jpg"]) assert.equal(trainingVideoCover(value), undefined);
});


test("cover import accepts only a bounded Bilibili thumbnail", async () => {
  const cover = "https://i2.hdslb.com/bfs/archive/a.jpg@320w_180h_1c.webp";
  const image = "UklGRiwAAABXRUJQVlA4ICAAAAAwAQCdASoQAAkAAUAmJYgAA3AA/vNLN/9qflZ7vuAAAA==";
  const bytes = Uint8Array.from(Buffer.from(image,"base64"));
  assert.equal(await importTrainingVideoCover(cover,async(url,init)=>{
    assert.equal(url,cover);
    assert.equal(init?.redirect,"error");
    return new Response(bytes);
  }),"data:image/webp;base64,"+image);
  await assert.rejects(importTrainingVideoCover("https://example.test/a.webp",async()=>{assert.fail("Unexpected request");}));
  await assert.rejects(importTrainingVideoCover(cover,async()=>new Response(new Uint8Array(90_000))),/too large/);
  await assert.rejects(importTrainingVideoCover(cover,async()=>new Response("not webp")),/Invalid cover/);
});
