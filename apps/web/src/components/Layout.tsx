import { onlineManager } from '@tanstack/react-query';
import { House, UserRound, UsersRound, WalletCards } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { NavLink, Outlet } from 'react-router';

const TABS = [
  { to: '/', label: 'Home', Icon: House },
  { to: '/leads', label: 'Leads', Icon: UsersRound },
  { to: '/earnings', label: 'Earnings', Icon: WalletCards },
  { to: '/profile', label: 'Profile', Icon: UserRound },
];

export function Layout() {
  const online = useSyncExternalStore(
    (onChange) => onlineManager.subscribe(onChange),
    () => onlineManager.isOnline(),
  );
  return (
    <>
      {!online && (
        <div className="offline" role="status">
          You are offline. You can still see what has already loaded.
        </div>
      )}
      <main className="page">
        <Outlet />
      </main>
      <nav className="nav">
        {TABS.map(({ to, label, Icon }) => (
          <NavLink key={to} to={to} end={to === '/'}>
            <Icon size={22} aria-hidden />
            {label}
          </NavLink>
        ))}
      </nav>
    </>
  );
}
