// Capture desktop (1440x900) and phone (390x844, full page) screenshots of the app in
// MOCK MODE into docs/screenshots/. Usage: npm run build && npm run screenshots
// Starts `vite preview` itself (with Supabase env vars stripped), logs in with the demo
// passcode, seeds realistic demo state by writing the mock localStorage, then captures.

import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';

const PORT = 4319;
const BASE = `http://localhost:${PORT}/`;
const OUT = 'docs/screenshots';
const STORE = 'fairplayinator.mock.v1';

const env = { ...process.env };
delete env.VITE_SUPABASE_URL;
delete env.VITE_SUPABASE_ANON_KEY;

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { env, stdio: 'pipe' });
server.stderr.on('data', (d) => process.stderr.write(d));

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE);
      if (r.ok) return;
    } catch {
      // not up yet
    }
    await sleep(200);
  }
  throw new Error('vite preview did not start (did you run `npm run build`?)');
}

/** Deal cards, confirm a few baselines, agree some standards and log a check-in. */
function seedDemo({ store }) {
  const s = JSON.parse(localStorage.getItem(store));
  const bySlot = Object.fromEntries(s.members.map((m) => [m.slot, m.id]));
  const now = Date.now();
  const iso = (daysAgo) => new Date(now - daysAgo * 86400000).toISOString();
  const deals = [
    ['dishes', 't1', 'The sink is empty before bed; dishwasher unloaded before school.'],
    ['weeknight-dinners', 'p1', 'Dinner on the table by 6:30 on school nights, with a vegetable.'],
    ['laundry', 'a1', 'Everyone has clean clothes for the week by Sunday night.'],
    ['groceries', 'p2', 'The fridge has breakfast and lunch basics by Sunday afternoon.'],
    ['trash-and-recycling', 'm1', 'Bins are at the curb by 7am on pickup day.'],
    ['pet-care', 'a1', 'The dog is fed morning and night and walked after school.'],
    ['linens-and-beds', 'k1', 'Towels swapped and beds stripped every other Sunday.'],
    ['school-rides', 'p1', ''],
    ['activity-driving', 'a1', ''],
    ['bills-and-budget', 'p2', 'Bills paid before the due date; budget reviewed monthly.'],
    ['yard-and-garden', 't2', ''],
    ['weekly-cleaning', 't2', 'Bathrooms, floors and the kitchen done every Saturday by noon.'],
    ['returns-and-exchanges', 'm1', ''],
    ['meal-planning', 't1', 'Next week\'s dinners are posted by Sunday afternoon.'],
    ['birthdays', 'p2', ''],
    ['bedtime-routine', 'p1', ''],
    ['creative-pursuit', 'p2', ''],
    ['fitness-goal', 't1', ''],
  ];
  const known = new Set(Object.keys(s.baselines));
  let day = 20;
  for (const [cardId, slot, msc] of deals) {
    const owner = bySlot[slot];
    if (!owner) continue;
    if (!known.has(cardId) && !['creative-pursuit', 'fitness-goal'].includes(cardId)) continue;
    const at = iso(day--);
    s.cardStates[cardId] = {
      cardId,
      ownerId: owner,
      ownedSince: at,
      inPlay: null,
      agreedMsc: msc,
      notes: '',
      payCents: null,
      updatedAt: at,
      updatedBy: bySlot.p2,
    };
    s.events.unshift({ id: crypto.randomUUID(), cardId, kind: 'dealt', fromId: null, toId: owner, byId: bySlot.p2, at });
  }
  // A couple of confirmed (non-placeholder) baselines.
  if (s.baselines.dishes) {
    s.baselines.dishes = {
      cardId: 'dishes',
      isPlaceholder: false,
      shares: [
        { memberId: bySlot.p2, percent: 40 },
        { memberId: bySlot.p1, percent: 20 },
        { memberId: bySlot.a1, percent: 20 },
        { memberId: bySlot.t1, percent: 10 },
        { memberId: bySlot.t2, percent: 10 },
      ],
      updatedAt: iso(21),
    };
  }
  if (s.baselines['weeknight-dinners']) s.baselines['weeknight-dinners'].isPlaceholder = false;
  if (s.baselines.laundry) s.baselines.laundry.isPlaceholder = false;
  s.events.unshift({ id: crypto.randomUUID(), cardId: 'dishes', kind: 'baseline-updated', fromId: null, toId: null, byId: bySlot.p1, at: iso(21) });
  // One card out of play.
  if (known.has('snow-and-outdoor-seasonal')) {
    s.cardStates['snow-and-outdoor-seasonal'] = {
      cardId: 'snow-and-outdoor-seasonal',
      ownerId: null,
      ownedSince: null,
      inPlay: false,
      agreedMsc: '',
      notes: '',
      payCents: null,
      updatedAt: iso(22),
      updatedBy: bySlot.p1,
    };
  }
  s.checkIns.unshift({
    id: crypto.randomUUID(),
    heldOn: iso(3).slice(0, 10),
    attendees: s.members.map((m) => m.id),
    wins: 'Dinner was on time four nights out of five. The bins never missed pickup.',
    struggles: 'Dishes slipped on game nights.',
    redeals: 'Move Tuesday dishes to Quinn during basketball season.',
    notes: 'Winter break starts in two weeks: plan rides and meals early.',
    createdBy: bySlot.p2,
    createdAt: iso(3),
  });
  localStorage.setItem(store, JSON.stringify(s));
  localStorage.setItem('fairplayinator.readRules', '1');
}

const PAGES = [
  ['home', '#/'],
  ['cards', '#/cards'],
  ['card-detail', '#/cards/dishes'],
  ['baseline', '#/baseline'],
  ['accounting', '#/accounting'],
  ['playbook', '#/playbook'],
  ['check-ins', '#/check-ins'],
  ['family', '#/family'],
];

const VIEWPORTS = [
  ['desktop', { width: 1440, height: 900 }, false],
  ['phone', { width: 390, height: 844 }, true],
];

async function main() {
  await waitForServer();
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const [name, viewport, fullPage] of VIEWPORTS) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: name === 'phone' ? 2 : 1 });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.error(`[${name}] page error:`, e.message));
      await page.goto(BASE);
      await page.getByLabel('Family passcode').waitFor();
      await page.screenshot({ path: `${OUT}/login-${name}.png`, fullPage });

      await page.getByLabel('Family passcode').fill('demo');
      await page.getByRole('button', { name: 'Come on in' }).click();
      await page.getByRole('button', { name: /Riley/ }).click();
      await page.getByRole('heading', { name: 'Your hand' }).waitFor();
      await page.evaluate(seedDemo, { store: STORE });

      for (const [pageName, hash] of PAGES) {
        await page.goto(BASE + hash);
        await page.reload();
        await page.locator('main h1').first().waitFor();
        if (fullPage) {
          // Full-page captures would paint the fixed tab bar mid-page; pin it to the end instead.
          await page.addStyleTag({ content: 'nav[aria-label="Tabs"]{position:static!important}' });
        }
        await page.waitForTimeout(150);
        await page.screenshot({ path: `${OUT}/${pageName}-${name}.png`, fullPage });
        console.log(`captured ${pageName}-${name}.png`);
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => server.kill());
