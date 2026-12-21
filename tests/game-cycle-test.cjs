const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("index.html", "utf8");
const core = fs.readFileSync("js/novel.js", "utf8");
const storySource = fs.readFileSync("js/story.js", "utf8");

assert.match(html, /js\/story\.js/);
assert.match(html, /js\/novel\.js/);
assert.match(html, /class="room-art" src="assets\/scene-city\.svg"/);
assert.match(html, /OdiStudio Games/);
assert.match(html, /CC BY 4\.0/);
assert.match(html, /id="scene-actors"/);

const htmlIds = new Set(Array.from(html.matchAll(/\bid="([^"]+)"/g), match => match[1]));
const referencedIds = new Set(Array.from(core.matchAll(/\$\(["']([^"']+)["']\)/g), match => match[1]));
const dynamicIds = new Set(["new-task-input"]);
const missingIds = Array.from(referencedIds).filter(id => !htmlIds.has(id) && !dynamicIds.has(id));
assert.deepEqual(missingIds, [], "Every static interface element must exist in index.html");
for (const id of dynamicIds) assert.ok(core.includes('id="' + id + '"'), "Dynamic interface element must be rendered by the game core");

const storyContext = { window: {} };
vm.runInNewContext(storySource, storyContext, { filename: "js/story.js" });
const story = storyContext.window.BalanceStory;
assert.ok(story, "Story data must export BalanceStory");
assert.equal(story.chapters.length, 7);
for (const [day, expected] of [[1,"prologue"],[4,"chapter-1"],[11,"chapter-2"],[18,"chapter-3"],[25,"chapter-4"],[32,"chapter-5"],[39,"epilogue"]]) {
  assert.equal(story.chapterForDay(day).id, expected);
}
for (let day = 1; day <= 10; day++) {
  assert.ok(story.mandatoryScenes.some(scene => scene.day === day), `Missing first-ten-days scene on day ${day}`);
}
for (const day of [11,18,25,32,39,40]) {
  assert.ok(story.mandatoryScenes.some(scene => scene.day === day), `Missing chapter transition scene on day ${day}`);
}
assert.ok(story.randomEvents.length >= 5, "Random events should be available");
assert.ok(story.messages.length >= 5, "The phone should have several story messages");
assert.ok(story.messages.some(message => message.id === "report-followup" && message.requiresFlag === "reportLate"));
assert.ok(story.messages.some(message => message.id === "work-followup" && message.requiresFlag === "missedWorkOnce"));
assert.ok(!/депресс|биполяр|генерализованн|\bГТР\b/i.test(storySource), "The game story must not name medical diagnoses");

class FakeClassList {
  constructor() { this.values = new Set(); }
  add(value) { this.values.add(value); }
  remove(value) { this.values.delete(value); }
  contains(value) { return this.values.has(value); }
  toggle(value, force) {
    const shouldAdd = force === undefined ? !this.values.has(value) : Boolean(force);
    if (shouldAdd) this.values.add(value); else this.values.delete(value);
    return shouldAdd;
  }
}
class FakeElement {
  constructor(id, dataset = {}) {
    this.id = id;
    this.dataset = dataset;
    this.listeners = {};
    this.classList = new FakeClassList();
    this.style = {};
    this.attributes = {};
    this.hidden = false;
    this.textContent = "";
    this.innerHTML = "";
    this.value = "";
  }
  addEventListener(type, callback) {
    (this.listeners[type] ||= []).push(callback);
  }
  emit(type, event = {}) {
    for (const callback of this.listeners[type] || []) callback({
      target: this, preventDefault() {}, ...event
    });
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name]; }
  focus() {}
  scrollIntoView() {}
  closest() { return null; }
}

