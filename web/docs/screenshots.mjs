// Screenshots for the docs site, taken from the local app.
//
//   npm run dev                      (in another terminal)
//   node web/docs/screenshots.mjs [name…]
//
// Signs in with DEV_TEST_EMAIL / DEV_TEST_PASSWORD from .env, makes the example
// diagrams it needs from templates (once), and writes web/docs/images/<name>.webp
// (with cwebp, from Homebrew's webp).
// Pass names to retake only some.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const out = fileURLToPath(new URL('./images/', import.meta.url));
const BASE = process.env.DOCS_BASE ?? 'http://localhost:5190';
const env = Object.fromEntries(
  readFileSync(`${root}.env`, 'utf8')
    .split('\n')
    .map((l) => /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
if (!env.DEV_TEST_EMAIL || !env.DEV_TEST_PASSWORD) throw new Error('Set DEV_TEST_EMAIL and DEV_TEST_PASSWORD in .env');
mkdirSync(out, { recursive: true });

const only = new Set(process.argv.slice(2));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
const page = await ctx.newPage();

// ---------- setup ----------

await page.goto(`${BASE}/login`);
await page.getByLabel('Email').fill(env.DEV_TEST_EMAIL);
await page.getByLabel('Password').fill(env.DEV_TEST_PASSWORD);
await page.getByRole('button', { name: 'Sign in' }).click();
await page.waitForURL((u) => !u.pathname.startsWith('/login'));
const me = await (await page.request.get(`${BASE}/api/me`)).json();
const org = me.orgs.find((o) => o.personal) ?? me.orgs[0];

const list = async () => (await (await page.request.get(`${BASE}/api/orgs/${org.id}/diagrams`)).json()).diagrams;

/** The id of the diagram made from a template, making it first if needed. */
async function fromTemplate(name, title = name) {
  const found = (await list()).find((d) => d.title === title);
  if (found) return found.id;
  await page.goto(`${BASE}/${org.slug}`);
  await page.getByRole('button', { name: 'New diagram' }).first().click();
  await page.getByRole('dialog').locator('span', { hasText: new RegExp(`^${name.replace(/[()]/g, '\\$&')}$`) }).first().click();
  await page.getByLabel('Title').fill(title);
  await page.getByRole('button', { name: 'Create from template' }).click();
  await page.waitForURL(/\/d\//);
  await page.waitForTimeout(1500);
  return (await list()).find((d) => d.title === title).id;
}

const ids = {
  threeTier: await fromTemplate('Three-tier web app'),
  serverless: await fromTemplate('Serverless order API'),
  walkthrough: await fromTemplate('Serverless order API, ready to present'),
  sequence: await fromTemplate('Sign-in sequence'),
  terraform: await fromTemplate('Imported from Terraform (AWS)'),
};

// ---------- helpers ----------

const settle = (ms = 900) => page.waitForTimeout(ms);
const open = async (path) => {
  await page.goto(`${BASE}${path}`);
  await page.waitForLoadState('networkidle');
  await settle();
};
const editor = async (id, hash = '') => {
  await open(`/${org.slug}/d/${id}${hash}`);
  await page.locator('.isd-canvas, svg').first().waitFor();
  await settle(1200);
};
/** Make sure the editor shows the 2.5D view (Tab switches, and the view is saved with the diagram). */
const ensure3d = async () => {
  if (await page.getByText(/^Flat ·/).count()) {
    await page.keyboard.press('Tab');
    await settle(2500);
  }
};
/** Show isodraw.app rather than the local address in what's on screen. */
const publicUrls = () =>
  page.evaluate((local) => {
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.nodeValue.includes(local)) n.nodeValue = n.nodeValue.replaceAll(local, 'https://isodraw.app');
  }, BASE);
/** Click a component on the canvas by its id. */
const pick = async (nodeId, opts = {}) => {
  const el = page.locator(`[data-node-id="${nodeId}"]`).first();
  const box = await el.boundingBox();
  if (!box) throw new Error(`No ${nodeId} on the canvas`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, opts);
  await settle(500);
};
/** PNG from the browser, then WebP: a third of the size, and UI text stays crisp. */
const save = (name) => {
  execFileSync('cwebp', ['-quiet', '-q', '86', '-m', '6', `${out}${name}.png`, '-o', `${out}${name}.webp`]);
  rmSync(`${out}${name}.png`);
  console.log('✓', name);
};
const shot = async (name, clip) => {
  await page.screenshot({ path: `${out}${name}.png`, clip });
  save(name);
};

const shots = {
  async diagrams() {
    await open(`/${org.slug}`);
    await settle(1500);
    await shot('diagrams');
  },
  async 'new-diagram'() {
    await open(`/${org.slug}`);
    await page.getByRole('button', { name: 'New diagram' }).first().click();
    await settle(1500);
    await shot('new-diagram');
    await page.keyboard.press('Escape');
  },
  async editor() {
    await editor(ids.threeTier);
    await ensure3d();
    await shot('editor');
  },
  async inspector() {
    await editor(ids.threeTier);
    await ensure3d();
    await pick((await firstNode(ids.threeTier, (n) => n.label === 'ALB')).id);
    await shot('inspector');
  },
  async 'flat-view'() {
    await editor(ids.threeTier);
    await ensure3d();
    await page.keyboard.press('Tab');
    await settle(1200);
    await shot('flat-view');
    // Back to 2.5D, which is saved with the diagram.
    await page.keyboard.press('Tab');
    await settle(2500);
  },
  async palette() {
    await editor(ids.threeTier);
    await page.getByRole('tablist', { name: 'Palette' }).getByRole('tab', { name: 'AWS' }).click();
    await settle(1500);
    await shot('palette', { x: 0, y: 0, width: 560, height: 760 });
  },
  async detail() {
    await editor(ids.serverless, '#in/orders');
    await shot('detail');
  },
  async 'docs-panel'() {
    await editor(ids.serverless);
    await pick('orders');
    await page.getByRole('tab', { name: 'Docs' }).click();
    await settle(1000);
    await shot('docs-panel');
  },
  async 'docs-site'() {
    await open(`/${org.slug}/d/${ids.serverless}/docs#/node/orders`);
    await settle(1500);
    await shot('docs-site');
  },
  async sequence() {
    await editor(ids.sequence);
    await shot('sequence');
  },
  async slides() {
    await editor(ids.walkthrough);
    await page.locator('.isd-slide-list li, .isd-slides li').first().click().catch(() => {});
    await settle(1000);
    await shot('slides');
  },
  async present() {
    await open(`/${org.slug}/d/${ids.walkthrough}/present#2`);
    await settle(2500);
    await shot('present');
  },
  async terraform() {
    await editor(ids.terraform);
    await shot('terraform');
  },
  async share() {
    await editor(ids.threeTier);
    await page.getByRole('button', { name: 'Share' }).click();
    await settle(1200);
    await shot('share', { x: 720, y: 0, width: 720, height: 450 });
    await page.keyboard.press('Escape');
  },
  async export() {
    await editor(ids.threeTier);
    await page.getByRole('button', { name: 'Export' }).click();
    await settle(600);
    await shot('export', { x: 720, y: 0, width: 720, height: 450 });
  },
  async help() {
    await editor(ids.threeTier);
    await page.getByRole('button', { name: /Help and shortcuts/ }).click();
    await settle(600);
    await shot('help');
  },
  async connect() {
    await open(`/${org.slug}`);
    await page.getByRole('button', { name: /Connect MCP/ }).click();
    await settle(1000);
    await publicUrls();
    await shot('connect');
  },
  async tokens() {
    await open('/settings/tokens');
    await shot('tokens');
  },
  async plan() {
    await open('/settings/plan');
    // Locally there's no checkout, so the card says it opens soon; leave that line out.
    await page.getByText('Lifetime access opens soon.').evaluate((el) => el.remove()).catch(() => {});
    await shot('plan', { x: 340, y: 70, width: 760, height: 440 });
  },
  async playground() {
    const anon = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    const p = await anon.newPage();
    await p.goto(`${BASE}/playground`);
    await p.waitForLoadState('networkidle');
    await p.waitForTimeout(2000);
    await p.screenshot({ path: `${out}playground.png` });
    save('playground');
    await anon.close();
  },
};

async function firstNode(id, test) {
  const d = await (await page.request.get(`${BASE}/api/diagrams/${id}`)).json();
  return d.content.nodes.find(test);
}

for (const [name, take] of Object.entries(shots)) {
  if (only.size && !only.has(name)) continue;
  try {
    await take();
  } catch (e) {
    console.log('✗', name, e.message.split('\n')[0]);
  }
}
await browser.close();
