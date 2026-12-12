// End-to-end smoke test of the main workflows at a phone viewport.
// Usage: BASE_URL=http://localhost:3000 CLIP=/path/to/clip.mp4 node scripts/e2e.mjs
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.env.OUT_DIR ?? "e2e-screens";
const CLIP = process.env.CLIP;
fs.mkdirSync(OUT, { recursive: true });

const errors = [];
const results = [];
const step = async (name, fn) => {
  try {
    await fn();
    results.push(["PASS", name]);
    console.log("PASS", name);
  } catch (e) {
    results.push(["FAIL", name, e.message]);
    console.log("FAIL", name, "-", e.message.split("\n")[0]);
  }
};
const assert = (c, m) => {
  if (!c) throw new Error(m);
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["iPhone 13"], acceptDownloads: true });
const page = await ctx.newPage();
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(e.message));
page.on("dialog", (d) => d.accept());
const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}.png`) });

await step("projects page seeds the example project", async () => {
  await page.goto(`${BASE}/projects`);
  await page.getByRole("button", { name: /^Open What I Deleted/ }).first().waitFor({ timeout: 15000 });
  await shot("01-projects");
});

await step("storyboard board shows 9 beats with framing thumbnails", async () => {
  await page.getByRole("button", { name: /^Open What I Deleted/ }).first().click();
  await page.waitForURL(/storyboard/);
  await page.getByRole("button", { name: /Drag to reorder beat 9/ }).waitFor();
  const n = await page.getByRole("button", { name: /Drag to reorder beat/ }).count();
  assert(n === 9, `expected 9 beats, got ${n}`);
  await shot("02-storyboard");
});

await step("beat sheet: switch alternative, edit, regenerate, mark filmed", async () => {
  await page.getByRole("button", { name: "Open beat 4" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  await dialog.getByRole("radio", { name: "Metaphor" }).click();
  assert((await dialog.getByRole("radio", { name: "Metaphor" }).getAttribute("aria-checked")) === "true", "metaphor not selected");
  await shot("03-beat-sheet");
  await dialog.getByRole("button", { name: /Edit/ }).first().click();
  const title = dialog.getByLabel("Title", { exact: true });
  await title.fill("Edited metaphor shot");
  await dialog.getByRole("button", { name: "Save shot" }).click();
  await dialog.getByText("Edited metaphor shot").first().waitFor();
  await dialog.getByRole("button", { name: /New shot/ }).click();
  await page.waitForFunction(() => !document.body.innerText.includes("Edited metaphor shot"), null, { timeout: 8000 });
  await dialog.getByRole("button", { name: /Mark filmed/ }).click();
  await dialog.getByRole("button", { name: /^Filmed$/ }).first().waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
});

await step("rearrange scenes with keyboard drag", async () => {
  const before = await page.locator("ol li p").first().innerText();
  const handle = page.getByRole("button", { name: "Drag to reorder beat 1" });
  await handle.focus();
  // dnd-kit measures droppables after pick-up; pause like a person would.
  for (const k of ["Space", "ArrowDown", "Space"]) {
    await page.keyboard.press(k);
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(400);
  const after = await page.locator("ol li p").first().innerText();
  assert(before !== after, "order did not change");
  // move it back
  await page.getByRole("button", { name: "Drag to reorder beat 2" }).focus();
  for (const k of ["Space", "ArrowUp", "Space"]) {
    await page.keyboard.press(k);
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(400);
  assert((await page.locator("ol li p").first().innerText()) === before, "order not restored");
});

await step("sequence animatic plays and advances", async () => {
  await page.getByRole("radio", { name: "Sequence" }).click();
  await page.getByRole("button", { name: /^Play$/ }).last().click();
  await page.waitForTimeout(7000);
  await shot("04-sequence");
  const label = await page.getByText(/^Beat \d of 9$/).textContent();
  assert(label !== "Beat 1 of 9", "did not advance: " + label);
  await page.getByRole("button", { name: /^Pause$/ }).last().click();
});

await step("timeline + exports (JSON, CSV, Markdown)", async () => {
  await page.getByRole("radio", { name: "Timeline" }).click();
  await page.getByText("Editing instructions").waitFor();
  await shot("05-timeline");
  for (const [label, check] of [
    ["JSON", (t) => JSON.parse(t).schema === "broll-director/storyboard@1" && JSON.parse(t).resolve],
    ["CSV", (t) => t.split("\n").length >= 10],
    ["Markdown", (t) => t.startsWith("# ") && t.includes("Filming plan")],
  ]) {
    await page.getByRole("button", { name: /Export/ }).click();
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: new RegExp(`^${label}`) }).click()]);
    const text = fs.readFileSync(await dl.path(), "utf8");
    assert(check(text), `${label} export invalid`);
  }
});

await step("director: new project with built-in director", async () => {
  await page.goto(`${BASE}/projects`);
  await page.getByRole("button", { name: /New project/ }).click();
  await page.getByLabel("Project title").fill("Launch day");
  await page.getByRole("button", { name: /Create and write script/ }).click();
  await page.waitForURL(/director/);
  await page.getByLabel("Script").fill(
    "I shipped the first version at 3am.\nNobody signed up.\nBut one person replied to my email.\nShe said it saved her four hours a week.\nSo I rebuilt the whole thing around her.\nFollow for part two.",
  );
  await page.getByRole("button", { name: /Direct this script/ }).click();
  await page.getByText(/Built-in director draft/).first().waitFor({ timeout: 15000 });
  await shot("06-director");
  await page.goto(`${BASE}/storyboard`);
  await page.getByRole("button", { name: /Drag to reorder beat 1/ }).waitFor();
  const n = await page.getByRole("button", { name: /Drag to reorder beat/ }).count();
  assert(n >= 5, `expected >=5 beats, got ${n}`);
});

if (CLIP) {
  await step("library: upload clip, basic tags, edit tags", async () => {
    await page.goto(`${BASE}/library`);
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /^Upload$/ }).click()]);
    await chooser.setFiles(CLIP);
    await page.getByText("Basic tags").first().waitFor({ timeout: 20000 });
    await shot("07-library");
    await page.locator("ul li button").first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Environment").fill("Home office at night");
    await dialog.getByRole("button", { name: "Save tags" }).click();
    await page.getByText("Tags saved").waitFor();
    await page.keyboard.press("Escape");
  });

  await step("film mode: overlays, attach footage, mark filmed", async () => {
    await page.goto(`${BASE}/film`);
    await page.getByText(/Shot 1 of \d+/).waitFor();
    await page.getByRole("button", { name: "Safe zone" }).waitFor();
    await shot("08-film");
    const counter = async () => (await page.getByText(/\d+\/\d+ filmed/).innerText()).match(/(\d+)\//)[1];
    const before = Number(await counter());
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Attach/ }).click()]);
    await chooser.setFiles(CLIP);
    await page.getByText("Footage attached").waitFor({ timeout: 20000 });
    assert(Number(await counter()) === before + 1, "filmed count did not increase");
    await page.getByRole("button", { name: /Shot list/ }).click();
    await page.getByText("Shooting order").waitFor();
    await shot("09-shot-list");
    await page.keyboard.press("Escape");
  });
}

await step("profile edits persist across reload", async () => {
  await page.goto(`${BASE}/profile`);
  const input = page.getByLabel("Add gear (e.g. tripod, ND filter)");
  await input.fill("Mini tripod");
  await input.press("Enter");
  await page.getByText("Saved").waitFor();
  await page.waitForTimeout(700);
  await page.reload();
  await page.getByText("Mini tripod").waitFor();
  await shot("10-profile");
});

await step("settings shows honest integration status", async () => {
  await page.goto(`${BASE}/settings`);
  await page.getByText("Claude — AI director").waitFor();
  const notConfigured = await page.getByText("Not configured", { exact: true }).count();
  assert(notConfigured >= 1, "expected unconfigured integrations to say so");
  await shot("11-settings");
});

await browser.close();
const real = errors.filter((e) => !/favicon|Failed to load resource/.test(e));
console.log("\nConsole errors:", real.length ? real : "none");
const failed = results.filter((r) => r[0] === "FAIL");
console.log(`${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length || real.length ? 1 : 0);
