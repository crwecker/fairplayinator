/* global document, window, PointerEvent */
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
const DEMO_FAMILY = 'Demo';
const DEMO_PASSPHRASE = 'demo passphrase';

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

/** Deal cards (several paid ones to kids), agree some standards and log a check-in. */
function seedDemo() {
  // Mock mode keeps each family's state under its own key; find the demo family's.
  const reg = JSON.parse(localStorage.getItem('fairplayinator.mock.families.v1'));
  const store = `fairplayinator.mock.v1.${reg.families.find((f) => f.name === 'Demo').id}`;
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
  let day = 20;
  for (const [cardId, slot, msc] of deals) {
    const owner = bySlot[slot];
    if (!owner) continue;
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
  // One card out of play.
  {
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
  // Two cards deleted for the family (restorable from "Deleted cards").
  for (const [cardId, ago] of [['storage-and-organizing', 4], ['home-goods', 2]]) {
    s.cardStates[cardId] = {
      ...(s.cardStates[cardId] ?? { cardId, ownerId: null, ownedSince: null, inPlay: null, agreedMsc: '', notes: '', payCents: null }),
      deletedAt: iso(ago),
      deletedBy: bySlot.p1,
      updatedAt: iso(ago),
      updatedBy: bySlot.p1,
    };
  }
  // Riley (the person the screenshots sign in as) has a few favorites and one hidden card.
  s.prefs = [
    { memberId: bySlot.p2, cardId: 'weeknight-dinners', kind: 'favorite' },
    { memberId: bySlot.p2, cardId: 'birthdays', kind: 'favorite' },
    { memberId: bySlot.p2, cardId: 'school-rides', kind: 'favorite' },
    { memberId: bySlot.p2, cardId: 'teen-driving-practice', kind: 'hidden' },
  ];
  localStorage.setItem(store, JSON.stringify(s));
}

const PAGES = [
  ['home', '#/'],
  ['cards', '#/cards'],
  ['card-detail', '#/cards/dishes'],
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
      await page.getByLabel('Family name').waitFor();
      await page.screenshot({ path: `${OUT}/login-${name}.png`, fullPage });

      // Start-a-family form, partly filled in.
      await page.getByRole('button', { name: 'Start a new family' }).click();
      await page.getByLabel('Family name').fill('The Hollow Oak House');
      await page.getByLabel('Passphrase', { exact: true }).fill('pickle lantern orbit');
      await page.getByLabel('Passphrase again').fill('pickle lantern orbit');
      await page.getByLabel('Person 1 name').fill('Sam');
      await page.getByLabel('Person 2 name').fill('Kit');
      await page.getByLabel('Person 2 birth year').fill('2015');
      await page.screenshot({ path: `${OUT}/start-family-${name}.png`, fullPage });
      console.log(`captured start-family-${name}.png`);
      await page.getByRole('button', { name: 'Back to sign in' }).click();

      await page.getByLabel('Family name').fill(DEMO_FAMILY);
      await page.getByLabel('Passphrase').fill(DEMO_PASSPHRASE);
      await page.getByRole('button', { name: 'Come on in' }).click();
      await page.getByRole('button', { name: /Riley/ }).click();
      await page.getByRole('heading', { name: 'Your hand' }).waitFor();
      await page.evaluate(seedDemo);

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
      if (name === 'phone') {
        // Swipe the first card left to reveal Delete (synthetic touch pointer events).
        await page.goto(`${BASE}#/cards`);
        await page.reload();
        const link = page.getByRole('link', { name: 'Dishes', exact: true });
        await link.waitFor();
        const box = await link.boundingBox();
        await page.evaluate(({ x, y }) => {
          const target = document.elementFromPoint(x, y);
          const fire = (type, cx) =>
            target.dispatchEvent(new PointerEvent(type, { pointerId: 3, pointerType: 'touch', clientX: cx, clientY: y, bubbles: true, isPrimary: true }));
          fire('pointerdown', x);
          for (let i = 1; i <= 6; i++) fire('pointermove', x - 20 * i);
          fire('pointerup', x - 120);
        }, { x: box.x + 40, y: box.y + box.height / 2 });
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${OUT}/cards-swipe-phone.png` });
        console.log('captured cards-swipe-phone.png');
      } else {
        await page.goto(`${BASE}#/cards?deleted=1`);
        await page.reload();
        const region = page.getByRole('region', { name: 'Deleted cards' });
        await region.waitFor();
        await region.scrollIntoViewIfNeeded();
        await page.evaluate(() => window.scrollBy(0, 200));
        await page.waitForTimeout(200);
        await page.screenshot({ path: `${OUT}/deleted-cards-desktop.png` });
        console.log('captured deleted-cards-desktop.png');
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
