/**
 * Does anything on a menu screen land on top of anything else, in Safari as
 * well as in Chrome?
 *
 * Unit tests run in jsdom, which has no layout, and every other driven check
 * here uses Chromium. So the achievements board covered the totals beside it in
 * Safari at every window size, and the first to see it was the maintainer
 *. This opens each menu screen in both engines and measures.
 *
 * ── What it can see ───────────────────────────────────────────────────────
 *   - two columns of a screen overlapping, or one leaving the screen's body;
 *   - text covered by something else, text lying across other text, and text
 *     cut off by the box it is in;
 *   - an uncaught error, or a screen that never appears.
 *
 * It says nothing about how a screen looks. Spacing, colour and balance are the
 * maintainer's to judge.
 *
 * Usage:
 *   npm run layout                 both engines
 *   npm run layout -- --url X      measure an existing dev server instead
 */
/* global document, window, NodeFilter, getComputedStyle, requestAnimationFrame */
import { execFile } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium, webkit } from 'playwright';
import { startServer } from './lib/dev-server.mjs';

const PROJECT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BOOT_TIMEOUT_MS = 30_000;

/**
 * A laptop window, the smallest desktop one, a full 1080p screen, and a phone
 * held upright and sideways.
 *
 * `finished` loads a save with everything earned: the longest numbers, every
 * lock open, and a level with six kinds of enemy.
 */
const WINDOWS = [
  { width: 1350, height: 700 },
  { width: 1024, height: 600 },
  { width: 1920, height: 1080 },
  { width: 1024, height: 600, finished: true },
  { width: 390, height: 844, finished: true, touch: true },
  { width: 844, height: 390, finished: true, touch: true },
];

/** Nothing on a phone may be harder to hit than this, in pixels. */
const SMALLEST_BUTTON = 20;

/** World 1's level 27, the one with six kinds. Absent while it is locked. */
const CROWDED_LEVEL = 'li:nth-child(27) > .level-grid__cell:enabled';

/** Each screen's address, and what is on it once it has drawn. */
const SCREENS = [
  { name: 'main menu', hash: 'menu', ready: '.menu-play' },
  { name: 'worlds', hash: 'levels', ready: '.levels', then: showWorlds },
  { name: 'levels', hash: 'levels', ready: '.levels', then: showLevels },
  { name: 'upgrades', hash: 'upgrades', ready: '.shop-detail' },
  { name: 'bestiary', hash: 'bestiary', ready: '.bestiary-tile' },
  { name: 'achievements', hash: 'achievements', ready: '.achievements__cell' },
  { name: 'options', hash: 'options', ready: '.options__card' },
  { name: 'a level', hash: 'levels', ready: '.levels', then: playLevel },
];

async function showWorlds(page) {
  if (await page.locator('.world-grid').count()) return;
  await page.locator('.levels__world-button').click();
  await page.locator('.world-grid__cell').first().waitFor();
}

async function showLevels(page) {
  if (await page.locator('.level-grid').count()) return;
  await page.locator('.world-grid__cell:enabled').first().click();
  await page.locator('.level-grid__cell').first().waitFor();
  if (await page.locator(CROWDED_LEVEL).count()) await page.locator(CROWDED_LEVEL).click();
}

async function playLevel(page) {
  await showLevels(page);
  await page.locator('.levels__play').click();
  await page.locator('.hud-pause').waitFor();
}

/** The save `npm run save:complete` prints, as the storage entry it belongs in. */
async function finishedSave() {
  const viteNode = resolve(PROJECT, 'node_modules/vite-node/vite-node.mjs');
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [viteNode, 'scripts/make-complete-save.ts'],
    { cwd: PROJECT },
  );
  const [, key, value] = /# localStorage key\n(.+)\n\n# localStorage value\n(.+)\n/.exec(stdout);
  return { key, value };
}

