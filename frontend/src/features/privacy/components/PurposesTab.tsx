import React, { useMemo, useState } from 'react';
import { Plus, Target } from 'lucide-react';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { useHasPermission } from '@/hooks/usePermission';
import { sortPurposes } from '../helpers';
import { useConsentPurposes } from '../hooks';
import { PRIVACY_PERMISSIONS, type ConsentPurposeDto } from '../types';
import { ActiveBadge, YesNo } from './PrivacyUi';
import { PurposeDrawer } from './PurposeDrawer';

/** Tab "Mục đích" — danh mục mục đích xử lý dữ liệu (privacy.consent.admin). */
export const PurposesTab: React.FC = () => {
  const canEdit = useHasPermission(PRIVACY_PERMISSIONS.admin);
  const q = useConsentPurposes();
  const [drawer, setDrawer] = useState<{ open: boolean; id: string | null }>({ open: false, id: null });
  const rows = useMemo(() => sortPurposes(q.data ?? []), [q.data]);
  const current = drawer.id ? rows.find((p) => p.id === drawer.id) ?? null : null;
  const nextOrder = rows.length ? Math.max(...rows.map((r) => r.displayOrder)) + 10 : 10;

  const columns: Column<ConsentPurposeDto>[] = [
    {
      key: 'code',
      header: 'Mã',
      stickyLeft: true,
      minWidth: '170px',
      accessorFn: (p) => p.code,
      render: (p) => <span className="font-mono text-[13px] font-medium">{p.code}</span>,
    },
    {
      key: 'name',
      header: 'Tên mục đích',
      minWidth: '240px',
      accessorFn: (p) => p.name,
      render: (p) => (
        <div className="min-w-0 leading-tight">
          <div className="text-[13px] truncate" title={p.name}>
            {p.name}
          </div>
          {p.description && (
            <div className="text-[11px] text-slate-500 truncate" title={p.description}>
              {p.description}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'explicit',
      header: 'Yêu cầu đồng ý rõ ràng',
      width: '170px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (p) => (p.requiresExplicitConsent ? 'Có' : 'Không'),
      render: (p) => <YesNo value={p.requiresExplicitConsent} />,
    },
    {
      key: 'brand',
      header: 'Theo thương hiệu',
      width: '140px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (p) => (p.requiresBrand ? 'Có' : 'Không'),
      render: (p) => <YesNo value={p.requiresBrand} />,
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '130px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (p) => (p.isActive ? 'Đang dùng' : 'Ngừng dùng'),
      render: (p) => <ActiveBadge active={p.isActive} />,
    },
    {
      key: 'order',
      header: 'Thứ tự',
      width: '90px',
      align: 'right',
      accessorFn: (p) => p.displayOrder,
      render: (p) => <span className="tabular-nums text-[13px]">{p.displayOrder}</span>,
    },
  ];

  const createBtn = canEdit ? (
    <Button size="sm" icon={Plus} onClick={() => setDrawer({ open: true, id: null })} title="Thêm mục đích" aria-label="Thêm mục đích">
      <span className="hidden sm:inline">Thêm mục đích</span>
    </Button>
  ) : null;

  return (
    <>
      <DataGrid<ConsentPurposeDto>
        gridStorageKey="privacy_purposes"
        columns={columns}
        data={rows}
        rowKey={(p) => p.id}
        isLoading={q.isLoading}
        isError={q.isError}
        error={q.error}
        onRetry={() => q.refetch()}
        errorTitle="Không tải được danh mục mục đích"
        pageSize={50}
        onRowClick={(p) => setDrawer({ open: true, id: p.id })}
        toolbarExtraRight={createBtn}
        rowHighlight={(p) => (!p.isActive ? { className: 'opacity-60' } : null)}
        emptyIcon={<Target className="w-6 h-6" />}
        emptyTitle="Chưa có mục đích nào"
        emptyDescription="Tạo các mục đích như Tư vấn tuyển sinh, Gửi tin ưu đãi, Chăm sóc sau ghi danh để ghi nhận đồng ý theo từng mục đích."
        emptyAction={
          canEdit ? (
            <Button size="sm" icon={Plus} onClick={() => setDrawer({ open: true, id: null })}>
              Thêm mục đích
            </Button>
          ) : undefined
        }
      />
      <PurposeDrawer
        isOpen={drawer.open}
        purpose={current}
        canEdit={canEdit}
        nextDisplayOrder={nextOrder}
        onClose={() => setDrawer({ open: false, id: null })}
        onReload={async () => {
          const res = await q.refetch();
          return res.data?.find((p) => p.id === drawer.id);
        }}
      />
    </>
  );
};