function createGame() {
  const elements = new Map();
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) elements.set(match[1], new FakeElement(match[1]));
  const get = id => {
    if (!elements.has(id)) elements.set(id, new FakeElement(id));
    return elements.get(id);
  };
  const tabs = ["today","plan","phone","journal"].map(view => new FakeElement("tab-" + view, { view }));
  const places = ["bed","desk","kitchen","door"].map(place => new FakeElement("place-" + place, { place }));
  const openViews = [new FakeElement("open-plan", { openView: "plan" })];
  const body = new FakeElement("body");
  const document = {
    body,
    getElementById: get,
    addEventListener() {},
    querySelectorAll(selector) {
      if (selector === ".view-tab") return tabs;
      if (selector === "[data-place]") return places;
      if (selector === "[data-open-view]") return openViews;
      return [];
    }
  };
  const storage = new Map();
  const localStorage = {
    getItem(key) { return storage.has(key) ? storage.get(key) : null; },
    setItem(key, value) { storage.set(key, String(value)); },
    removeItem(key) { storage.delete(key); }
  };
  const math = Object.create(Math);
  math.random = () => 1; // keep the deterministic lifecycle tests free of random interruptions
  const window = { __BALANCE_TEST__: true, confirm: () => true, scrollTo() {} };
  const sandbox = {
    window, document, localStorage, console, Math: math,
    setTimeout: () => 1, clearTimeout() {},
    JSON, Object, Array, String, Number, Boolean, Date, Error
  };
  vm.createContext(sandbox);
  vm.runInContext(storySource, sandbox, { filename: "js/story.js" });
  window.BalanceStory = window.BalanceStory || sandbox.window.BalanceStory;
  vm.runInContext(core, sandbox, { filename: "js/novel.js" });
  return { api: window.__BALANCE_TEST_API__, storage, get };
}

function resolveCurrent(api, choice = 0) {
  const before = api.getState();
  if (before.currentScene) api.resolveScene(choice);
}

(function testBasicGameplayAndPersistence() {
  const game = createGame();
  const api = game.api;
  assert.ok(api, "Test API should be available");
  assert.equal(api.getState().day, 1);
  assert.equal(api.getState().currentScene.id, "wake-1");

  game.get("start-button").emit("click");
  resolveCurrent(api, 0);
  assert.equal(api.getState().tasks.find(task => task.kind === "prepare").done, true, "The morning preparation choice should complete the preparation task");
  api.replyMessage("sasha-invite", 0);
  assert.equal(api.getState().flags.sashaAccepted, true);
  assert.equal(api.getState().relationships.sasha, 2);

  const beforeWork = api.getState();
  api.runAction("work");
  const afterWork = api.getState();
  assert.ok(afterWork.workDays.includes(1), "A weekday shift should be recorded");
  assert.equal(afterWork.minutes, 15 * 60, "A shift started before 09:00 should include the wait until shift start");
  assert.equal(afterWork.money, beforeWork.money + 1550);
  assert.equal(afterWork.energy, beforeWork.energy - 23);
  assert.equal(afterWork.missedWorkDays.length, 0);

  api.endDay();
  assert.equal(api.getState().day, 2);
  assert.equal(api.getState().currentScene.id, "morning-2");
  resolveCurrent(api, 0);
  api.completeTask(2);
  assert.equal(api.getState().tasks.find(task => task.kind === "report").done, true);
  api.runAction("work");
  assert.ok(api.getState().workDays.includes(2));
  api.endDay();
  assert.equal(api.getState().day, 3);
  assert.equal(api.getState().flags.reportLate, undefined, "A completed report must not create a missed deadline");
  assert.ok(api.getState().missedWorkDays.length === 0, "Completed shifts must not be recorded as missed");

  const saved = game.storage.get("balance-zero-visual-novel-v1");
  assert.ok(saved, "Game state should be stored in localStorage");
  const restored = createGameWithStorage(game.storage);
  assert.equal(restored.api.getState().day, 3, "The current day should survive a browser reload");
  assert.equal(restored.api.getState().flags.sashaAccepted, true);
})();