/** Runs in the page. Returns one line per fault. */
function findFaults(smallestButton) {
  const faults = [];
  const name = (el) => `.${(el.getAttribute('class') ?? el.tagName).trim().split(/\s+/)[0]}`;
  const overlap = (a, b) => ({
    x: Math.min(a.right, b.right) - Math.max(a.left, b.left),
    y: Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top),
  });

  // ── Columns: disjoint, and inside the screen's body ──
  const body = document.querySelector('.screen-shell__body');
  if (body) {
    const frame = body.getBoundingClientRect();
    for (const layout of body.children) {
      const columns = [...layout.children].filter((el) => el.getClientRects().length > 0);
      columns.forEach((el, i) => {
        const box = el.getBoundingClientRect();
        if (box.left < frame.left - 1 || box.right > frame.right + 1) {
          faults.push(`${name(el)} leaves the screen sideways`);
        }
        for (const other of columns.slice(i + 1)) {
          const by = overlap(box, other.getBoundingClientRect());
          if (by.x > 1 && by.y > 1) {
            faults.push(`${name(el)} and ${name(other)} overlap by ${Math.round(by.x)}x${Math.round(by.y)}px`);
          }
        }
      });
    }
  }
  if (document.documentElement.scrollWidth > window.innerWidth + 1) {
    faults.push(`the page is ${document.documentElement.scrollWidth}px wide in a ${window.innerWidth}px window`);
  }

  for (const button of document.querySelectorAll('.app__overlay button')) {
    const { width, height } = button.getBoundingClientRect();
    const size = Math.round(Math.min(width, height));
    if (size > 0 && size < smallestButton) faults.push(`${name(button)} is only ${size}px to tap`);
  }

  // ── Text ──
  // Hit-testing answers "what is on top here" only for boxes that take the
  // pointer, and half the decoration on these screens does not.
  const everyBox = document.createElement('style');
  everyBox.textContent = '* { pointer-events: auto !important; }';
  document.head.append(everyBox);

  /** The boxes that clip `el`, nearest first. */
  const clipsOf = (el) => {
    const clips = [];
    for (let box = el; box && box !== document.body; box = box.parentElement) {
      const style = getComputedStyle(box);
      if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
      const edge = box.getBoundingClientRect();
      clips.push({ box, edge, style, scrolls: /auto|scroll/.test(style.overflowY) });
    }
    return clips;
  };

  const texts = [];
  const walker = document.createTreeWalker(document.querySelector('.app__overlay') ?? document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const el = node.parentElement;
    // The wordmark is one string set twice, on purpose.
    if (!node.data.trim() || el.closest('.type-title__gloss')) continue;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    // Screen-reader text is a 1px box with its overflow hidden.
    const own = el.getBoundingClientRect();
    if (own.width <= 1 || own.height <= 1 || box.width === 0) continue;
    // The font's box runs above the capitals and below the baseline.
    const trim = box.height * 0.22;
    const clips = clipsOf(el);
    // Scrolled out of its list, which is what the scrollbar is for.
    const outside = ({ edge }) => box.top + trim < edge.top || box.bottom - trim > edge.bottom;
    if (clips.some((clip) => clip.scrolls && outside(clip))) continue;
    texts.push({
      el,
      clip: clips[0],
      label: `"${node.data.trim().slice(0, 24)}" (${name(el)})`,
      box: { left: box.left, right: box.right, top: box.top + trim, bottom: box.bottom - trim },
    });
  }

  for (const [i, { el, clip, label, box }] of texts.entries()) {
    for (const other of texts.slice(i + 1)) {
      const by = overlap(box, other.box);
      if (by.x > 2 && by.y > 2) faults.push(`${label} lies across ${other.label}`);
    }

    // What takes the pointer over the text has to be the text's own box, or
    // something it is inside.
    const x = (box.left + box.right) / 2;
    const y = (box.top + box.bottom) / 2;
    if (x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight) {
      const top = document.elementFromPoint(x, y);
      if (top && !top.contains(el) && !el.contains(top) && !top.closest('.type-title__gloss')) {
        faults.push(`${label} is under ${name(top)}`);
      }
    }

    if (clip && clip.style.textOverflow !== 'ellipsis') {
      const { edge } = clip;
      const cut = Math.max(
        edge.left - box.left,
        box.right - edge.right,
        edge.top - box.top,
        box.bottom - edge.bottom,
      );
      if (cut > 2) faults.push(`${label} loses ${Math.round(cut)}px to ${name(clip.box)}`);
    }
  }

  everyBox.remove();
  return faults;
}

async function checkWindow(browser, engine, { finished, touch = false, ...viewport }, url, save) {
  const where = `${engine} ${viewport.width}x${viewport.height}${touch ? ' phone' : finished ? ', finished game' : ''}`;
  const context = await browser.newContext({
    viewport,
    reducedMotion: 'reduce',
    hasTouch: touch,
    isMobile: touch,
  });
  const page = await context.newPage();
  if (finished) {
    await page.addInitScript(({ key, value }) => window.localStorage.setItem(key, value), save);
  }
  const found = [];
  let screen = 'startup';
  page.on('pageerror', (error) => found.push(`${where}, ${screen}: uncaught ${error.message}`));

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('.menu-play').waitFor({ timeout: BOOT_TIMEOUT_MS });
    await page.evaluate(() => document.fonts.ready);
    for (const { name, hash, ready, then } of SCREENS) {
      screen = name;
      await page.evaluate((h) => {
        window.location.hash = h;
      }, hash);
      await page.locator(ready).first().waitFor({ timeout: 10_000 });
      await then?.(page);
      // Off the tiles, or the card that follows the pointer covers its
      // neighbours, as it is meant to.
      await page.mouse.move(0, 0);
      // Two frames, for the layout that follows a container's first measurement.
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      for (const fault of await page.evaluate(findFaults, touch ? SMALLEST_BUTTON : 0)) found.push(`${where}, ${name}: ${fault}`);
    }
  } catch (error) {
    found.push(`${where}, ${screen}: ${error.message.split('\n')[0]}`);
  }
  await context.close();
  return found;
}

async function launch(engine, type) {
  try {
    return await type.launch();
  } catch (error) {
    if (!/Executable doesn't exist/.test(error.message)) throw error;
    throw new Error(`Playwright's ${engine} is not installed — run: npx playwright install ${engine}`);
  }
}

async function main() {
  const urlArg = process.argv.indexOf('--url');
  const external = urlArg === -1 ? null : process.argv[urlArg + 1];

  const [save, ...engines] = await Promise.all([
    finishedSave(),
    launch('chromium', chromium).then((browser) => ['Chrome', browser]),
    launch('webkit', webkit).then((browser) => ['Safari', browser]),
  ]);
  const { url, stop } = external ? { url: external, stop: () => {} } : await startServer();

  try {
    const found = (
      await Promise.all(
        engines.flatMap(([engine, browser]) =>
          WINDOWS.map((window) => checkWindow(browser, engine, window, url, save)),
        ),
      )
    ).flat();

    if (found.length > 0) {
      console.error(`[layout] FAILED, ${found.length} fault(s):`);
      for (const line of found) console.error(`  - ${line}`);
      process.exitCode = 1;
      return;
    }
    console.log(
      `[layout] ok — ${SCREENS.length} screens in ${WINDOWS.length} windows, in Chrome and Safari: nothing overlaps or is cut off.`,
    );
  } finally {
    await Promise.all(engines.map(([, browser]) => browser.close()));
    stop();
  }
}

main().catch((error) => {
  console.error(`[layout] FAILED: ${error.message}`);
  process.exit(1);
});
