import { NavLink, Outlet, Link, useLocation } from 'react-router';
import { useApp, useSession } from '../app/session';
import { Avatar } from './bits';
import { Icon, type IconName } from './Icon';

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  phone: boolean;
}

const NAV: NavItem[] = [
  { to: '/', label: 'Home', icon: 'home', phone: true },
  { to: '/cards', label: 'Cards', icon: 'cards', phone: true },
  { to: '/chores', label: 'Chores', icon: 'chores', phone: true },
  { to: '/accounting', label: 'Balance', icon: 'scale', phone: true },
  { to: '/check-ins', label: 'Check-ins', icon: 'calendar', phone: false },
  { to: '/family', label: 'Family', icon: 'people', phone: false },
  { to: '/playbook', label: 'Playbook', icon: 'book', phone: false },
];

export function Credit() {
  return (
    <footer className="mx-auto max-w-6xl px-4 pb-28 pt-10 text-center text-xs leading-relaxed text-muted lg:pb-10">
      Based on{' '}
      <a className="font-semibold text-brand underline-offset-2 hover:underline" href="https://www.fairplaylife.com" target="_blank" rel="noreferrer">
        <cite>Fair Play</cite> by Eve Rodsky (2019)
      </a>
      . Fairplayinator is an unofficial family tool with our own card descriptions; it is not affiliated with or endorsed
      by Fair Play.
    </footer>
  );
}

export function DemoBanner() {
  const { repo } = useSession();
  if (repo.mode !== 'mock') return null;
  return (
    <div className="bg-amber-100 px-4 py-1.5 text-center text-xs font-medium text-amber-900">
      Demo mode: data stays in this browser.
    </div>
  );
}

export function Layout() {
  const { me, switchPerson, signOut, familyName } = useApp();
  return (
    <div className="min-h-dvh">
      <DemoBanner />
      <header className="sticky top-0 z-20 border-b border-line bg-cream/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <Link to="/" className="flex items-center gap-2">
            <img src="./favicon.svg" alt="" className="h-7 w-7" />
            <span className="flex flex-col leading-tight">
              <span className="font-display text-lg font-bold tracking-tight">Fairplayinator</span>
              {familyName && <span className="max-w-40 truncate text-[11px] font-semibold text-muted">{familyName}</span>}
            </span>
          </Link>
          <nav className="ml-4 hidden items-center gap-0.5 lg:flex" aria-label="Main">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.to === '/'}
                className={({ isActive }) =>
                  `rounded-lg px-2.5 py-1.5 text-sm font-semibold transition-colors ${isActive ? 'bg-brand-soft text-brand-dark' : 'text-muted hover:text-ink'}`
                }
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <button className="btn-ghost px-2 py-1" onClick={switchPerson} title="Switch person">
              <Avatar member={me} size={26} />
              <span className="max-w-24 truncate text-ink">{me.name}</span>
              <span className="hidden text-xs font-normal text-muted sm:inline">switch</span>
            </button>
            <button className="btn-ghost hidden px-2 py-1 text-xs sm:inline-flex" onClick={signOut}>
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pt-5">
        <Outlet />
      </main>
      <Credit />
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        aria-label="Tabs"
      >
        <div className="grid grid-cols-5">
          {NAV.filter((n) => n.phone).map((n) => (
            <TabLink key={n.to} to={n.to} label={n.label} icon={n.icon} end={n.to === '/'} />
          ))}
          <TabLink to="/more" label="More" icon="more" alsoActive={NAV.filter((n) => !n.phone).map((n) => n.to)} />
        </div>
      </nav>
    </div>
  );
}

function TabLink({ to, label, icon, end, alsoActive = [] }: { to: string; label: string; icon: IconName; end?: boolean; alsoActive?: string[] }) {
  const { pathname } = useLocation();
  const extra = alsoActive.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        `flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${isActive || extra ? 'text-brand' : 'text-muted'}`
      }
    >
      <Icon name={icon} className="h-6 w-6" />
      {label}
    </NavLink>
  );
}

export function MorePage() {
  const { signOut, switchPerson, me, familyName } = useApp();
  const links = NAV.filter((n) => !n.phone);
  return (
    <div className="space-y-4">
      <h1 className="h-page">More</h1>
      <div className="card-surface divide-y divide-line">
        {links.map((n) => (
          <Link key={n.to} to={n.to} className="flex items-center gap-3 px-4 py-3.5 font-semibold hover:bg-brand-soft/50">
            <Icon name={n.icon} className="h-5 w-5 text-brand" />
            {n.label}
            <span className="ml-auto text-muted">&rsaquo;</span>
          </Link>
        ))}
      </div>
      <div className="card-surface divide-y divide-line">
        <button className="flex w-full items-center gap-3 px-4 py-3.5 text-left font-semibold" onClick={switchPerson}>
          <Avatar member={me} size={22} /> Switch person
          <span className="ml-auto text-sm font-normal text-muted">signed in as {me.name}</span>
        </button>
        <button className="flex w-full items-center gap-3 px-4 py-3.5 text-left font-semibold text-rose-700" onClick={signOut}>
          <Icon name="logout" className="h-5 w-5" /> Sign out
          {familyName && <span className="ml-auto text-sm font-normal text-muted">of {familyName}</span>}
        </button>
      </div>
    </div>
  );
}
