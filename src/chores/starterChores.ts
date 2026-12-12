// Starter one-off chores, in our own words. Mock mode seeds from this list; the SQL
// migration (0003_chores.sql) inserts the same list when the chore table is empty.
// Keep the two in sync if you change it.
import type { ChoreInput } from './types';

export const STARTER_CHORES: ChoreInput[] = [
  { name: 'Wash the car', priceCents: 1000, note: 'Outside: soap, rinse, dry the windows. 10+' },
  { name: 'Vacuum and wipe out the car', priceCents: 500, note: 'Floor mats, seats, cup holders, trash out.' },
  { name: 'Rake leaves', priceCents: 1500, note: 'Front and back yard, bagged or to the curb.' },
  { name: 'Clean out the garage', priceCents: 2500, note: 'Sweep, sort, haul the junk. Ask first what can go. 12+' },
  { name: 'Wash the windows', priceCents: 800, note: 'Inside and out on the ground floor.' },
  { name: 'Weed a garden bed', priceCents: 500, note: 'One bed, roots and all.' },
  { name: 'Clean out the fridge', priceCents: 800, note: 'Toss old food, wipe the shelves and drawers.' },
  { name: 'Wash the dog', priceCents: 800, note: 'Bath, towel, brush. 10+' },
  { name: 'Shovel the driveway', priceCents: 1000, note: 'Driveway and front walk after a snowfall. 12+' },
  { name: 'Mow the lawn (extra cut)', priceCents: 1500, note: 'Only when it is not on someone\'s card. 13+' },
  { name: 'Sweep the porch and steps', priceCents: 300, note: '' },
  { name: 'Clean the bathroom grout', priceCents: 1000, note: 'Scrub brush and grout cleaner. 12+' },
  { name: 'Wipe down the baseboards', priceCents: 600, note: 'One floor of the house.' },
  { name: 'Organize the pantry', priceCents: 700, note: 'Group like things, check dates, wipe shelves.' },
  { name: 'Clean the grill', priceCents: 800, note: 'Grates scrubbed, drip tray emptied. 12+' },
  { name: 'Wash the trash and recycling bins', priceCents: 600, note: 'Hose, soap, dry upside down.' },
  { name: 'Pick up sticks and yard debris', priceCents: 500, note: 'After a storm or before mowing.' },
  { name: 'Clean out the closet under the stairs', priceCents: 1200, note: 'Sort, donate pile, vacuum. Ask first.' },
];
