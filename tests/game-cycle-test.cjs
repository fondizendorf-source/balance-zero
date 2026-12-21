const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("index.html", "utf8");
const core = fs.readFileSync("js/novel.js", "utf8");
const storySource = fs.readFileSync("js/story.js", "utf8");

assert.match(html, /js\\/story\\.js/);
assert.match(html, /js\\/novel\\.js/);
assert.match(html, /id="scene-actors"/);
assert.match(html, /class="room-art" src="assets\\/scene-city\\.svg"/);
assert.match(fs.readFileSync("style.css", "utf8"), /\\.scene-actors/);

for (const asset of ["sprite-mark.svg", "sprite-sasha.svg", "sprite-irina.svg", "sprite-mom.svg"]) {
  assert.ok(fs.existsSync("assets/" + asset), "Missing staged character asset: " + asset);
}

const storyContext = { window: {} };
vm.runInNewContext(storySource, storyContext, { filename: "js/story.js" });
const story = storyContext.window.BalanceStory;
assert.ok(story, "Story data must export BalanceStory");
assert.equal(story.chapters.length, 7);
for (const [day, expected] of [[1,"prologue"],[4,"chapter-1"],[11,"chapter-2"],[18,"chapter-3"],[25,"chapter-4"],[32,"chapter-5"],[39,"epilogue"]]) {
  assert.equal(story.chapterForDay(day).id, expected);
}
for (const day of [1,2,3,4,8,11,18,25,32,39,40]) {
  assert.ok(story.mandatoryScenes.some(scene => scene.day === day), "Missing mandatory scene on day " + day);
}
assert.ok(story.randomEvents.length >= 5);
assert.ok(story.messages.length >= 5);
assert.ok(!/депресс|биполяр|генерализованн|\\bГТР\\b/i.test(storySource));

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
  addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback); }
  emit(type, event = {}) {
    for (const callback of this.listeners[type] || []) callback({ target: this, preventDefault() {}, ...event });
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name]; }
  focus() {}
  scrollIntoView() {}
  closest() { return null; }
}

function createGame(existingStorage = new Map()) {
  const elements = new Map();
  for (const match of html.matchAll(/\\bid="([^"]+)"/g)) elements.set(match[1], new FakeElement(match[1]));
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
    querySelector() { return null; },
    addEventListener() {},
    querySelectorAll(selector) {
      if (selector === ".view-tab") return tabs;
      if (selector === "[data-place]") return places;
      if (selector === "[data-open-view]") return openViews;
      return [];
    }
  };
  const localStorage = {
    getItem(key) { return existingStorage.has(key) ? existingStorage.get(key) : null; },
    setItem(key, value) { existingStorage.set(key, String(value)); },
    removeItem(key) { existingStorage.delete(key); }
  };
  const math = Object.create(Math);
  math.random = () => 1;
  const window = { __BALANCE_TEST__: true, confirm: () => true, scrollTo() {} };
  const sandbox = {
    window, document, localStorage, console, Math: math,
    setTimeout: () => 1, clearTimeout() {},
    JSON, Object, Array, String, Number, Boolean, Date, Error
  };
  vm.createContext(sandbox);
  vm.runInContext(storySource, sandbox, { filename: "js/story.js" });
  vm.runInContext(core, sandbox, { filename: "js/novel.js" });
  return { api: window.__BALANCE_TEST_API__, storage: existingStorage, get };
}

(function testStoryChoiceAndPersistence() {
  const game = createGame();
  const api = game.api;
  assert.ok(api, "Test API should be available");
  assert.equal(api.getState().day, 1);
  assert.equal(api.getState().currentScene.id, "wake-1");
  assert.match(game.get("scene-actors").innerHTML, /sprite-mark\\.svg/, "The opening scene should stage Mark on the background");

  api.resolveScene(0);
  let state = api.getState();
  assert.equal(state.flags.morningPrepared, true);
  assert.equal(state.tasks.find(task => task.kind === "prepare").done, true);
  assert.equal(state.currentScene.id, "after-wake-1-1", "A choice should lead to its own aftermath scene");
  assert.equal(game.get("scene-actors").innerHTML, "", "An aftermath without dialogue should clear the cast layer");

  api.continueStory();
  state = api.getState();
  assert.equal(state.currentScene.id, "ambient-1-1");
  assert.equal(state.minutes, 9 * 60 + 45, "Continuing the story should advance the day between scenes");

  api.continueStory();
  state = api.getState();
  assert.equal(state.day, 2);
  assert.equal(state.currentScene.id, "morning-2");

  const saved = game.storage.get("balance-zero-visual-novel-v1");
  assert.ok(saved, "Game state should be stored in localStorage");
  const restored = createGame(game.storage);
  assert.equal(restored.api.getState().day, 2, "The current day should survive a browser reload");
  assert.equal(restored.api.getState().currentScene.id, "morning-2");
  assert.equal(restored.api.getState().flags.morningPrepared, true);
})();

console.log("Web prototype gameplay tests passed.");
console.log("Checked: staged character rendering, choice effects, aftermath scenes, story progression, day transitions and local save restoration.");
