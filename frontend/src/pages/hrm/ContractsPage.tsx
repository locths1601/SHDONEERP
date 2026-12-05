import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ColumnPicker, HrmDataTable, daysUntil, todayIso, useGridColumns } from './components/columns';
import { CONTRACT_COLUMNS as COLS, CONTRACT_FIRST, CONTRACT_STATUS } from './components/hrmGridColumns';
import {
  FileText,
  Eye,
  Check,
  ChevronDown,
  RefreshCw,
  RotateCcw,
  X,
  Zap,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import { PageContainer, Button, SearchInput, CustomSelect, EmptyState, ChoiceButtons } from '../../components/common';
import { employeeService } from '../../services/employeeService';
import { RecordChangeDrawer } from '@/features/hrm-actions/components/RecordChangeDrawer';
import { TerminateEmploymentModal } from '@/features/hrm-profile/components/TerminateEmploymentModal';
import { useAuthStore } from '@/stores/authStore';
import type { EnterpriseContractItem } from '@/types/employee';
import { employeeProfilePath } from '@/features/hrm-profile/api';
import { QueryErrorState, TableSkeleton } from '@/components/common/QueryState';
import { useLegalEntityLookup } from '@/features/hrm-shared/useLegalEntityLookup';
import { useUrlState } from '@/hooks/useUrlState';

export const ContractsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useUrlState('q');
  const [legalEntityId, setLegalEntityId] = useUrlState('le');
  const [filterKind, setFilterKind] = useUrlState('filter', 'all');
  const [renewFor, setRenewFor] = useState<EnterpriseContractItem | null>(null);
  const [terminateFor, setTerminateFor] = useState<EnterpriseContractItem | null>(null);
  // Thẻ "Nghỉ việc" trong ngăn Ghi nhận thay đổi chỉ hiện khi có quyền tạo hồ sơ nghỉ việc (POST /offboarding)
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canTerminate = hasPermission('hrm.offboarding.manage');
  const canCreateAction = hasPermission('hrm.action.create');

  // Load Legal Entities for Filter
  const { data: legalEntities = [] } = useLegalEntityLookup();

  const legalEntityOptions = [
    { value: '', label: 'Tất cả pháp nhân' },
    ...legalEntities.map((le) => ({ value: le.id, label: le.name })),
  ];

  // Query Enterprise Contracts
  const { data: contracts = [], isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['hrm-enterprise-contracts', legalEntityId, searchTerm],
    queryFn: () => employeeService.getContracts({ legalEntityId: legalEntityId || undefined, searchTerm: searchTerm || undefined }),
  });

  const today = todayIso();

  // Thống kê chỉ tính HĐ còn giá trị (bỏ HĐ đã hủy / chưa ký), theo nhóm loại HĐ máy chủ trả về
  const validContracts = contracts.filter((c) => c.status !== 'Cancelled' && c.status !== 'Draft');
  const totalContracts = validContracts.length;
  const indefiniteCount = validContracts.filter((c) => c.contractCategory === 'Indefinite').length;
  const definiteCount = validContracts.filter((c) => c.contractCategory === 'FixedTerm').length;
  const probationCount = validContracts.filter((c) => c.contractCategory === 'Probation').length;
  const expiringCount = validContracts.filter((c) => c.effectiveTo && c.status !== 'Terminated' && daysUntil(c.effectiveTo, today) <= 30).length;
  const unsignedCount = contracts.filter((c) => c.status === 'Draft').length;

  const filteredContracts = useMemo(() => {
    switch (filterKind) {
      case 'expiring':
        return validContracts.filter((c) => c.effectiveTo && c.status !== 'Terminated' && daysUntil(c.effectiveTo, today) <= 30);
      case 'unsigned':
        return contracts.filter((c) => c.status === 'Draft');
      case 'Probation':
      case 'FixedTerm':
      case 'Indefinite':
        return validContracts.filter((c) => c.contractCategory === filterKind);
      default:
        return contracts;
    }
  }, [contracts, validContracts, filterKind, today]);

  const hasFilters = Boolean(searchTerm || legalEntityId || (filterKind && filterKind !== 'all'));
  const resetFilters = () => {
    setSearchTerm('');
    setLegalEntityId('');
    setFilterKind('all');
  };

  const CONTRACT_TABS: { id: string; label: string; count: number }[] = [
    { id: 'all', label: 'Tất cả', count: totalContracts },
    { id: 'Indefinite', label: 'Không thời hạn', count: indefiniteCount },
    { id: 'FixedTerm', label: 'Có thời hạn', count: definiteCount },
    { id: 'Probation', label: 'Thử việc', count: probationCount },
  ];
  const ALERT_OPTIONS: { id: string; label: string; count: number; dotClass: string }[] = [
    { id: 'expiring', label: 'Sắp / quá hạn ≤ 30 ngày', count: expiringCount, dotClass: 'bg-amber-500' },
    { id: 'unsigned', label: 'Chưa ký (bản nháp)', count: unsignedCount, dotClass: 'bg-rose-500' },
  ];
  const activeAlert = ALERT_OPTIONS.find((a) => a.id === filterKind);
  const totalAlerts = expiringCount + unsignedCount;

  const grid = useGridColumns('shd.hrm.contracts.columns.v2', COLS);
  const showGrid = !isLoading && !isError && filteredContracts.length > 0;

  const toolbarLeft = (
    <>
      <ChoiceButtons
        size="sm"
        ariaLabel="Nhóm loại hợp đồng"
        className="shrink-0"
        value={CONTRACT_TABS.some((t) => t.id === filterKind) ? filterKind : ''}
        onChange={setFilterKind}
        options={CONTRACT_TABS.map((t) => ({ value: t.id, label: t.count > 0 ? `${t.label} (${t.count})` : t.label }))}
      />

      <span role="separator" aria-orientation="vertical" className="h-4 w-0 shrink-0 border-l border-slate-200 dark:border-slate-700" />

      <div className="w-44 shrink-0 sm:w-52 xl:w-64">
        <SearchInput
          placeholder="Số HĐ, mã NV, họ tên…"
          value={searchTerm}
          onChange={(val) => setSearchTerm(val)}
          onClear={() => setSearchTerm('')}
          className="bg-slate-50/70 dark:bg-slate-800/50"
        />
      </div>

      <div className="w-40 shrink-0 xl:w-52">
        <CustomSelect
          size="sm"
          ariaLabel="Pháp nhân"
          value={legalEntityId}
          onChange={(val) => setLegalEntityId(val)}
          options={legalEntityOptions}
        />
      </div>

      <div className="inline-flex shrink-0 items-center">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className={`inline-flex h-[26px] items-center gap-1.5 whitespace-nowrap text-xs transition-colors cursor-pointer ${
                activeAlert
                  ? 'rounded-l-md border border-r-0 border-amber-400 bg-amber-50 px-2.5 font-semibold text-amber-900 hover:bg-amber-100/80 dark:border-amber-500/70 dark:bg-amber-950/50 dark:text-amber-200'
                  : 'rounded-md border border-dashed border-amber-300/90 bg-amber-50/50 px-2.5 font-medium text-amber-800 hover:border-amber-400 hover:bg-amber-100/60 dark:border-amber-700/60 dark:bg-amber-950/25 dark:text-amber-300 dark:hover:bg-amber-950/45'
              }`}
            >
              <Zap className="h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-400" aria-hidden="true" />
              <span>{activeAlert ? activeAlert.label : 'Cần xử lý'}</span>
              {!activeAlert && totalAlerts > 0 && (
                <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                  {totalAlerts}
                </span>
              )}
              <ChevronDown className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            <DropdownMenuLabel className="text-[11px] uppercase tracking-wider text-slate-400">
              Hợp đồng cần chú ý
            </DropdownMenuLabel>
            {ALERT_OPTIONS.map((opt) => {
              const selected = filterKind === opt.id;
              return (
                <DropdownMenuItem
                  key={opt.id}
                  onSelect={() => setFilterKind(selected ? 'all' : opt.id)}
                  className="flex items-center justify-between gap-2 text-xs cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${opt.dotClass}`} aria-hidden="true" />
                    <span className={selected ? 'font-semibold text-blue-700 dark:text-sky-300' : ''}>{opt.label}</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">{opt.count}</span>
                    {selected && <Check className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />}
                  </span>
                </DropdownMenuItem>
              );
            })}
            {activeAlert && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setFilterKind('all')} className="text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  Bỏ lọc cảnh báo
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {activeAlert && (
          <button
            type="button"
            onClick={() => setFilterKind('all')}
            title="Bỏ lọc cảnh báo"
            aria-label="Bỏ lọc cảnh báo"
            className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-r-md border border-amber-400 bg-amber-50 text-amber-700 hover:bg-amber-200/70 hover:text-rose-700 dark:border-amber-500/70 dark:bg-amber-950/50 dark:text-amber-300 cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>
    </>
  );

  const toolbarRight = (
    <div className="flex shrink-0 items-center gap-1 border-l border-slate-100 pl-2 dark:border-slate-800">
      {hasFilters && (
        <Button
          variant="ghost"
          size="sm"
          onClick={resetFilters}
          title="Xóa toàn bộ bộ lọc"
          aria-label="Xóa toàn bộ bộ lọc"
          className="shrink-0 gap-1 px-2 text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-950/40"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Xóa lọc</span>
        </Button>
      )}
      <ColumnPicker columns={COLS} state={grid} />
      <Button
        variant="ghost"
        size="icon"
        onClick={() => refetch()}
        disabled={isFetching}
        className="h-[26px] w-[26px] text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        title="Làm mới dữ liệu"
        aria-label="Làm mới dữ liệu"
      >
        <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
      </Button>
    </div>
  );

  return (
    <PageContainer
      compact
      title="Hợp đồng & phụ lục"
      subtitle="Theo dõi hiệu lực, thời hạn, loại hợp đồng và phụ lục sửa đổi của toàn bộ nhân sự."
      headerMeta={<span className="whitespace-nowrap text-xs tabular-nums text-slate-500 dark:text-slate-400">{filteredContracts.length.toLocaleString('vi-VN')} hợp đồng</span>}
      breadcrumbs={[
        { label: 'Trang chủ', href: '/' },
        { label: 'Nhân sự (HRM)', href: '/hrm' },
        { label: 'Hợp đồng & phụ lục' },
      ]}
    >
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        {/* Thanh công cụ phẳng gắn liền đầu bảng (Phương án A — Quy tắc 2 Hàng) */}
        {/* Quy tắc 2 hàng: khi có lưới, bộ lọc nằm trong toolbar của lưới (toolbarExtraLeft/Right) để không sinh hàng icon thứ 3;
            đang tải / lỗi / trống thì hiện thanh riêng. */}
        {!showGrid && (
          <div
            role="toolbar"
            aria-label="Bộ lọc hợp đồng"
            className="flex min-w-0 flex-nowrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-3 py-2 short:py-1.5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto scrollbar-none py-0.5">{toolbarLeft}</div>
            {toolbarRight}
          </div>
        )}

        {/* Table of Contracts */}
        <div>
          {isLoading ? (
            <TableSkeleton />
          ) : isError ? (
            <QueryErrorState error={error} onRetry={() => refetch()} />
          ) : filteredContracts.length === 0 ? (
            <EmptyState
              icon={<FileText className="w-6 h-6" />}
              title={hasFilters ? 'Không tìm thấy hợp đồng phù hợp' : 'Chưa có hợp đồng lao động nào'}
              description={
                hasFilters
                  ? 'Không có hợp đồng nào khớp với từ khóa hoặc bộ lọc đang chọn.'
                  : 'Hợp đồng lao động sẽ xuất hiện khi tiếp nhận nhân sự hoặc ký hợp đồng trên hồ sơ.'
              }
              action={
                hasFilters ? (
                  <Button variant="outline" size="sm" onClick={resetFilters}>Xóa bộ lọc</Button>
                ) : (
                  <Button variant="outline" size="sm" onClick={() => navigate('/hrm/employees')}>Mở danh sách nhân sự</Button>
                )
              }
            />
          ) : (
            <HrmDataTable fit
              toolbarExtraLeft={toolbarLeft}
              toolbarExtraRight={toolbarRight}
              rows={filteredContracts} rowKey={(c) => c.id} first={CONTRACT_FIRST} columns={grid.visible}
              onRowClick={(c) => navigate(`${employeeProfilePath(c.employeeId)}?tab=legal`)}
              last={[CONTRACT_STATUS, { label: 'Thao tác', align: 'right', render: (c) => {
                const canQuickRenew = canCreateAction && Boolean(c.effectiveTo && !['Cancelled', 'Draft', 'Terminated'].includes(c.status) && daysUntil(c.effectiveTo, today) <= 30);
                return (
                  <span className="inline-flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                    {/* Cột thao tác hẹp (110px): có nút chính thì bỏ nút mở hồ sơ — bấm dòng đã mở hồ sơ */}
                    {canQuickRenew ? (
                      <Button size="xs" variant="outline" onClick={() => setRenewFor(c)}>
                        Ký tiếp
                      </Button>
                    ) : (
                    <Button variant="ghost" size="xs" className="px-1.5 text-blue-700 hover:bg-blue-50 dark:text-sky-400 dark:hover:bg-slate-800" title="Mở hồ sơ nhân sự" aria-label="Mở hồ sơ nhân sự"
                      onClick={() => navigate(`${employeeProfilePath(c.employeeId)}?tab=legal`)}>
                      <Eye className="h-3.5 w-3.5" />
                    </Button>
                    )}
                  </span>
                );
              } }]} />
          )}
        </div>
      </div>

      {renewFor && (
        <RecordChangeDrawer
          isOpen
          employeeId={renewFor.employeeId}
          initialSystemAction="RENEW_CONTRACT"
          onClose={() => setRenewFor(null)}
          onTerminate={canTerminate ? () => setTerminateFor(renewFor) : undefined}
        />
      )}

      {terminateFor && (
        <TerminateEmploymentModal
          isOpen
          employeeId={terminateFor.employeeId}
          employmentId={terminateFor.employmentId}
          fullName={terminateFor.employeeFullName}
          onClose={() => setTerminateFor(null)}
        />
      )}
    </PageContainer>
  );
};
