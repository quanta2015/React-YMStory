// Run with npm run test:student after installing Chromium (npx playwright install chromium).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

let browser;
before(async () => {
  browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL,
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--mute-audio"]
  });
});
after(() => browser?.close());

async function openStudent(t, width = 390, height = 844) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true });
  t.after(() => page.close());
  page.setDefaultTimeout(12000);
  const submissions = [];
  const user = { role: "student", real_name: "小云", username: "001", grade: 3, class_no: 2, school_name: "云会小学" };
  await page.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== "https://story.test") return route.abort();
    if (url.pathname === "/student") return route.fulfill({ path: "dist/index.html" });
    if (url.pathname.startsWith("/assets/")) return route.fulfill({ path: "dist" + url.pathname });
    if (url.pathname === "/api/auth/me") return route.fulfill({ json: { user } });
    if (url.pathname !== "/api/student/submission") return route.abort();
    if (req.method() === "POST") {
      const form = await new Response(req.postDataBuffer(), { headers: req.headers() }).formData();
      submissions.push({ title: form.get("work_title"), file: form.get("file") });
      return route.fulfill({ status: 201, json: { message: "文件上传完成，系统正在评分" } });
    }
    return route.fulfill({ json: { status: submissions.length ? "pending" : "not_submitted" } });
  });
  await page.addInitScript(() => localStorage.setItem("ym_story_token", "local-test"));
  await page.goto("https://story.test/student");
  const title = page.getByRole("textbox", { name: /作品名称/ });
  await title.waitFor();
  return {
    page, title, submissions,
    submit: page.getByRole("button", { name: "确认提交故事音频" }),
    record: page.getByRole("tab", { name: "现场录音" }),
    upload: page.getByRole("tab", { name: /上传音频/ }),
    hint: page.getByText("请先填写作品名称", { exact: true })
  };
}

test("mobile shows one input method, a story scene and two persistent bottom tabs", async t => {
  const { page, record, upload, submit } = await openStudent(t, 320, 568);
  assert.equal(await page.getByRole("tab").count(), 2);
  assert.equal(await page.getByRole("tab").locator("svg").count(), 2);
  assert.equal(await page.getByRole("img", { name: /吉祥物/ }).isVisible(), true);
  assert.equal(await record.getAttribute("aria-selected"), "true");
  assert.equal(await page.getByRole("tabpanel").count(), 1);
  const submitBox = await submit.boundingBox();
  assert.ok(submitBox.y + submitBox.height < (await upload.boundingBox()).y, "tabs cover submit");
  for (const scroll of [0, 2000]) {
    await page.evaluate(y => window.scrollTo(0, y), scroll);
    const box = await upload.boundingBox();
    assert.ok(box.y >= 488 && box.y + box.height <= 568);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await upload.click();
  assert.equal(await page.getByRole("button", { name: "开始录音" }).isVisible(), false);
  assert.equal(await upload.getAttribute("aria-selected"), "true");
  await page.evaluate(() => window.scrollTo(0, 0));
  const uploadBox = await submit.boundingBox();
  assert.ok(uploadBox.y + uploadBox.height < (await upload.boundingBox()).y, "tabs cover submit in upload mode");
  await upload.press("ArrowLeft");
  assert.equal(await record.getAttribute("aria-selected"), "true");
});

test("a blank title explains the disabled submit button and focuses the field in both modes", async t => {
  const { page, title, hint, submit, upload, submissions } = await openStudent(t);
  assert.equal(await hint.isVisible(), true);
  await upload.click();
  await page.locator('input[type="file"]').setInputFiles("../Aiscore/examples/story.mp3");
  await page.locator("audio").waitFor();
  await title.fill("　 ");
  assert.ok(await submit.isDisabled());
  const prompt = await hint.boundingBox();
  assert.ok(prompt.y + prompt.height <= (await submit.boundingBox()).y);
  await hint.click();
  assert.ok(await title.evaluate(input => input === document.activeElement));
  await title.fill("  我的故事  ");
  assert.equal(await hint.isVisible(), false);
  assert.ok(await submit.isEnabled());
  await submit.click();
  await page.getByRole("heading", { name: /系统正在评分/ }).waitFor();
  assert.equal(submissions.length, 1);
  assert.equal(submissions[0].title, "我的故事");
  assert.equal(submissions[0].file.name, "story.mp3");
  assert.equal(await page.getByRole("tab").count(), 0);
});

test("switching tabs preserves both drafts and submits only the current recording", async t => {
  const { page, title, hint, submit, upload, record, submissions } = await openStudent(t);
  await page.getByRole("button", { name: "开始录音" }).click();
  await page.getByText("00:06", { exact: true }).waitFor();
  assert.ok(await upload.isDisabled());
  await page.getByRole("button", { name: /暂\s*停$/ }).click();
  assert.ok(await upload.isDisabled());
  await page.getByRole("button", { name: "继续录音" }).click();
  await page.getByRole("button", { name: "完成录音" }).click();
  const audio = page.locator("audio:visible");
  const recorded = await audio.getAttribute("src");
  assert.ok(await hint.isVisible());
  assert.ok(await submit.isDisabled());
  await title.fill("小熊上学");
  await upload.click();
  assert.ok(await submit.isDisabled());
  await page.locator('input[type="file"]').setInputFiles("../Aiscore/examples/story.mp3");
  const selected = await audio.getAttribute("src");
  assert.notEqual(selected, recorded);
  await record.click();
  assert.equal(await audio.getAttribute("src"), recorded);
  await upload.click();
  assert.equal(await audio.getAttribute("src"), selected);
  await record.click();
  assert.equal(await title.inputValue(), "小熊上学");
  await submit.click();
  await page.getByRole("heading", { name: /系统正在评分/ }).waitFor();
  assert.equal(submissions.length, 1);
  assert.equal(submissions[0].file.type, "audio/wav");
  assert.ok(submissions[0].file.size > 160000);
});

test("an upload in progress locks the tabs and a failed request keeps the file for retry", { timeout: 20000 }, async t => {
  const { page, title, upload, record, submit } = await openStudent(t);
  await upload.click();
  await title.fill("故事");
  await page.locator('input[type="file"]').setInputFiles("../Aiscore/examples/story.mp3");
  const url = await page.locator("audio").getAttribute("src");
  let receive;
  const pending = new Promise(resolve => { receive = resolve; });
  await page.route("**/api/student/submission", route => {
    if (route.request().method() === "POST") receive(route);
    else return route.fallback();
  });
  await submit.click();
  const request = await pending;
  assert.ok(await record.isDisabled());
  await request.fulfill({ status: 503, json: { message: "服务暂不可用" } });
  await page.getByText("服务暂不可用").waitFor();
  await record.click();
  await upload.click();
  assert.equal(await title.inputValue(), "故事");
  assert.equal(await page.locator("audio").getAttribute("src"), url);
  assert.ok(await submit.isEnabled());
});
