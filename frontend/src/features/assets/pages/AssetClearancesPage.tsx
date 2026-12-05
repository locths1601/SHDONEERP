import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { BaseDataGrid, type DataGridColumn } from '@/components/common/datagrid/index';
import {
  Button,
  ChoiceButtons,
  CustomSelect,
  Modal,
  MoneyInput,
  PageContainer,
  ServerPagination,
  StatusBadge,
  Textarea,
} from '@/components/common';
import { Can } from '@/components/common/AuthGuards';
import { QueryErrorState } from '@/components/common/QueryState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { useLegalEntityLookup } from '@/features/hrm-shared/useLegalEntityLookup';
import { useUrlQueryState } from '@/hooks/useUrlState';
import { hrmDate, hrmMoney } from '@/lib/hrmFormat';
import { FIELD_LABEL } from '@/lib/controlSize';
import { ASSET_PERMISSIONS, useAssetClearances, useAssetMutations } from '../api';
import { CLEARANCE_STATUS_LABELS, type AssetClearanceItem, type AssetClearanceQuery } from '../types';

const DEFAULTS: AssetClearanceQuery = { pageNumber: 1, pageSize: 25, openOnly: true };
const KINDS = { pageNumber: 'number', pageSize: 'number', openOnly: 'boolean' } as const;
const KEYS: Array<keyof AssetClearanceQuery & string> = [
  'searchTerm',
  'legalEntityId',
  'clearanceStatus',
  'openOnly',
  'pageNumber',
  'pageSize',
];

