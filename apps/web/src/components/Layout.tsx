import { House, MessageSquare, UserRound, UsersRound, WalletCards } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { useChat } from '../chat/useChat.ts';
import { useOnline } from '../useOnline.ts';

const ChatPanel = lazy(() => import('../chat/ChatPanel.tsx'));

const TABS = [
  { to: '/', label: 'Home', Icon: House },
  { to: '/leads', label: 'Leads', Icon: UsersRound },
  { to: '/earnings', label: 'Earnings', Icon: WalletCards },
  { to: '/profile', label: 'Profile', Icon: UserRound },
];

export function Layout() {
  const online = useOnline();
  const chat = useChat();
  const location = useLocation(); // Passing on the hash keeps the chat open beside the page.
  return (
    <>
      {!online && (
        <div className="offline" role="status">
          You are offline. You can still see what has already loaded.
        </div>
      )}
      <main className="page">
        <Outlet context={chat} />
      </main>
      <nav className="nav">
        {TABS.map(({ to, label, Icon }) => (
          <NavLink key={to} to={{ pathname: to, hash: location.hash }} end={to === '/'}>
            <Icon size={22} aria-hidden />
            {label}
          </NavLink>
        ))}
      </nav>
      {chat.isOpen ? (
        <Suspense>
          <ChatPanel chat={chat} />
        </Suspense>
      ) : (
        <button className="chat-button" onClick={chat.open}>
          <MessageSquare size={22} aria-hidden />
          Ask FieldMate
        </button>
      )}
    </>
  );
}
