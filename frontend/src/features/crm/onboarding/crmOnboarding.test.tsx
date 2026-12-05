import { beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { productTourRegistry, useProductTourStore } from '@/components/common/onboarding';
import { useAuthStore } from '@/stores/authStore';
import { COMM_PERMISSIONS } from '@/features/comm/types';
import { CRM_PERMISSIONS } from '../types';
import {
  buildCrmToursForUser,
  CRM_LEAD_DETAIL_TOUR,
  CRM_LEADS_LIST_TOUR,
  CRM_OVERVIEW_TOUR,
  CRM_TOUR_KEYS,
  CRM_TOUR_VERSION_MAP,
  filterTourForUser,
  getScreenTourKeyForRoute,
  isCrmOrCommRoute,
  isPublicTourExcludedRoute,
  shouldAutoStartCrmTour,
} from './crmTours';
import { CrmTourButton } from './CrmTourButton';
import { CrmTourProvider } from './CrmTourProvider';
import { clearLastAutoStartedTourMeta, useCrmAutoTour } from './useCrmAutoTour';
import { readTourProgress, writeTourProgress } from './tourProgress';

describe('crmTours permission filtering & route decisions', () => {
  it('filters out send-message and create-lead steps when permissions are missing', () => {
    const noPerms = () => false;
    const overview = filterTourForUser(CRM_OVERVIEW_TOUR, noPerms);
    expect(overview).not.toBeNull();
    expect(overview!.steps.some((s) => s.id === 'send-message')).toBe(false);

    const detail = filterTourForUser(CRM_LEAD_DETAIL_TOUR, noPerms);
    expect(detail).not.toBeNull();
    expect(detail!.steps.some((s) => s.id === 'send-message')).toBe(false);

    const leadsList = filterTourForUser(CRM_LEADS_LIST_TOUR, noPerms);
    expect(leadsList).not.toBeNull();
    expect(leadsList!.steps.some((s) => s.id === 'create-lead')).toBe(false);

    const fullPerms = (p: string) => p === COMM_PERMISSIONS.messageSend || p === CRM_PERMISSIONS.leadCreate;
    expect(filterTourForUser(CRM_OVERVIEW_TOUR, fullPerms)!.steps.some((s) => s.id === 'send-message')).toBe(true);
    expect(filterTourForUser(CRM_LEAD_DETAIL_TOUR, fullPerms)!.steps.some((s) => s.id === 'send-message')).toBe(true);
    expect(filterTourForUser(CRM_LEADS_LIST_TOUR, fullPerms)!.steps.some((s) => s.id === 'create-lead')).toBe(true);

    const built = buildCrmToursForUser(fullPerms);
    expect(built.map((t) => t.tourKey)).toEqual([
      CRM_TOUR_KEYS.overview,
      CRM_TOUR_KEYS.leadsList,
      CRM_TOUR_KEYS.leadDetail,
      CRM_TOUR_KEYS.opportunitiesBoard,
    ]);
  });

  it('classifies CRM/Comm routes, screen routes, and excluded public routes accurately', () => {
    expect(isCrmOrCommRoute('/crm/leads')).toBe(true);
    expect(isCrmOrCommRoute('/crm/leads/abc-123')).toBe(true);
    expect(isCrmOrCommRoute('/crm/opportunities')).toBe(true);
    expect(isCrmOrCommRoute('/comm/inbox')).toBe(true);
    expect(isCrmOrCommRoute('/hrm/employees')).toBe(false);

    expect(isPublicTourExcludedRoute('/login')).toBe(true);
    expect(isPublicTourExcludedRoute('/login/sso-callback')).toBe(true);
    expect(isPublicTourExcludedRoute('/p/unsubscribe/token-xyz')).toBe(true);
    expect(isPublicTourExcludedRoute('/crm/leads')).toBe(false);

    expect(getScreenTourKeyForRoute('/crm/leads')).toBe(CRM_TOUR_KEYS.leadsList);
    expect(getScreenTourKeyForRoute('/crm/leads/lead-99')).toBe(CRM_TOUR_KEYS.leadDetail);
    expect(getScreenTourKeyForRoute('/crm/leads/sla')).toBeNull();
    expect(getScreenTourKeyForRoute('/crm/opportunities')).toBe(CRM_TOUR_KEYS.opportunitiesBoard);
    expect(getScreenTourKeyForRoute('/comm/inbox')).toBeNull();
  });

  it('decides auto-start correctly for overview vs screen tours, modals, and public routes', () => {
    const base = {
      tourKey: CRM_TOUR_KEYS.overview,
      pathname: '/crm/leads',
      userId: 'user-1',
      isAuthenticated: true,
      isTourActive: false,
      hasBlockingOverlay: false,
      ready: true,
      isRegistered: true,
      isSeen: () => false,
    };

    expect(shouldAutoStartCrmTour(base)).toBe(true);
    expect(shouldAutoStartCrmTour({ ...base, pathname: '/comm/messages' })).toBe(true);
    expect(shouldAutoStartCrmTour({ ...base, pathname: '/hrm/employees' })).toBe(false);
    expect(shouldAutoStartCrmTour({ ...base, pathname: '/login' })).toBe(false);
    expect(shouldAutoStartCrmTour({ ...base, pathname: '/p/unsubscribe/tok' })).toBe(false);
    expect(shouldAutoStartCrmTour({ ...base, isTourActive: true })).toBe(false);
    expect(shouldAutoStartCrmTour({ ...base, hasBlockingOverlay: true })).toBe(false);
    expect(shouldAutoStartCrmTour({ ...base, ready: false })).toBe(false);
    expect(shouldAutoStartCrmTour({ ...base, isSeen: () => true })).toBe(false);

    // Tour màn con không tự chạy khi overview chưa xem
    expect(
      shouldAutoStartCrmTour({
        ...base,
        tourKey: CRM_TOUR_KEYS.leadsList,
        isSeen: () => false,
      })
    ).toBe(false);

    // Tour màn con tự chạy khi overview đã xem ở phiên bản hiện tại
    expect(
      shouldAutoStartCrmTour({
        ...base,
        tourKey: CRM_TOUR_KEYS.leadsList,
        isSeen: (key, version) => key === CRM_TOUR_KEYS.overview && version === CRM_TOUR_VERSION_MAP[CRM_TOUR_KEYS.overview],
      })
    ).toBe(true);
  });
});

function MockLeadsScreen() {
  useCrmAutoTour(CRM_TOUR_KEYS.leadsList, { ready: true, delayMs: 0 });
  return (
    <div>
      <div data-tour="crm-leads-views">Views</div>
      <div data-tour="crm-leads-search-filter">Search</div>
      <div data-tour="crm-leads-sla-col">SLA</div>
      <CrmTourButton tourKey={CRM_TOUR_KEYS.leadsList} />
    </div>
  );
}

describe('CrmTourProvider integration', () => {
  beforeEach(() => {
    cleanup();
    window.localStorage.clear();
    productTourRegistry.clear();
    useProductTourStore.getState().close();
    clearLastAutoStartedTourMeta();
    useAuthStore.setState({
      user: {
        id: 'counselor-1',
        username: 'tvv1',
        email: 'tvv1@shd.edu.vn',
        fullName: 'Tư vấn viên 1',
        mustChangePassword: false,
        isAdmin: false,
        permissions: [CRM_PERMISSIONS.leadView],
      },
      token: 'test-token',
      accessToken: 'test-token',
      isAuthenticated: true,
    });
  });

  it('auto-opens overview on first /crm/leads visit, saves dismissal, and allows manual replay via CrmTourButton', async () => {
    render(
      <MemoryRouter initialEntries={['/crm/leads']}>
        <CrmTourProvider>
          <MockLeadsScreen />
        </CrmTourProvider>
      </MemoryRouter>
    );

    expect(await screen.findByRole('dialog')).toHaveTextContent('Chào mừng đến CRM');
    // Không có quyền comm.message.send → chỉ có 8 bước thay vì 9
    expect(screen.getByText('Hướng dẫn CRM · Bước 1/8')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    expect(readTourProgress('counselor-1', CRM_TOUR_KEYS.overview)?.status).toBe('dismissed');
    expect(readTourProgress('counselor-1', CRM_TOUR_KEYS.leadsList)?.status).toBe('dismissed');

    // Mở lại thủ công bằng nút Hướng dẫn
    fireEvent.click(screen.getByRole('button', { name: 'Hướng dẫn' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('View đã lưu');
    expect(screen.getByText('Hướng dẫn danh sách Lead · Bước 1/3')).toBeInTheDocument();
  });

  it('does not auto-start when another modal dialog is already open', async () => {
    writeTourProgress('counselor-1', CRM_TOUR_KEYS.overview, {
      version: CRM_TOUR_VERSION_MAP[CRM_TOUR_KEYS.overview],
      status: 'completed',
    });

    render(
      <MemoryRouter initialEntries={['/crm/leads']}>
        <CrmTourProvider>
          <div role="dialog" aria-modal="true">
            Hộp thoại đang mở
          </div>
          <MockLeadsScreen />
        </CrmTourProvider>
      </MemoryRouter>
    );

    await new Promise((r) => setTimeout(r, 60));
    expect(screen.queryByTestId('product-tour-overlay')).not.toBeInTheDocument();
  });
});
