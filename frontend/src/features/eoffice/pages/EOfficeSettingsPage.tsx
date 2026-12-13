import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, Edit2, RefreshCw } from 'lucide-react';
import { Button, Can, PageContainer, SearchInput, Tabs } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { StatusBadge } from '@/components/common/StatusBadge';
import { LegalEntitySettingDrawer } from '../components/LegalEntitySettingDrawer';
import { EOFFICE_PERMISSIONS } from '../constants';
import { useEOfficeLegalEntitySettings } from '../hooks/useEOfficeSettings';
import type { EOfficeLegalEntitySetting } from '../types';
import { minutesToTime } from '../utils/time';
import { NewsfeedCategoriesPanel } from '../newsfeed/components/NewsfeedCategoriesPanel';
import { CalendarEventTypesPanel } from '../calendar/components/CalendarSettingsPanels';
import { DocumentBooksPanel, DocumentTypesPanel } from '../documents/components/DocumentSettingsPanels';

const norm = (s: string | null | undefined) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();

type SettingRow = Omit<EOfficeLegalEntitySetting, 'id'> & { id: string };

const cellText = 'text-xs text-slate-700 dark:text-slate-200';

/** Thiết lập Văn phòng số (EO-01): một dòng / pháp nhân được quản lý; pháp nhân chưa cài đặt hiện giá trị mặc định. */
export const EOfficeSettingsPage: React.FC = () => {
  const { data = [], isLoading, isFetching, isError, error, refetch } = useEOfficeLegalEntitySettings();
  const [params, setParams] = useSearchParams();
  const requestedTab = params.get('tab');
  const tab = requestedTab === 'newsfeed-categories' || requestedTab === 'calendar-event-types' || requestedTab === 'document-books' || requestedTab === 'document-types'
    ? requestedTab
    : 'legal-entities';
  const [searchTerm, setSearchTerm] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);

  const rows = useMemo(() => {
    const q = norm(searchTerm.trim());
    // DataGrid cần khoá `id` dạng chuỗi — dùng id pháp nhân (bản ghi cài đặt có thể chưa tồn tại).
    const list = data.map((r): SettingRow => ({ ...r, id: r.legalEntityId }));
    return q ? list.filter((r) => norm(`${r.legalEntityCode} ${r.legalEntityName} ${r.unitAbbreviation ?? ''}`).includes(q)) : list;
  }, [data, searchTerm]);
  const editing = useMemo(() => data.find((r) => r.legalEntityId === editingId) ?? null, [data, editingId]);

  const columns: Column<SettingRow>[] = [
    {
      key: 'legalEntity',
      header: 'Pháp nhân',
      minWidth: '220px',
      accessorFn: (r) => `${r.legalEntityCode} ${r.legalEntityName}`,
      render: (r) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-slate-800 dark:text-slate-100" title={r.legalEntityName}>{r.legalEntityName}</div>
          <div className="font-mono text-2xs text-slate-500 dark:text-slate-400">{r.legalEntityCode}</div>
        </div>
      ),
    },
    {
      key: 'hasSetting',
      header: 'Trạng thái',
      width: '120px',
      accessorFn: (r) => (r.hasSetting ? 'Đã cài đặt' : 'Mặc định'),
      render: (r) =>
        r.hasSetting ? (
          <StatusBadge status="Configured" label="Đã cài đặt" tone="success" size="sm" />
        ) : (
          <span title="Chưa lưu cài đặt riêng — đang dùng giá trị mặc định của hệ thống">
            <StatusBadge status="Default" label="Mặc định" tone="neutral" size="sm" />
          </span>
        ),
    },
    {
      key: 'unitAbbreviation',
      header: 'Mã viết tắt đơn vị',
      width: '160px',
      accessorFn: (r) => r.unitAbbreviation ?? '',
      render: (r) =>
        r.unitAbbreviation ? (
          <span className={`font-mono ${cellText}`}>{r.unitAbbreviation}</span>
        ) : (
          <span className="text-xs text-amber-700 dark:text-amber-400" title="Văn thư chưa ghép được số ký hiệu văn bản cho pháp nhân này">
            Chưa khai báo
          </span>
        ),
    },
    {
      key: 'booking',
      header: 'Khung giờ đặt phòng',
      width: '160px',
      accessorFn: (r) => `${minutesToTime(r.roomBookingStartMinutes)} – ${minutesToTime(r.roomBookingEndMinutes)}`,
      render: (r) => (
        <span className={`font-mono tabular-nums ${cellText}`}>
          {`${minutesToTime(r.roomBookingStartMinutes)} – ${minutesToTime(r.roomBookingEndMinutes)}`}
        </span>
      ),
    },
    {
      key: 'newsfeed',
      header: 'Bảng tin',
      width: '150px',
      accessorFn: (r) => (r.newsfeedRequireApproval ? 'Cần duyệt' : 'Đăng ngay'),
      render: (r) => (
        <span
          title={`${r.newsfeedRequireApproval ? 'Bài cần duyệt' : 'Bài đăng ngay, không duyệt'}${r.newsfeedRequireApproval && r.newsfeedApproverSelfPublish ? '; người duyệt tự đăng' : ''}; ${r.newsfeedAllowComments ? 'cho bình luận' : 'tắt bình luận'}`}
          className="inline-flex items-center gap-1"
        >
          <StatusBadge status={r.newsfeedRequireApproval ? 'Review' : 'Direct'} label={r.newsfeedRequireApproval ? 'Cần duyệt' : 'Đăng ngay'} tone={r.newsfeedRequireApproval ? 'info' : 'warning'} size="sm" />
          {!r.newsfeedAllowComments && <span className="text-2xs text-slate-500">Tắt bình luận</span>}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      width: '56px',
      align: 'right',
      stickyRight: true,
      render: (r) => (
        <Can permission={EOFFICE_PERMISSIONS.settingManage}>
          <Button
            variant="ghost"
            size="xs"
            className="w-7 px-0"
            title={`Sửa cài đặt ${r.legalEntityName}`}
            aria-label={`Sửa cài đặt ${r.legalEntityName}`}
            onClick={() => setEditingId(r.legalEntityId)}
          >
            <Edit2 className="h-3.5 w-3.5" />
          </Button>
        </Can>
      ),
    },
  ];

  return (
    <PageContainer
      compact
      title="Thiết lập Văn phòng số"
      subtitle="Cài đặt chung theo pháp nhân (mã viết tắt đơn vị, khung giờ đặt phòng họp, duyệt và bình luận Bảng tin), danh mục Bảng tin, loại sự kiện của Lịch công tác, sổ và loại văn bản của Văn thư"
      breadcrumbs={[{ label: 'Văn phòng số' }, { label: 'Thiết lập' }]}
      actions={
        // Khung min-w-0: dãy tab tự cuộn ngang trên màn hẹp thay vì đẩy rộng cả trang.
        <div className="min-w-0 max-w-full">
        <Tabs
          size="sm"
          activeTab={tab}
          onChange={(id) => setParams(id === 'legal-entities' ? {} : { tab: id }, { replace: true })}
          tabs={[
            { id: 'legal-entities', label: 'Theo pháp nhân', shortLabel: 'Pháp nhân' },
            { id: 'newsfeed-categories', label: 'Danh mục Bảng tin', shortLabel: 'Danh mục' },
            { id: 'calendar-event-types', label: 'Loại sự kiện lịch', shortLabel: 'Loại lịch' },
            { id: 'document-books', label: 'Sổ văn bản', shortLabel: 'Sổ VB' },
            { id: 'document-types', label: 'Loại văn bản', shortLabel: 'Loại VB' },
          ]}
        />
        </div>
      }
    >
      {tab === 'newsfeed-categories' ? <NewsfeedCategoriesPanel /> : tab === 'calendar-event-types' ? <CalendarEventTypesPanel />
        : tab === 'document-books' ? <DocumentBooksPanel /> : tab === 'document-types' ? <DocumentTypesPanel /> : (
      <DataGrid
        columns={columns}
        data={rows}
        rowKey={(r) => r.legalEntityId}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được cài đặt Văn phòng số"
        density="compact"
        stickyHeader
        gridStorageKey="eoffice-settings-legal-entities"
        toolbarExtraLeft={
          <div className="w-40 shrink-0 sm:w-44 xl:w-60">
            <SearchInput
              value={searchTerm}
              onChange={setSearchTerm}
              onClear={() => setSearchTerm('')}
              placeholder="Tìm pháp nhân…"
              aria-label="Tìm pháp nhân"
            />
          </div>
        }
        toolbarExtraRight={
          <Button
            variant="outline"
            size="sm"
            className="w-8 shrink-0 px-0"
            title="Làm mới cài đặt"
            aria-label="Làm mới cài đặt"
            onClick={() => refetch()}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          </Button>
        }
        emptyIcon={<Building2 className="h-6 w-6" />}
        emptyTitle={searchTerm ? 'Không có pháp nhân khớp tìm kiếm' : 'Không có pháp nhân nào trong phạm vi của bạn'}
        emptyDescription={
          searchTerm
            ? 'Thử từ khoá khác hoặc xoá tìm kiếm.'
            : 'Cài đặt Văn phòng số khai báo theo từng pháp nhân mà bạn được phân quyền thiết lập.'
        }
        emptyAction={
          searchTerm ? (
            <Button size="sm" variant="outline" onClick={() => setSearchTerm('')}>
              Xoá tìm kiếm
            </Button>
          ) : undefined
        }
      />
      )}
      <LegalEntitySettingDrawer isOpen={Boolean(editingId)} onClose={() => setEditingId(null)} setting={editing} />
    </PageContainer>
  );
};
