const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

const root = process.cwd();
const screenshots = path.join(root, "artifacts");
fs.mkdirSync(screenshots, { recursive: true });

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml"
};

const server = http.createServer((request, response) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname);
  } catch {
    response.writeHead(400).end("Bad request");
    return;
  }
  if (pathname === "/") pathname = "/index.html";
  const file = path.resolve(root, "." + pathname);
  if (!file.startsWith(root + path.sep) && file !== path.join(root, "index.html")) {
    response.writeHead(403).end("Forbidden");
    return;
  }
  fs.readFile(file, (error, data) => {
    if (error) {
      response.writeHead(404).end("Not found");
      return;
    }
    response.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
    response.end(data);
  });
});

(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}/`;
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const errors = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));

    await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
    assert.match(await page.title(), /БАЛАНС: 0%/);
    await page.locator("#intro-modal").waitFor({ state: "visible" });
    await page.locator("#start-button").click();
    assert.equal(await page.locator("#narrative-title").innerText(), "Утро понедельника");

    const openingActor = page.locator("#scene-actors .scene-actor");
    await openingActor.waitFor({ state: "visible" });
    assert.equal(await openingActor.count(), 1);
    assert.match(await openingActor.locator("img").getAttribute("src"), /sprite-mark\\.svg/);
    assert.equal(await openingActor.locator("img").evaluate(img => img.complete && img.naturalWidth > 0), true);
    await page.screenshot({ path: path.join(screenshots, "balance-zero-desktop.png"), fullPage: true });

    await page.locator(".story-choice").first().click();
    assert.equal(await page.locator("#narrative-type").innerText(), "ПОСЛЕДСТВИЯ ВЫБОРА");
    assert.equal(await page.locator("#scene-actors .scene-actor").count(), 0);
    await page.locator("[data-continue-story]").click();
    assert.equal(await page.locator("#narrative-title").innerText(), "Ближе к вечеру");
    await page.locator("[data-continue-story]").click();
    assert.equal(await page.locator("#narrative-title").innerText(), "Список на холодильнике");

    // A reload must preserve the current story scene and its choice effects.
    await page.reload({ waitUntil: "domcontentloaded" });
    assert.equal(await page.locator("#narrative-title").innerText(), "Список на холодильнике");
    assert.equal(await page.locator("#day-label").innerText(), "ДЕНЬ 2 / 40");

    // Character staging and layout must remain usable on a narrow phone viewport.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("#scene-actors .scene-actor").waitFor({ state: "visible" });
    assert.match(await page.locator("#scene-actors .scene-actor img").getAttribute("src"), /sprite-mark\\.svg/);
    await page.screenshot({ path: path.join(screenshots, "balance-zero-mobile.png"), fullPage: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `Mobile layout has horizontal overflow: ${overflow}px`);

    assert.deepEqual(errors, [], "The browser should not report uncaught JavaScript errors");
    console.log("Browser story test passed: launch, staged character, choice aftermath, story continuation, save/reload and mobile overflow.");
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
