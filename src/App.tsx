import { HashRouter, Route, Routes, useLocation } from 'react-router';
import { useEffect } from 'react';
import type { Repo } from './repo/types';
import { SessionProvider, useSession } from './app/session';
import { Layout, MorePage } from './components/Layout';
import { Toasts } from './components/Toasts';
import { LoginPage } from './pages/Login';
import { HomePage } from './pages/Home';
import { CardsPage } from './pages/Cards';
import { CardDetailPage } from './pages/CardDetail';
import { BaselinePage } from './pages/Baseline';
import { AccountingPage } from './pages/Accounting';
import { PlaybookPage } from './pages/Playbook';
import { CheckInsPage } from './pages/CheckIns';
import { FamilyPage } from './pages/Family';
import { ChoresPage } from './chores/ChoresPage';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function Gate() {
  const { passcode, state, me, loading } = useSession();
  if (!passcode || !me) return <LoginPage />;
  if (!state && loading) {
    return <div className="grid min-h-dvh place-items-center text-muted">Loading the deck…</div>;
  }
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="cards" element={<CardsPage />} />
        <Route path="cards/:id" element={<CardDetailPage />} />
        <Route path="baseline" element={<BaselinePage />} />
        <Route path="accounting" element={<AccountingPage />} />
        <Route path="playbook" element={<PlaybookPage />} />
        <Route path="check-ins" element={<CheckInsPage />} />
        <Route path="family" element={<FamilyPage />} />
        <Route path="chores" element={<ChoresPage />} />
        <Route path="more" element={<MorePage />} />
        <Route path="*" element={<HomePage />} />
      </Route>
    </Routes>
  );
}

export function App({ repo }: { repo: Repo }) {
  return (
    <SessionProvider repo={repo}>
      <HashRouter>
        <ScrollToTop />
        <Gate />
        <Toasts />
      </HashRouter>
    </SessionProvider>
  );
}
