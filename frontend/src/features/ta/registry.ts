import type { ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { TaArea, TaNavGroupKey } from './shared';

/**
 * Sổ đăng ký các khu vực chấm công: tự nạp mọi `features/ta/<khu vực>/area.ts` (xem `shared/areaContract.ts`).
 * App.tsx dựng tuyến từ `TA_ROUTES`, navigation.tsx dựng menu từ `taNavEntries(nhóm)` — thêm một khu vực chỉ là
 * thêm thư mục của khu vực đó, không sửa file này.
 */

/** Một tuyến của TA trong khung ứng dụng (App.tsx bọc `RequireAuth` theo `permission`). */
export interface TaRoute {
  path: string;
  permission: string | null;
  page: ComponentType;
}

/** Một mục menu của TA; navigation.tsx tự dựng icon theo cỡ chung của sidebar. */
export interface TaNavEntry {
  label: string;
  href: string;
  permission: string | null;
  icon: LucideIcon;
  keywords?: string;
}

export const collectTaRoutes = (areas: readonly TaArea[]): TaRoute[] =>
  areas.flatMap((area) => area.screens.map(({ path, permission, page }) => ({ path, permission, page })));

/** Mục menu của một nhóm, xếp theo `nav.order` (bằng nhau thì theo đường dẫn) — không phụ thuộc thứ tự nạp khu vực. */
export const collectTaNavEntries = (areas: readonly TaArea[], group: TaNavGroupKey): TaNavEntry[] =>
  areas
    .flatMap((area) => area.screens)
    .flatMap(({ path, permission, nav }) => (nav && nav.group === group ? [{ path, permission, nav }] : []))
    .sort((a, b) => a.nav.order - b.nav.order || a.path.localeCompare(b.path))
    .map(({ path, permission, nav }) => ({ label: nav.label, href: `/${path}`, permission, icon: nav.icon, keywords: nav.keywords }));

const areaModules = import.meta.glob<{ default: TaArea }>('./*/area.{ts,tsx}', { eager: true });

export const TA_AREAS: readonly TaArea[] = Object.keys(areaModules)
  .sort()
  .map((file) => areaModules[file].default);

export const TA_ROUTES: readonly TaRoute[] = collectTaRoutes(TA_AREAS);

export const taNavEntries = (group: TaNavGroupKey): TaNavEntry[] => collectTaNavEntries(TA_AREAS, group);
