import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ColumnPicker, HrmDataTable, useGridColumns } from './components/columns';
import { COMPENSATION_COLUMNS as COLS, COMPENSATION_FIRST, COMPENSATION_STATUS } from './components/hrmGridColumns';
import { isPackageInForce, packageDisplayStatus } from '@/lib/hrmLabels';
import {
  DollarSign,
  Shield,
  Eye,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

import { PageContainer, Button, CustomSelect, EmptyState, SearchInput, ChoiceButtons } from '../../components/common';
import { employeeService } from '../../services/employeeService';
import { RecordChangeDrawer } from '@/features/hrm-actions/components/RecordChangeDrawer';
import { TerminateEmploymentModal } from '@/features/hrm-profile/components/TerminateEmploymentModal';
import { useAuthStore } from '@/stores/authStore';
import { todayIso as getTodayIso } from '@/lib/hrmFormat';
import type { EnterpriseCompensationItem } from '@/types/employee';
import { employeeProfilePath } from '@/features/hrm-profile/api';
import { QueryErrorState, TableSkeleton } from '@/components/common/QueryState';
import { useLegalEntityLookup } from '@/features/hrm-shared/useLegalEntityLookup';
import { useUrlState } from '@/hooks/useUrlState';

const normalizeVi = (s?: string | null) =>
  (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

export const CompensationPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useUrlState('q');
  const [legalEntityId, setLegalEntityId] = useUrlState('le');
  const [statusFilter, setStatusFilter] = useUrlState('status', 'all');
  const [adjustFor, setAdjustFor] = useState<EnterpriseCompensationItem | null>(null);
  const [terminateFor, setTerminateFor] = useState<EnterpriseCompensationItem | null>(null);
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

  // Query Enterprise Compensation
  const { data: packages = [], isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['hrm-enterprise-compensation', legalEntityId],
    queryFn: () => employeeService.getCompensationSummary({ legalEntityId: legalEntityId || undefined }),
  });

  // Chỉ tính gói đang áp dụng hôm nay (bỏ gói đã hủy, đã kết thúc, chưa đến ngày)
  const todayIso = getTodayIso();
  const inForce = packages.filter((p) => isPackageInForce(p, todayIso));
  const totalPackages = inForce.length;
  const totalGrossFund = inForce.reduce((sum, p) => sum + (p.totalGrossAmount || 0), 0);
  const averageIncome = totalPackages > 0 ? totalGrossFund / totalPackages : 0;

  const filteredPackages = useMemo(() => {
    const q = normalizeVi(searchTerm.trim());
    return packages.filter((p) => {
      if (q) {
        const hay = normalizeVi(`${p.employeeFullName} ${p.employeeCode} ${p.department ?? ''} ${p.sourceContractNumber ?? ''} ${p.packageName ?? ''}`);
        if (!hay.includes(q)) return false;
      }
      if (statusFilter === 'inForce') return isPackageInForce(p, todayIso);
      if (statusFilter === 'upcoming') return packageDisplayStatus(p, todayIso) === 'Upcoming';
      if (statusFilter === 'unlinked') return !p.sourceContractNumber && isPackageInForce(p, todayIso);
      return true;
    });
  }, [packages, searchTerm, statusFilter, todayIso]);

  const hasFilters = Boolean(searchTerm || legalEntityId || (statusFilter && statusFilter !== 'all'));
  const resetFilters = () => {
    setSearchTerm('');
    setLegalEntityId('');
    setStatusFilter('all');
  };

  const formatVND = (amount: number) => {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
  };

  const STATUS_TABS: { id: string; label: string; count?: number }[] = [
    { id: 'all', label: 'Mọi đợt' },
    { id: 'inForce', label: 'Đang áp dụng', count: totalPackages },
    { id: 'upcoming', label: 'Sắp áp dụng' },
    { id: 'unlinked', label: 'Chưa gắn HĐ' },
  ];

  const grid = useGridColumns('shd.hrm.compensation.columns.v2', COLS);
  const showGrid = !isLoading && !isError && filteredPackages.length > 0;

  const toolbarLeft = (
    <>
      <ChoiceButtons
        size="sm"
        ariaLabel="Trạng thái áp dụng"
        className="shrink-0"
        value={STATUS_TABS.some((t) => t.id === statusFilter) ? statusFilter : ''}
        onChange={setStatusFilter}
        options={STATUS_TABS.map((t) => ({ value: t.id, label: t.count ? `${t.label} (${t.count})` : t.label }))}
      />

      <span role="separator" aria-orientation="vertical" className="h-4 w-0 shrink-0 border-l border-slate-200 dark:border-slate-700" />

      <div className="w-44 shrink-0 sm:w-52 xl:w-64">
        <SearchInput
          placeholder="Họ tên, mã NV, đơn vị, số HĐ…"
          value={searchTerm}
          onChange={setSearchTerm}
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
      title="Lương & phụ cấp"
      subtitle="Quản lý mức lương cơ bản, phụ cấp cố định và lương đóng BHXH theo ngày hiệu lực của từng nhân sự."
      headerMeta={
        <span className="whitespace-nowrap text-xs tabular-nums text-slate-500 dark:text-slate-400">
          {filteredPackages.length.toLocaleString('vi-VN')} mức lương
          {totalPackages > 0 && (
            <span className="hidden xl:inline">
              {' · '}Tổng quỹ <strong className="font-semibold text-slate-700 dark:text-slate-200">{formatVND(totalGrossFund)}</strong>
              {' · '}BQ <strong className="font-semibold text-slate-700 dark:text-slate-200">{formatVND(averageIncome)}</strong>
            </span>
          )}
        </span>
      }
      breadcrumbs={[
        { label: 'Trang chủ', href: '/' },
        { label: 'Nhân sự (HRM)', href: '/hrm' },
        { label: 'Lương & phụ cấp' },
      ]}
      actions={
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="shrink-0 gap-1.5 text-amber-700 border-amber-200 hover:bg-amber-50 dark:border-amber-800/70 dark:text-amber-300 dark:hover:bg-amber-950/40" title="Bảo mật thông tin thu nhập" aria-label="Bảo mật thông tin thu nhập">
              <Shield className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline">Bảo mật thu nhập</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" sideOffset={6} className="z-50 w-96 max-w-[calc(100vw-2rem)] p-3.5">
            <div className="flex items-start gap-3 text-xs text-amber-800 dark:text-amber-200">
              <Shield className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
              <p>
                <span className="font-bold">Bảo mật thông tin thu nhập:</span> Dữ liệu lương và phụ cấp chỉ hiển thị cho người được cấp quyền xem lương trong phạm vi pháp nhân tương ứng; quản lý trực tiếp không mặc nhiên nhìn thấy. Mọi lượt mở xem đều được lưu nhật ký.
              </p>
            </div>
          </PopoverContent>
        </Popover>
      }
    >
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        {/* Thanh công cụ phẳng gắn liền đầu bảng (Phương án A — Quy tắc 2 Hàng) */}
        {/* Quy tắc 2 hàng: khi có lưới, bộ lọc nằm trong toolbar của lưới (toolbarExtraLeft/Right) để không sinh hàng icon thứ 3;
            đang tải / lỗi / trống thì hiện thanh riêng. */}
        {!showGrid && (
          <div
            role="toolbar"
            aria-label="Bộ lọc lương và đãi ngộ"
            className="flex min-w-0 flex-nowrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-3 py-2 short:py-1.5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto scrollbar-none py-0.5">{toolbarLeft}</div>
            {toolbarRight}
          </div>
        )}

        {/* Table of Compensation Packages */}
        <div>
          {isLoading ? (
            <TableSkeleton />
          ) : isError ? (
            <QueryErrorState error={error} onRetry={() => refetch()} />
          ) : filteredPackages.length === 0 ? (
            <EmptyState
              icon={<DollarSign className="w-6 h-6" />}
              title={hasFilters ? 'Không tìm thấy mức lương phù hợp' : 'Chưa có dữ liệu lương thỏa thuận'}
              description={
                hasFilters
                  ? 'Không có bản ghi nào khớp với từ khóa hoặc bộ lọc đang chọn.'
                  : 'Mức lương và phụ cấp được tạo khi tiếp nhận nhân sự hoặc qua Ghi nhận thay đổi.'
              }
              action={hasFilters ? <Button variant="outline" size="sm" onClick={resetFilters}>Xóa bộ lọc</Button> : undefined}
            />
          ) : (
            <HrmDataTable fit
              toolbarExtraLeft={toolbarLeft}
              toolbarExtraRight={toolbarRight}
              rows={filteredPackages} rowKey={(p) => p.id} first={COMPENSATION_FIRST} columns={grid.visible}
              onRowClick={(p) => navigate(`${employeeProfilePath(p.employeeId)}?tab=legal`)}
              last={[COMPENSATION_STATUS, { label: 'Thao tác', align: 'right', render: (r) => (
                <span className="inline-flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                  {/* Cột thao tác hẹp (110px): có nút chính thì bỏ nút mở hồ sơ — bấm dòng đã mở hồ sơ */}
                  {canCreateAction && isPackageInForce(r, todayIso) ? (
                    <Button variant="outline" size="xs" onClick={() => setAdjustFor(r)}>
                      Điều chỉnh
                    </Button>
                  ) : (
                  <Button variant="ghost" size="xs" className="px-1.5 text-blue-700 hover:bg-blue-50 dark:text-sky-400 dark:hover:bg-slate-800" title="Mở hồ sơ nhân sự" aria-label="Mở hồ sơ nhân sự"
                    onClick={() => navigate(`${employeeProfilePath(r.employeeId)}?tab=legal`)}>
                    <Eye className="h-3.5 w-3.5" />
                  </Button>
                  )}
                </span>
              ) }]} />
          )}
        </div>
      </div>

      {adjustFor && (
        <RecordChangeDrawer
          isOpen
          employeeId={adjustFor.employeeId}
          initialSystemAction="CHANGE_COMPENSATION"
          onClose={() => setAdjustFor(null)}
          onTerminate={canTerminate ? () => setTerminateFor(adjustFor) : undefined}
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
