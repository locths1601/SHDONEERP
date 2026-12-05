import { Navigate, useLocation } from 'react-router-dom';

/**
 * Redirect that keeps the current query string and hash, so old bookmarks
 * (e.g. /admin/workflows?tab=schemes) land on the same view at the new URL.
 */
export function RedirectWithSearch({ to }: { to: string }) {
  const location = useLocation();
  return <Navigate to={`${to}${location.search}${location.hash}`} replace />;
}
