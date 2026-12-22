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
assert.match(html, /id="scene-artwork"/);
assert.match(html, /Everyday Life/);
for (const asset of ["sprite-mark.svg", "sprite-sasha.svg", "sprite-irina.svg", "sprite-mom.svg"]) {
  assert.ok(fs.existsSync("assets/" + asset), `Missing staged character asset: ${asset}`);
  assert.ok(core.includes("assets/" + asset), `Game core must reference ${asset}`);
}
const styles = fs.readFileSync("style.css", "utf8");
assert.match(styles, /\.scene-actors/);
assert.match(styles, /\.scene-artwork/);
assert.ok(styles.includes("https://img.itch.zone/aW1nLzMxMDE5NTg3"), "Scene art must load from the credited asset source");
assert.ok(styles.includes('background-position:100% 0%'), "City scene must use its own artwork crop");
assert.ok(styles.includes('.hotspot,.room-note{display:none!important}'), "Old room controls must not appear in visual-novel mode");
assert.ok(html.includes('style.css?v=20261222-dialogue'), "Stylesheet must be cache-busted");
assert.ok(html.includes('js/story.js?v=20261222-dialogue'), "Story data must be cache-busted");
assert.ok(html.includes('js/novel.js?v=20261222-dialogue'), "Game renderer must be cache-busted");
assert.match(core, /sceneArtwork\.dataset\.scene/);

const htmlIds = new Set(Array.from(html.matchAll(/\bid="([^"]+)"/g), match => match[1]));
const referencedIds = new Set(Array.from(core.matchAll(/\$\(["']([^"']+)["']\)/g), match => match[1]));
const dynamicIds = new Set(["new-task-input"]);
const missingIds = Array.from(referencedIds).filter(id => !htmlIds.has(id) && !dynamicIds.has(id));
assert.deepEqual(missingIds, [], "Every static interface element must exist in index.html");
for (const id of dynamicIds) assert.ok(core.includes('id="' + id + '"'), "Dynamic interface element must be rendered by the game core");

const context = { window: {} };
vm.runInNewContext(storySource, context, { filename: "js/story.js" });
const story = context.window.BalanceStory;
assert.ok(story, "Story data must export BalanceStory");
assert.equal(story.chapters.length, 7);
assert.equal(story.chapterForDay(1).id, "prologue");
assert.equal(story.chapterForDay(4).id, "chapter-1");
assert.equal(story.chapterForDay(11).id, "chapter-2");
assert.equal(story.chapterForDay(18).id, "chapter-3");
assert.equal(story.chapterForDay(25).id, "chapter-4");
assert.equal(story.chapterForDay(32).id, "chapter-5");
assert.equal(story.chapterForDay(39).id, "epilogue");
for (const day of [1, 2, 3, 4, 8, 11, 18, 25, 32, 39, 40]) {
  assert.ok(story.mandatoryScenes.some(scene => scene.day === day), `Missing mandatory scene on day ${day}`);
}
assert.ok(story.randomEvents.length >= 5, "Random events should be available");
assert.ok(story.randomEvents.length >= 15, "The expanded story should contain at least fifteen random encounters");
assert.ok(story.randomEvents.some(event => event.requiresFlag === "sharedRainWalk"), "Past choices must unlock delayed follow-up events");
assert.ok(story.randomEvents.some(event => event.requiresRelationship && event.requiresRelationship.sasha >= 1), "Relationships must affect which random events can appear");
assert.ok(story.randomEvents.every(event => event.choices && event.choices.length >= 2 && event.choices.every(choice => choice.effects)), "Every random event choice must carry persistent effects");
assert.ok(story.messages.length >= 3, "The phone should have several story messages");
assert.ok(!/депресс|биполяр|генерализованн|\bГТР\b/i.test(storySource), "The game story must not name medical diagnoses");

console.log("Web prototype smoke test passed.");
console.log(`Checked ${referencedIds.size} interface IDs, ${story.mandatoryScenes.length} story scenes, ${story.randomEvents.length} random events and ${story.messages.length} messages.`);

assert.match(html, /id="scene-overlay"/, "Scene must contain an overlay layer for in-world dialogue");
assert.ok(core.includes('phoneSceneIds = ["message-3", "day-five-5", "chapter-three-18"]'), "Phone messages must render as an open chat");
assert.ok(core.includes("scene-subtitle"), "Face-to-face dialogue must use a compact subtitle");
assert.ok(styles.includes(".phone-chat-window"), "Phone chat must have a dedicated messenger layout");
assert.ok(styles.includes(".scene-subtitle"), "Character dialogue must not use a large text panel");
