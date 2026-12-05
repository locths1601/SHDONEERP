import React, { useCallback, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { ProductTourProvider, type ProductTourCloseEvent } from '@/components/common/onboarding';
import { useAuthStore } from '@/stores/authStore';
import {
  buildCrmToursForUser,
  CRM_TOUR_KEYS,
  CRM_TOUR_VERSION_MAP,
  getScreenTourKeyForRoute,
} from './crmTours';
import { hasSeenTourVersion, writeTourProgress } from './tourProgress';
import {
  clearLastAutoStartedTourMeta,
  getLastAutoStartedTourMeta,
  useCrmAutoTour,
} from './useCrmAutoTour';

const CrmOverviewAutoStarter: React.FC = () => {
  useCrmAutoTour(CRM_TOUR_KEYS.overview);
  return null;
};

export interface CrmTourProviderProps {
  children: React.ReactNode;
}

/**
 * Mount `ProductTourProvider` một lần trong router (khu vực đã đăng nhập, ngoài `/login` và `/p/*`),
 * đăng ký các tour CRM đã lọc bước theo quyền người dùng và lưu tiến độ vào `localStorage`.
 */
export const CrmTourProvider: React.FC<CrmTourProviderProps> = ({ children }) => {
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  const permissionSignature = user?.isAdmin ? '__admin__' : (user?.permissions ?? []).join(',');

  const tours = useMemo(
    () => buildCrmToursForUser((permission) => hasPermission(permission)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user?.id, user?.isAdmin, permissionSignature]
  );

  const handleTourClose = useCallback(
    (event: ProductTourCloseEvent) => {
      const autoMeta = getLastAutoStartedTourMeta();
      clearLastAutoStartedTourMeta(event.tourKey);

      if (event.reason !== 'completed' && event.reason !== 'dismissed') return;
      if (!user?.id || !event.version) return;

      writeTourProgress(user.id, event.tourKey, {
        version: event.version,
        status: event.reason,
      });

      // Nếu tour tổng quan vừa tự mở và người dùng hoàn tất/bỏ qua ngay tại một màn chính
      // (vd. `/crm/leads`), ghi nhận luôn màn đó để tải lại trang không bật tiếp tour thứ hai.
      if (event.tourKey === CRM_TOUR_KEYS.overview && autoMeta?.tourKey === CRM_TOUR_KEYS.overview) {
        const screenTourKey = getScreenTourKeyForRoute(autoMeta.pathname || location.pathname);
        if (screenTourKey && screenTourKey !== CRM_TOUR_KEYS.overview) {
          const screenVersion = CRM_TOUR_VERSION_MAP[screenTourKey];
          if (!hasSeenTourVersion(user.id, screenTourKey, screenVersion)) {
            writeTourProgress(user.id, screenTourKey, {
              version: screenVersion,
              status: event.reason,
            });
          }
        }
      }
    },
    [location.pathname, user?.id]
  );

  return (
    <ProductTourProvider tours={tours} onTourClose={handleTourClose}>
      <CrmOverviewAutoStarter />
      {children}
    </ProductTourProvider>
  );
};