function createGameWithStorage(existingStorage) {
  const elements = new Map();
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) elements.set(match[1], new FakeElement(match[1]));
  const get = id => {
    if (!elements.has(id)) elements.set(id, new FakeElement(id));
    return elements.get(id);
  };
  const tabs = ["today","plan","phone","journal"].map(view => new FakeElement("tab-" + view, { view }));
  const places = ["bed","desk","kitchen","door"].map(place => new FakeElement("place-" + place, { place }));
  const body = new FakeElement("body");
  const document = {
    body, getElementById: get, addEventListener() {},
    querySelectorAll(selector) {
      if (selector === ".view-tab") return tabs;
      if (selector === "[data-place]") return places;
      if (selector === "[data-open-view]") return [];
      return [];
    }
  };
  const localStorage = {
    getItem(key) { return existingStorage.has(key) ? existingStorage.get(key) : null; },
    setItem(key, value) { existingStorage.set(key, String(value)); },
    removeItem(key) { existingStorage.delete(key); }
  };
  const math = Object.create(Math); math.random = () => 1;
  const window = { __BALANCE_TEST__: true, confirm: () => true, scrollTo() {} };
  const sandbox = { window, document, localStorage, console, Math: math, setTimeout: () => 1, clearTimeout() {}, JSON, Object, Array, String, Number, Boolean, Date, Error };
  vm.createContext(sandbox);
  vm.runInContext(storySource, sandbox, { filename: "js/story.js" });
  vm.runInContext(core, sandbox, { filename: "js/novel.js" });
  return { api: window.__BALANCE_TEST_API__ };
}

(function testMissedDeadlinesAndConditionalFollowups() {
  const game = createGame();
  const api = game.api;
  resolveCurrent(api, 0);
  api.endDay(); // deliberately miss Monday's work shift
  assert.ok(api.getState().flags.missedWorkOnce);
  assert.ok(api.availableMessages().some(message => message.id === "work-followup"));
  resolveCurrent(api, 0); // day 2 intro
  api.endDay(); // report deadline expires
  assert.equal(api.getState().day, 3);
  assert.equal(api.getState().flags.reportLate, true);
  assert.ok(api.availableMessages().some(message => message.id === "report-followup"));
  assert.ok(api.getState().log.some(entry => entry.message.includes("Черновик отчёта не был готов")));
  resolveCurrent(api, 0); // handle the day-three story scene before opening the phone
  api.replyMessage("report-followup", 1);
  const report = api.getState().tasks.find(task => task.kind === "report");
  assert.equal(report.dueDay, 5, "Asking to split the report should create a new, later due date");
  assert.equal(report.deadlineHandled, false);
  assert.equal(report.missed, false);
})();

(function testSashaMeetingAndChapterSchedule() {
  const game = createGame();
  const api = game.api;
  resolveCurrent(api, 0);
  api.replyMessage("sasha-invite", 0);
  api.endDay();
  resolveCurrent(api, 0);
  api.endDay();
  resolveCurrent(api, 0);
  api.endDay();
  assert.equal(api.getState().day, 4);
  resolveCurrent(api, 0);
  assert.ok(api.scheduleForDay(4).some(item => item.title === "Кофе с Сашей"));
  assert.equal(api.canUseAction("meetSasha"), true);
  const money = api.getState().money;
  api.runAction("meetSasha");
  assert.equal(api.getState().flags.metSasha, true);
  assert.equal(api.getState().minutes, 19 * 60 + 30);
  assert.equal(api.getState().money, money - 240);
  assert.equal(api.getState().relationships.sasha, 7); // +2 for the invite reply, +2 for the day-three honest reply, +3 for meeting
})();

console.log("Web prototype gameplay tests passed.");
console.log("Checked: story launch, first work shift, money/energy/time changes, task completion, day transitions, conditional messages, deadline rescheduling, appointment consequences and local save restoration.");