export const AssetClearancesPage: React.FC = () => {
  const [query, setQuery] = useUrlQueryState<AssetClearanceQuery>(DEFAULTS, KINDS, KEYS);
  const [searchText, setSearchText] = useState(query.searchTerm ?? '');
  const [resolving, setResolving] = useState<AssetClearanceItem | null>(null);
  const [resolutionStatus, setResolutionStatus] = useState<'ReturnedGood' | 'ReturnedDamaged' | 'Compensated' | 'Waived'>('ReturnedGood');
  const [compensationAmount, setCompensationAmount] = useState<number | null>(null);
  const [note, setNote] = useState('');

  const { data: legalEntities = [] } = useLegalEntityLookup();
  const { data, isLoading, isFetching, isError, error, refetch } = useAssetClearances(query);
  const { syncClearances, resolveClearance } = useAssetMutations();

  useEffect(() => {
    const t = window.setTimeout(() => {
      if ((query.searchTerm ?? '') !== searchText.trim()) {
        setQuery({ ...query, searchTerm: searchText.trim() || undefined, pageNumber: 1 });
      }
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchText, query, setQuery]);

  const rows = data?.items ?? [];
  const totalItems = data?.totalItems ?? 0;

  const columns = useMemo<DataGridColumn<AssetClearanceItem>[]>(
    () => [
      {
        id: 'offboardingCaseNumber',
        header: 'Hồ sơ nghỉ việc',
        accessorKey: 'offboardingCaseNumber',
        width: 155,
        pinned: 'left',
        cell: ({ row }) => (
          <div>
            <div className="font-mono text-xs font-semibold text-blue-700 dark:text-sky-400">{row.offboardingCaseNumber}</div>
            <div className="text-[11px] tabular-nums text-muted-foreground">Nghỉ: {hrmDate(row.lastWorkingDay)}</div>
          </div>
        ),
      },
      {
        id: 'employeeName',
        header: 'Nhân sự',
        accessorFn: (r) => `${r.employeeName} (${r.employeeCode})`,
        minWidth: 195,
        cell: ({ row }) => <EmployeeNameTag employeeId={row.employeeId} name={row.employeeName} code={row.employeeCode} />,
      },
      {
        id: 'assetCode',
        header: 'Tài sản cần thu hồi',
        accessorFn: (r) => `${r.assetCode} ${r.assetName}`,
        minWidth: 220,
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="truncate font-medium">
              <span className="mr-1.5 font-mono text-xs text-blue-700 dark:text-sky-400">{row.assetCode}</span>
              {row.assetName}
            </div>
            <div className="text-[11px] text-muted-foreground">
              SL: {row.allocatedQuantity}
              {row.serialNumber ? ` · SN: ${row.serialNumber}` : ''}
            </div>
          </div>
        ),
      },
      {
        id: 'clearanceStatus',
        header: 'Trạng thái thu hồi',
        accessorKey: 'clearanceStatus',
        width: 165,
        cell: ({ row }) => (
          <StatusBadge
            status={row.clearanceStatus}
            label={CLEARANCE_STATUS_LABELS[row.clearanceStatus] ?? row.clearanceStatus}
            size="sm"
          />
        ),
      },
      {
        id: 'compensationAmount',
        header: 'Bồi thường',
        accessorKey: 'compensationAmount',
        width: 130,
        align: 'right',
        cell: ({ row }) => (
          <span className="text-xs tabular-nums">
            {row.compensationAmount != null && row.compensationAmount > 0 ? hrmMoney(row.compensationAmount) : '—'}
          </span>
        ),
      },
      {
        id: 'resolutionNote',
        header: 'Ghi chú xử lý',
        accessorKey: 'resolutionNote',
        minWidth: 180,
      },
    ],
    []
  );

  const openResolveModal = (item: AssetClearanceItem) => {
    setResolving(item);
    setResolutionStatus('ReturnedGood');
    setCompensationAmount(null);
    setNote('');
  };

  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolving) return;
    await resolveClearance.mutateAsync({
      id: resolving.id,
      payload: {
        resolutionStatus,
        compensationAmount: resolutionStatus === 'Compensated' ? compensationAmount : null,
        note: note.trim() || null,
        rowVersionBase64: resolving.rowVersionBase64,
      },
    });
    setResolving(null);
  };

  const errStatus = (error as { status?: number; statusCode?: number } | null);
  if (errStatus?.status === 403 || errStatus?.statusCode === 403) {
    return (
      <PageContainer compact title="Thu hồi tài sản nghỉ việc" breadcrumbs={[{ label: 'Tài sản', href: '/assets' }, { label: 'Thu hồi nghỉ việc' }]}>
        <QueryErrorState error={error} title="Bạn không có quyền quản lý thu hồi tài sản nghỉ việc (asset.clearance.manage)" />
      </PageContainer>
    );
  }

  return (
    <PageContainer
      compact
      title="Thu hồi tài sản nghỉ việc"
      subtitle="Đồng bộ trực tiếp từ hồ sơ nghỉ việc HRM để kiểm soát tài sản nhân sự phải bàn giao trước ngày nghỉ."
      breadcrumbs={[{ label: 'Tài sản', href: '/assets' }, { label: 'Thu hồi nghỉ việc' }]}
      headerMeta={<span className="text-xs text-muted-foreground tabular-nums">({totalItems} mục)</span>}
      actions={
        <Can permission={ASSET_PERMISSIONS.clearanceManage}>
          <Button
            type="button"
            size="sm"
            onClick={() => syncClearances.mutate(query.legalEntityId)}
            isLoading={syncClearances.isPending}
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            Đồng bộ từ HRM Nghỉ việc
          </Button>
        </Can>
      }
    >
      <BaseDataGrid<AssetClearanceItem>
        data={rows}
        columns={columns}
        keyExtractor={(r) => r.id}
        gridStorageKey="assets_clearances_list"
        defaultRowHeight="normal"
        showColumnLetters
        enableExcelMode
        enablePagination={false}
        loading={isLoading}
        isError={isError}
        errorMessage={(error as { message?: string } | null)?.message ?? 'Không tải được danh sách thu hồi.'}
        onRetry={() => refetch()}
        emptyText="Không có tài sản nào đang chờ thu hồi theo bộ lọc hiện tại."
        searchQuery={searchText}
        onSearchQueryChange={setSearchText}
        onRefresh={() => refetch()}
        className="min-h-[360px] max-h-[calc(100dvh-200px)] short:min-h-[240px] short:max-h-[calc(100dvh-72px)]"
        toolbarExtraLeft={
          <div className="flex items-center gap-2 shrink-0">
            <CustomSelect
              size="sm"
              isClearable
              ariaLabel="Pháp nhân"
              placeholder="Mọi pháp nhân"
              containerClassName="w-36 sm:w-44"
              value={query.legalEntityId ?? ''}
              onChange={(v) => setQuery({ ...query, legalEntityId: v || undefined, pageNumber: 1 })}
              options={legalEntities.map((le) => ({ value: le.id, label: le.name }))}
            />
            <Button
              type="button"
              size="sm"
              variant={query.openOnly ? 'primary' : 'outline'}
              onClick={() => setQuery({ ...query, openOnly: !query.openOnly, pageNumber: 1 })}
            >
              Chỉ hiện chờ thu hồi
            </Button>
          </div>
        }
        renderRowActions={(row) =>
          row.clearanceStatus === 'PendingReturn' ? (
            <Can permission={ASSET_PERMISSIONS.clearanceManage}>
              <Button type="button" size="xs" onClick={() => openResolveModal(row)}>
                <ShieldCheck className="mr-1 h-3 w-3" />
                Xử lý
              </Button>
            </Can>
          ) : null
        }
        footerSummary={() => (
          <ServerPagination
            page={query.pageNumber}
            pageSize={query.pageSize}
            totalItems={totalItems}
            isFetching={isFetching}
            itemLabel="hạng mục"
            onPageChange={(page) => setQuery({ ...query, pageNumber: page })}
            onPageSizeChange={(pageSize) => setQuery({ ...query, pageSize, pageNumber: 1 })}
          />
        )}
      />

      <Modal
        isOpen={Boolean(resolving)}
        onClose={() => setResolving(null)}
        title={`Xử lý thu hồi — ${resolving?.assetCode ?? ''}`}
        description={resolving ? `${resolving.employeeName} (${resolving.employeeCode}) · Hồ sơ ${resolving.offboardingCaseNumber}` : ''}
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="md" onClick={() => setResolving(null)}>
              Hủy
            </Button>
            <Button type="submit" form="clearance-resolve-form" size="md" isLoading={resolveClearance.isPending}>
              Xác nhận hoàn tất
            </Button>
          </div>
        }
      >
        <form id="clearance-resolve-form" onSubmit={handleResolveSubmit} className="space-y-3">
          <div>
            <span className={FIELD_LABEL}>Kết quả thu hồi</span>
            <ChoiceButtons
              value={resolutionStatus}
              onChange={(v) => setResolutionStatus(v as typeof resolutionStatus)}
              options={[
                { value: 'ReturnedGood', label: 'Đã trả đủ (tốt)' },
                { value: 'ReturnedDamaged', label: 'Trả bị hỏng (bảo trì)' },
                { value: 'Compensated', label: 'Mất / Bồi thường' },
                { value: 'Waived', label: 'Miễn thu hồi' },
              ]}
            />
          </div>
          {resolutionStatus === 'Compensated' && (
            <MoneyInput label="Số tiền bồi thường (VNĐ)" value={compensationAmount} onChange={setCompensationAmount} />
          )}
          <Textarea
            label={resolutionStatus === 'Waived' ? 'Lý do miễn thu hồi *' : 'Ghi chú biên bản thu hồi'}
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Nhập ghi chú tình trạng thiết bị, phụ kiện..."
          />
        </form>
      </Modal>
    </PageContainer>
  );
};
