import type { BaselineSplit, Card } from '../types';

// Unicorn Space: one person's protected time to pursue something that makes them interesting beyond
// their roles. These are personal: every family member should hold one of their own, and the app
// keeps them out of workload totals. hoursPerWeek is the suggested protected time, not workload.
// CPE here means conceiving the pursuit, planning time for it, and doing it.
const PERSONAL_NOTE =
  'Personal card: each family member can hold their own copy. Not counted in workload totals; hours are suggested protected time.';

export const unicornCards: Card[] = [
  {
    id: 'creative-pursuit',
    name: 'Creative Pursuit',
    suit: 'unicorn',
    summary: 'Regular time to make something: music, art, writing, cooking, building or any craft.',
    hoursPerWeek: 3,
    frequency: 'weekly',
    dailyGrind: false,
    conception: 'Pick a creative outlet that is yours alone, not a chore in disguise, and a goal if you want one.',
    planning: 'Block the time on the family calendar, gather supplies, and arrange cover for anything that would interrupt it.',
    execution: 'Show up and make the thing, and share it when you are ready.',
    mscExamples: [
      'Two protected hours every Saturday morning, no interruptions.',
      'One finished piece to share at a family dinner each season.',
    ],
    implementation: [
      'Put it on the shared calendar like any other appointment so others plan around it.',
      'A dedicated corner or box for supplies cuts the start-up friction.',
    ],
    minOwnerAge: 8,
    notes: PERSONAL_NOTE,
  },
  {
    id: 'fitness-goal',
    name: 'Fitness Goal',
    suit: 'unicorn',
    summary: 'Working toward a physical goal you chose for yourself, like a race, a climb or a new skill.',
    hoursPerWeek: 3,
    frequency: 'weekly',
    dailyGrind: false,
    conception: 'Choose a goal that excites you, not just exercise you feel you should do.',
    planning: 'Find a plan or class, schedule sessions, and trade coverage at home so sessions actually happen.',
    execution: 'Train, track progress, and do the event or test when the day comes.',
    mscExamples: [
      'Three 45-minute sessions a week are on the calendar and protected.',
      'One event or milestone is signed up for this year.',
    ],
    implementation: [
      'Signing up for an event with a date makes the time easier to defend.',
      'Swap mornings with another adult so both get training time.',
    ],
    minOwnerAge: 8,
    notes: PERSONAL_NOTE,
  },
  {
    id: 'learning-something-new',
    name: 'Learning Something New',
    suit: 'unicorn',
    summary: 'Studying a language, instrument, subject or skill purely because it interests you.',
    hoursPerWeek: 2,
    frequency: 'weekly',
    dailyGrind: false,
    conception: 'Pick something you are curious about that is not required for school or work.',
    planning: 'Choose a course, book, teacher or app, and set a regular time to study.',
    execution: 'Practice regularly and notice your progress.',
    mscExamples: [
      'Twenty minutes of practice five days a week.',
      'One weekly class or lesson that nobody schedules over.',
    ],
    implementation: [
      'Tell the family what you are learning; they will ask, and that helps it stick.',
      'For kids, this should be their pick, not another enrichment activity chosen by a parent.',
    ],
    minOwnerAge: 8,
    notes: PERSONAL_NOTE,
  },
  {
    id: 'passion-project',
    name: 'Passion Project',
    suit: 'unicorn',
    summary: 'A personal project with a finish line, such as restoring something, starting a side venture or building a collection.',
    hoursPerWeek: 3,
    frequency: 'weekly',
    dailyGrind: false,
    conception: 'Define the project and what finished looks like for you.',
    planning: 'Break it into steps, budget for it, and protect a regular block of time.',
    execution: 'Work the steps, adjust as you go, and celebrate when it is done.',
    mscExamples: [
      'One evening a week is reserved for the project.',
      'A visible milestone is reached each month.',
    ],
    implementation: [
      'Keep a short project log so you can pick up where you left off after a busy week.',
      'Share milestones with the family so they see what the protected time is for.',
    ],
    minOwnerAge: 8,
    notes: PERSONAL_NOTE,
  },
  {
    id: 'friendship-time',
    name: 'Time With Friends',
    suit: 'unicorn',
    summary: 'Protected time with your own friends, apart from family and work obligations.',
    hoursPerWeek: 3,
    frequency: 'weekly',
    dailyGrind: false,
    conception: 'Decide which friendships you want to invest in and what regular time together looks like.',
    planning: 'Make the plans, put them on the calendar, and arrange coverage at home.',
    execution: 'Go, be present, and leave household logistics at home.',
    mscExamples: [
      'One night out or get-together with friends every two weeks, covered at home.',
      'A standing monthly call or meet-up with a close friend.',
    ],
    implementation: [
      'Recurring plans (a weekly game, a monthly dinner) take less effort to keep than one-offs.',
      'Parents covering for each other evenly keeps this fair.',
    ],
    minOwnerAge: 8,
    notes: PERSONAL_NOTE,
  },
  {
    id: 'rest-and-solo-time',
    name: 'Rest and Solo Time',
    suit: 'unicorn',
    summary: 'Unstructured time alone to recharge, with nobody needing anything from you.',
    hoursPerWeek: 2,
    frequency: 'weekly',
    dailyGrind: false,
    conception: 'Recognize what actually recharges you, whether reading, a walk or doing nothing, and claim it.',
    planning: 'Pick a time when someone else is on duty and tell the household it is off-limits.',
    execution: 'Take the time fully: no chores, no catching up on email, no being on call.',
    mscExamples: [
      'One solo hour twice a week where nobody asks you for anything.',
      'A closed door means do not disturb unless it is an emergency.',
    ],
    implementation: [
      'This counts as Unicorn Space only if it is truly yours; errands alone do not count.',
      'Kids and teens need this too; protect their downtime from being filled with chores.',
    ],
    minOwnerAge: 8,
    notes: PERSONAL_NOTE,
  },
  {
    id: 'volunteer-passion',
    name: 'Cause You Care About',
    suit: 'unicorn',
    summary: 'Giving time to a cause or community you personally care about, on your own terms.',
    hoursPerWeek: 2,
    frequency: 'weekly',
    dailyGrind: false,
    conception: 'Choose a cause that matters to you personally, separate from family service projects.',
    planning: 'Find a role that fits your schedule, commit to regular hours, and arrange coverage at home.',
    execution: 'Show up for your shifts or projects and grow into the role over time.',
    mscExamples: [
      'One volunteer shift every week that the family schedules around.',
      'A role with real responsibility within the year.',
    ],
    implementation: [
      'Different from the family\'s community-service card: this one is yours alone.',
      'Teens can use this for a cause they care about, not just required service hours.',
    ],
    minOwnerAge: 8,
    notes: PERSONAL_NOTE,
  },
];

// Unicorn Space is personal and not part of the workload, so there is no baseline split.
export const unicornBaseline: Record<string, BaselineSplit> = {};
