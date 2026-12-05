import { useEffect, useState } from 'react';

/** Theo dõi một media query (vd. '(min-width: 1024px)'); cập nhật khi đổi kích thước cửa sổ. */
export function useMediaQuery(query: string): boolean {
  const get = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(query).matches
    : true);
  const [matches, setMatches] = useState(get);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}

/** Từ 1024px (lg) trở lên: menu trái cố định; nhỏ hơn: menu dạng ngăn trượt. */
export const useIsDesktopLayout = () => useMediaQuery('(min-width: 1024px)');
