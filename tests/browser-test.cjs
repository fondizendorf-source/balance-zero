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
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8"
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

function pause(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
async function openDoor(page) {
  await page.locator('[data-place="door"]').click();
  await page.locator('.interaction-option[data-action="work"], .interaction-option[data-action="meetSasha"]').first().waitFor();
}
async function finishDay(page) {
  await page.locator(".view-tab[data-view='today']").click();
  await page.locator("[data-end-day]").click();
  await page.locator("#confirm-modal").waitFor({ state: "visible" });
  await page.locator("#confirm-sleep").click();
}
async function chooseFirstStoryOption(page) {
  await page.locator(".story-choice").first().waitFor();
  await page.locator(".story-choice").first().click();
}

(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}/`;
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const errors = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
    await context.addInitScript(() => { Math.random = () => 0.99; });
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));

    await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
    assert.match(await page.title(), /БАЛАНС: 0%/);
    await page.locator("#intro-modal").waitFor({ state: "visible" });
    await page.locator("#start-button").click();
    assert.equal(await page.locator("#narrative-title").innerText(), "Утро понедельника");
    await chooseFirstStoryOption(page);

    await openDoor(page);
    await page.locator('.interaction-option[data-action="work"]').click();
    assert.equal(await page.locator("#time-value").innerText(), "15:00");
    assert.match(await page.locator("#money-value").innerText(), /5\s*800/);
    assert.equal(await page.locator("#energy-value").innerText(), "47%");

    await page.locator(".view-tab[data-view='phone']").click();
    await page.locator('[data-reply-message="sasha-invite"][data-reply-index="0"]').click();
    await page.locator(".view-tab[data-view='plan']").click();
    assert.match(await page.locator(".week-schedule").innerText(), /Кофе с Сашей/);

    // Save/reload: the story and resource changes must survive a browser restart.
    await page.reload({ waitUntil: "domcontentloaded" });
    assert.equal(await page.locator("#time-value").innerText(), "15:05");
    assert.match(await page.locator("#money-value").innerText(), /5\s*800/);

    await finishDay(page);
    assert.equal(await page.locator("#narrative-title").innerText(), "Список на холодильнике");
    await chooseFirstStoryOption(page);
    await page.locator(".view-tab[data-view='plan']").click();
    await page.locator('[data-complete-task="2"]').click();
    assert.match(await page.locator("#view-content").innerText(), /ВЫПОЛНЕНО/);

    await openDoor(page);
    await page.locator('.interaction-option[data-action="work"]').click();
    assert.equal(await page.locator("#time-value").innerText(), "15:05");
    await finishDay(page);
    assert.equal(await page.locator("#narrative-title").innerText(), "Непрочитанное");
    await chooseFirstStoryOption(page);
    await finishDay(page);
    assert.equal(await page.locator("#narrative-title").innerText(), "Ничего страшного");
    await chooseFirstStoryOption(page);

    await openDoor(page);
    await page.locator('.interaction-option[data-action="meetSasha"]').click();
    assert.equal(await page.locator("#time-value").innerText(), "19:30");
    assert.match(await page.locator("#relationship-list").innerText(), /Недавно виделись/);
    await page.locator(".view-tab[data-view='plan']").click();
    assert.match(await page.locator(".week-schedule").innerText(), /Встреча состоялась/);
    await page.waitForFunction(() => !document.querySelector("#toast").classList.contains("show"));
    await page.screenshot({ path: path.join(screenshots, "balance-zero-desktop.png"), fullPage: true });

    // Narrow-screen layout must not create horizontal scrolling.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(screenshots, "balance-zero-mobile.png"), fullPage: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `Mobile layout has horizontal overflow: ${overflow}px`);

    // Separate fresh run checks missed commitments and the conditional follow-up path.
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator("#start-button").click();
    await chooseFirstStoryOption(page);
    await finishDay(page); // first workday not attended
    await chooseFirstStoryOption(page);
    await finishDay(page); // report deadline expires
    await chooseFirstStoryOption(page);
    await page.locator(".view-tab[data-view='phone']").click();
    const phoneText = await page.locator("#view-content").innerText();
    assert.match(phoneText, /Всё ли в порядке\?/);
    assert.match(phoneText, /Давай согласуем срок/);
    await page.locator('[data-reply-message="report-followup"][data-reply-index="1"]').click();
    await page.locator(".view-tab[data-view='plan']").click();
    assert.match(await page.locator("#view-content").innerText(), /ДЕНЬ 5/);

    assert.deepEqual(errors, [], "The browser should not report uncaught JavaScript errors");
    console.log("Browser gameplay test passed: launch, room hotspots, work/time/money/energy, messaging, schedule, task completion, deadlines, meeting, save/reload and mobile overflow.");
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
