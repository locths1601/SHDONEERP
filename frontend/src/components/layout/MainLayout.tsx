import React, { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { TooltipProvider } from '../ui/tooltip';
import { HOME_ITEM, NAV_GROUPS, resolveActiveNavHref } from './navigation';
import { recordRecentRoute } from './CommandPalette';
import { resolveDaypart, type Daypart } from '@/lib/daypart';

function resolveRouteTitle(pathname: string, search: string): string {
  if (pathname === '/') return HOME_ITEM.label;
  if (pathname === '/account') return 'Tài khoản của tôi';
  const items = NAV_GROUPS.flatMap((g) => g.items);
  const href = resolveActiveNavHref(items, pathname, search);
  return items.find((i) => i.href === href)?.label ?? 'Không gian làm việc';
}

function useDaypart(): Daypart {
  const [daypart, setDaypart] = useState<Daypart>(() => resolveDaypart(new Date()));
  useEffect(() => {
    const id = window.setInterval(() => setDaypart(resolveDaypart(new Date())), 5 * 60_000);
    return () => window.clearInterval(id);
  }, []);
  return daypart;
}

export const MainLayout: React.FC = () => {
  const location = useLocation();
  const daypart = useDaypart();

  useEffect(() => {
    const pageTitle = resolveRouteTitle(location.pathname, location.search);
    document.title = `${pageTitle} | SHD OneERP`;
    recordRecentRoute(location.pathname);
  }, [location.pathname, location.search]);

  return (
    <TooltipProvider delayDuration={150}>
      <div className="relative isolate flex min-h-[100dvh] bg-[var(--app-bg,hsl(var(--background)))] text-foreground antialiased font-sans">
        <div aria-hidden="true" className="app-ambient" data-daypart={daypart} />
        <a
          href="#main-content"
          className="skip-link fixed left-3 top-3 z-[100] rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground shadow-lg focus:outline-none focus:ring-2 focus:ring-white"
        >
          Bỏ qua điều hướng, tới nội dung chính
        </a>
        <Sidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <Header />
          <main
            id="main-content"
            tabIndex={-1}
            className="flex-1 px-4 sm:px-6 py-3 sm:py-4 short:py-2 w-full min-w-0 outline-none"
          >
            <ErrorBoundary resetKeys={[location.pathname]}>
              <Outlet />
            </ErrorBoundary>
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
};
export default MainLayout;
