import React, { useMemo, useState } from 'react';
import { Building2, Edit2, RefreshCw } from 'lucide-react';
import { Button, Can, SearchInput } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { StatusBadge } from '@/components/common/StatusBadge';
import { TA_SETUP_MANAGE_PERMISSION } from '../../constants';
import { useTaLegalEntitySettings } from '../../hooks/useTaSetup';
import type { TaLegalEntitySetting } from '../../types';
import { minutesToTime } from '../../utils/timeOffset';
import { YesNoBadge } from '../TaBadges';
import { LegalEntitySettingDrawer } from './LegalEntitySettingDrawer';

const norm = (s: string | null | undefined) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();

type SettingRow = Omit<TaLegalEntitySetting, 'id'> & { id: string };

interface Props {
  searchTerm: string;
  onSearchChange: (q: string) => void;
}

const cellText = 'text-xs text-slate-700 dark:text-slate-200';

/** Tab "Cài đặt pháp nhân": một dòng / pháp nhân xem được, pháp nhân chưa cài đặt hiển thị giá trị mặc định. */
export const LegalEntitySettingsTab: React.FC<Props> = ({ searchTerm, onSearchChange }) => {
  const { data = [], isLoading, isFetching, isError, error, refetch } = useTaLegalEntitySettings();
  const [editingId, setEditingId] = useState<string | null>(null);

  const rows = useMemo(() => {
    const q = norm(searchTerm.trim());
    // DataGrid cần khoá `id` dạng chuỗi — dùng id pháp nhân (bản ghi cài đặt có thể chưa tồn tại).
    const list = data.map((r): SettingRow => ({ ...r, id: r.legalEntityId }));
    return q ? list.filter((r) => norm(`${r.legalEntityCode} ${r.legalEntityName}`).includes(q)) : list;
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
      key: 'night',
      header: 'Giờ đêm',
      width: '120px',
      accessorFn: (r) => `${minutesToTime(r.nightStartMinutes)} – ${minutesToTime(r.nightEndMinutes)}`,
      render: (r) => <span className={`font-mono tabular-nums ${cellText}`}>{`${minutesToTime(r.nightStartMinutes)} – ${minutesToTime(r.nightEndMinutes)}`}</span>,
    },
    {
      key: 'period',
      header: 'Kỳ công từ ngày',
      width: '120px',
      align: 'center',
      accessorFn: (r) => r.periodStartDay,
      render: (r) => <span className={`font-mono tabular-nums ${cellText}`}>{r.periodStartDay}</span>,
    },
    {
      key: 'confirm',
      header: 'Xác nhận công',
      width: '110px',
      accessorFn: (r) => r.confirmationDays,
      render: (r) => <span className={`tabular-nums ${cellText}`}>{r.confirmationDays} ngày</span>,
    },
    {
      key: 'compOff',
      header: 'Nghỉ bù',
      width: '170px',
      accessorFn: (r) => (r.compOffEnabled ? (r.compOffExpiryMonths ? `Có · hạn ${r.compOffExpiryMonths} tháng` : 'Có · không hết hạn') : 'Không'),
      render: (r) => (
        <span className="inline-flex items-center gap-1.5">
          <YesNoBadge value={r.compOffEnabled} />
          {r.compOffEnabled && (
            <span className={`whitespace-nowrap ${cellText}`}>{r.compOffExpiryMonths ? `hạn ${r.compOffExpiryMonths} tháng` : 'không hết hạn'}</span>
          )}
        </span>
      ),
    },
    {
      key: 'otLate',
      header: 'OT bổ sung',
      width: '100px',
      accessorFn: (r) => r.otLateRegistrationDays,
      render: (r) => <span className={`tabular-nums ${cellText}`}>{r.otLateRegistrationDays} ngày</span>,
    },
    {
      key: 'photo',
      header: 'Ảnh mobile',
      width: '110px',
      accessorFn: (r) => (r.mobilePhotoRequired ? 'Bắt buộc' : 'Không'),
      render: (r) => <YesNoBadge value={r.mobilePhotoRequired} yes="Bắt buộc" no="Không" />,
    },
    {
      key: 'calendar',
      header: 'Lịch nghỉ lễ',
      minWidth: '160px',
      accessorFn: (r) => r.defaultCalendarName ?? '',
      render: (r) =>
        r.defaultCalendarName ? (
          <span className={`truncate ${cellText}`} title={r.defaultCalendarName}>{r.defaultCalendarName}</span>
        ) : (
          <span className="text-xs text-slate-400 dark:text-slate-500" title="Theo lịch mặc định của hệ thống">Mặc định hệ thống</span>
        ),
    },
    {
      key: 'actions',
      header: '',
      width: '56px',
      align: 'right',
      stickyRight: true,
      render: (r) => (
        <Can permission={TA_SETUP_MANAGE_PERMISSION}>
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
    <>
      <DataGrid
        columns={columns}
        data={rows}
        rowKey={(r) => r.legalEntityId}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được cài đặt pháp nhân"
        density="compact"
        stickyHeader
        gridStorageKey="ta-setup-legal-entity-settings"
        toolbarExtraLeft={
          <div className="w-40 shrink-0 sm:w-44 xl:w-60">
            <SearchInput value={searchTerm} onChange={onSearchChange} onClear={() => onSearchChange('')} placeholder="Tìm pháp nhân…" aria-label="Tìm pháp nhân" />
          </div>
        }
        toolbarExtraRight={
          <Button variant="outline" size="sm" className="w-8 shrink-0 px-0" title="Làm mới cài đặt pháp nhân" aria-label="Làm mới cài đặt pháp nhân" onClick={() => refetch()}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          </Button>
        }
        emptyIcon={<Building2 className="h-6 w-6" />}
        emptyTitle={searchTerm ? 'Không có pháp nhân khớp tìm kiếm' : 'Không có pháp nhân nào trong phạm vi của bạn'}
        emptyDescription={
          searchTerm
            ? 'Thử từ khoá khác hoặc xoá tìm kiếm.'
            : 'Cài đặt chấm công được khai báo theo từng pháp nhân mà bạn được phân quyền xem.'
        }
        emptyAction={
          searchTerm ? (
            <Button size="sm" variant="outline" onClick={() => onSearchChange('')}>
              Xoá tìm kiếm
            </Button>
          ) : undefined
        }
      />
      <LegalEntitySettingDrawer isOpen={Boolean(editingId)} onClose={() => setEditingId(null)} setting={editing} />
    </>
  );
};
