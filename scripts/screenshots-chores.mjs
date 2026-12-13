// Capture the Chores tab (desktop 1440x900, phone 390x844 full page) in MOCK MODE with
// demo chore data: some logs, one payout, and a kid with an unpaid balance.
// Usage: npm run build && node scripts/screenshots-chores.mjs
// (Kept separate from scripts/screenshots.mjs so the two can change independently.)

import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';

const PORT = 4323;
const BASE = `http://localhost:${PORT}/`;
const OUT = 'docs/screenshots';

const env = { ...process.env };
delete env.VITE_SUPABASE_URL;
delete env.VITE_SUPABASE_ANON_KEY;
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { env, stdio: 'pipe' });

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(BASE)).ok) return;
    } catch {
      // not up yet
    }
    await sleep(200);
  }
  throw new Error('vite preview did not start (did you run `npm run build`?)');
}

function seedChores() {
  const reg = JSON.parse(localStorage.getItem('fairplayinator.mock.families.v1'));
  const familyId = reg.families.find((f) => f.name === 'Demo').id;
  const app = JSON.parse(localStorage.getItem(`fairplayinator.mock.v1.${familyId}`));
  const choresKey = `fairplayinator.chores.mock.v1.${familyId}`;
  const chores = JSON.parse(localStorage.getItem(choresKey));
  const bySlot = Object.fromEntries(app.members.map((m) => [m.slot, m.id]));
  const byName = Object.fromEntries(chores.chores.map((c) => [c.name, c]));
  const now = new Date();
  const day = (ago) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const payoutId = crypto.randomUUID();
  const entries = [
    ['Rake leaves', 't1', 9, payoutId],
    ['Wash the car', 't1', 8, payoutId],
    ['Clean out the fridge', 'm1', 6, null],
    ['Wash the dog', 'k1', 2, null],
    ['Wash the car', 't2', 1, null],
    ['Weed a garden bed', 'k1', 1, null],
    ['Vacuum and wipe out the car', 't1', 0, null],
    ['Sweep the porch and steps', 'k1', 0, null],
  ];
  chores.logs = entries
    .filter(([name]) => byName[name])
    .map(([name, slot, ago, paid]) => ({
      id: crypto.randomUUID(),
      choreId: byName[name].id,
      memberId: bySlot[slot],
      doneOn: day(ago),
      priceCents: byName[name].priceCents,
      note: '',
      loggedBy: bySlot[slot],
      createdAt: new Date(`${day(ago)}T16:00:00`).toISOString(),
      payoutId: paid,
    }))
    .reverse();
  const paidSum = chores.logs.filter((l) => l.payoutId === payoutId).reduce((a, l) => a + l.priceCents, 0);
  chores.payouts = [
    { id: payoutId, memberId: bySlot.t1, amountCents: paidSum, paidBy: bySlot.p2, paidAt: new Date(`${day(7)}T19:00:00`).toISOString(), note: 'Cash' },
  ];
  localStorage.setItem(choresKey, JSON.stringify(chores));
}

async function main() {
  await waitForServer();
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const [name, viewport, fullPage] of [
      ['desktop', { width: 1440, height: 900 }, false],
      ['phone', { width: 390, height: 844 }, true],
    ]) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: name === 'phone' ? 2 : 1 });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.error(`[${name}] page error:`, e.message));
      await page.goto(BASE);
      await page.getByLabel('Family name').fill('Demo');
      await page.getByLabel('Passphrase').fill('demo passphrase');
      await page.getByRole('button', { name: 'Come on in' }).click();
      await page.getByRole('button', { name: /Riley/ }).click();
      await page.goto(`${BASE}#/chores`);
      await page.getByRole('heading', { name: 'Pick a chore' }).waitFor();
      await page.evaluate(seedChores);
      await page.reload();
      await page.getByRole('heading', { name: 'Pick a chore' }).waitFor();
      if (fullPage) await page.addStyleTag({ content: 'nav[aria-label="Tabs"]{position:static!important}' });
      await page.waitForTimeout(150);
      await page.screenshot({ path: `${OUT}/chores-${name}.png`, fullPage });
      console.log(`captured chores-${name}.png`);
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
