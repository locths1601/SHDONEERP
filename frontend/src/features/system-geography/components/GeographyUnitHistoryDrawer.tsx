import React, { useState } from 'react';
import { History, Search } from 'lucide-react';
import { SideDrawer } from '../../../components/common/Modal';
import { Button } from '../../../components/common/Button';
import { Skeleton } from '../../../components/common/Skeleton';
import { EmptyState } from '../../../components/common/EmptyState';
import { formatUtcDate } from '../../../lib/utils';
import { useGeographyUnitHistory, useResolveGeographyUnit } from '../hooks/useGeography';

interface GeographyUnitHistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  unitId: string | null;
  unitCode?: string;
  unitName?: string;
}

/**
 * AC02 — Lịch sử hiệu lực của đơn vị địa lý.
 * Cho phép tra cứu tên đơn vị tại một thời điểm (resolve as-of) để giữ ngữ cảnh lịch sử.
 */
export const GeographyUnitHistoryDrawer: React.FC<GeographyUnitHistoryDrawerProps> = ({
  isOpen,
  onClose,
  unitId,
  unitCode,
  unitName,
}) => {
  const [page, setPage] = useState(1);
  const [asOf, setAsOf] = useState('');

  const historyQuery = useGeographyUnitHistory(unitId, page, 20);
  const resolveQuery = useResolveGeographyUnit(unitId, asOf || undefined);

  const history = historyQuery.data;
  const currentPage = history?.page ?? 1;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={`Lịch sử địa giới${unitCode ? ` — [${unitCode}] ${unitName || ''}` : ''}`}
      subtitle="Mỗi lần đổi tên/mốc hiệu lực tạo một phiên bản mới, bản ghi cũ được đóng hiệu lực."
      footer={
        <div className="flex items-center justify-end gap-3 w-full">
          <Button variant="outline" onClick={onClose}>
            Đóng
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Tra cứu theo thời điểm */}
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
          <div className="flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-500" />
            <label htmlFor="geo-asof" className="text-sm font-medium text-slate-700">
              Tra cứu tên tại thời điểm
            </label>
          </div>
          <div className="flex items-center gap-2">
            <input
              id="geo-asof"
              type="date"
              value={asOf}
              onChange={(e) => {
                setAsOf(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500 bg-white"
            />
            {asOf && (
              <Button variant="ghost" size="sm" onClick={() => setAsOf('')}>
                Xoá
              </Button>
            )}
          </div>

          {resolveQuery.isLoading ? (
            <Skeleton className="h-14 w-full" />
          ) : resolveQuery.isError ? (
            <p className="text-xs text-red-600">
              {(resolveQuery.error as any)?.message || 'Không thể tra cứu tên đơn vị tại thời điểm đã chọn.'}
            </p>
          ) : resolveQuery.data ? (
            <div className="text-sm text-slate-700 space-y-1">
              <div>
                <span className="text-slate-500">Tên hiệu lực:</span>{' '}
                <span className="font-semibold">{resolveQuery.data.name || '—'}</span>
              </div>
              <div className="text-xs text-slate-500">
                Phiên bản v{resolveQuery.data.versionNo ?? '—'} · hiệu lực từ{' '}
                {formatUtcDate(resolveQuery.data.effectiveFromUtc)}
                {resolveQuery.data.effectiveToUtc
                  ? ` đến ${formatUtcDate(resolveQuery.data.effectiveToUtc)}`
                  : ' (đang hiệu lực)'}
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Chọn một ngày để tra cứu tên hiệu lực của đơn vị.</p>
          )}
        </div>

        {/* Danh sách phiên bản */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <History className="w-4 h-4 text-slate-500" />
            <h4 className="text-sm font-semibold text-slate-800">Các phiên bản hiệu lực</h4>
          </div>

          {historyQuery.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : historyQuery.isError ? (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
              {(historyQuery.error as any)?.message || 'Không thể tải lịch sử địa giới.'}
            </div>
          ) : !history || history.items.length === 0 ? (
            <EmptyState
              icon={<History className="w-6 h-6" />}
              title="Chưa có phiên bản lịch sử"
              description="Đơn vị này chưa có thay đổi nào được ghi nhận trong hệ thống."
            />
          ) : (
            <div className="space-y-2">
              {history.items.map((v) => (
                <div
                  key={v.id}
                  className="p-3 bg-white border border-slate-200 rounded-lg flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-800 truncate">{v.name}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      v{v.versionNo} · {formatUtcDate(v.effectiveFromUtc)}
                      {v.effectiveToUtc ? ` → ${formatUtcDate(v.effectiveToUtc)}` : ' (đang hiệu lực)'}
                    </div>
                    {v.sourceVersion && (
                      <div className="text-xs text-slate-400 mt-0.5">Nguồn phiên bản: {v.sourceVersion}</div>
                    )}
                  </div>
                  <span className="shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full border border-slate-200 bg-slate-50 text-slate-600">
                    {v.changeType || '—'}
                  </span>
                </div>
              ))}

              {history.totalPages > 1 && (
                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage <= 1}
                  >
                    Trang trước
                  </Button>
                  <span className="text-xs text-slate-500">
                    Trang {currentPage} / {history.totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => p + 1)}
                    disabled={currentPage >= history.totalPages}
                  >
                    Trang sau
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </SideDrawer>
  );
};
