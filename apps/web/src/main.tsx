import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './styles.css';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, StrictMode, Suspense, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { getSession } from './api.ts';
import { Layout } from './components/Layout.tsx';
import { Earnings } from './pages/Earnings.tsx';
import { Home } from './pages/Home.tsx';
import { LeadDetail } from './pages/LeadDetail.tsx';
import { Leads } from './pages/Leads.tsx';
import { Login } from './pages/Login.tsx';
import { Profile } from './pages/Profile.tsx';

// TanStack Query assumes we start online, which is wrong when the app is opened offline.
onlineManager.setOnline(navigator.onLine);

const A2uiTrial = lazy(() => import('./pages/A2uiTrial.tsx'));

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });

function App() {
  const [session, setSession] = useState(getSession);
  if (!session) return <Login onLogin={setSession} />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home agent={session.agent} />} />
        <Route path="leads" element={<Leads />} />
        <Route path="leads/:id" element={<LeadDetail />} />
        <Route path="earnings" element={<Earnings />} />
        <Route path="profile" element={<Profile agent={session.agent} />} />
        <Route
          path="a2ui"
          element={
            <Suspense>
              <A2uiTrial />
            </Suspense>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
