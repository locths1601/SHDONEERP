import React from 'react';
import { History, ShieldAlert, Clock, User, HardDrive, Key, Globe } from 'lucide-react';
import { Button, SideDrawer } from '@/components/common';
import { useAuditLogDetail } from '../hooks/useAuditLogs';
import { formatUtcDateTime } from '../../../lib/utils';

interface AuditLogDetailDrawerProps {
  logId: string;
  onClose: () => void;
}

export const AuditLogDetailDrawer: React.FC<AuditLogDetailDrawerProps> = ({ logId, onClose }) => {
  const { data: log, isLoading } = useAuditLogDetail(logId);

  // Phân giải Before/After JSON
  let oldObj: Record<string, unknown> = {};
  let newObj: Record<string, unknown> = {};

  if (log) {
    try {
      if (log.oldValues) oldObj = JSON.parse(log.oldValues);
    } catch {
      oldObj = { _raw: log.oldValues };
    }

    try {
      if (log.newValues) newObj = JSON.parse(log.newValues);
    } catch {
      newObj = { _raw: log.newValues };
    }
  }

  const allKeys = Array.from(new Set([...Object.keys(oldObj), ...Object.keys(newObj)])).sort();

  const getActionBadge = (action: string) => {
    switch (action) {
      case 'Insert':
        return <span className="bg-emerald-100 text-emerald-800 text-xs px-2 py-0.5 rounded font-semibold">Tạo mới (Insert)</span>;
      case 'Update':
        return <span className="bg-amber-100 text-amber-800 text-xs px-2 py-0.5 rounded font-semibold">Cập nhật (Update)</span>;
      case 'SoftDelete':
        return <span className="bg-orange-100 text-orange-800 text-xs px-2 py-0.5 rounded font-semibold">Xóa mềm (SoftDelete)</span>;
      case 'HardDelete':
        return <span className="bg-rose-100 text-rose-800 text-xs px-2 py-0.5 rounded font-semibold">Xóa vĩnh viễn (HardDelete)</span>;
      default:
        return <span className="bg-slate-100 text-slate-700 text-xs px-2 py-0.5 rounded font-semibold">{action}</span>;
    }
  };

  const renderValue = (val: unknown) => {
    if (val === undefined || val === null) {
      return <span className="text-slate-400 italic font-mono text-[11px]">null</span>;
    }
    if (typeof val === 'string' && val === '***MASKED***') {
      return (
        <span className="inline-flex items-center gap-1 font-mono text-xs px-1.5 py-0.5 bg-rose-50 text-rose-700 rounded border border-rose-200 font-bold">
          <ShieldAlert className="h-3 w-3 shrink-0" />
          <span>***MASKED***</span>
        </span>
      );
    }
    if (typeof val === 'object') {
      return <span className="font-mono text-xs text-slate-700 dark:text-slate-300">{JSON.stringify(val)}</span>;
    }
    return <span className="font-mono text-xs text-slate-800 dark:text-slate-200 break-all">{String(val)}</span>;
  };

  return (
    <SideDrawer
      isOpen={true}
      onClose={onClose}
      title="Chi tiết Thay đổi Kiểm toán"
      subtitle={log ? `Thực thể: ${log.entityName} • ID: ${log.entityId}` : undefined}
      icon={<History className="w-4 h-4 text-indigo-600" />}
      headerActions={log ? getActionBadge(log.action) : undefined}
      footer={
        <div className="flex items-center justify-end">
          <Button variant="ghost" onClick={onClose}>
            Đóng
          </Button>
        </div>
      }
    >
      {isLoading ? (
        <div className="py-12 text-center text-xs text-slate-400">Đang tải chi tiết nhật ký kiểm toán...</div>
      ) : !log ? (
        <div className="py-12 text-center text-xs text-slate-400">Không tìm thấy thông tin nhật ký.</div>
      ) : (
        <div className="space-y-6">
          {/* Metadata Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 text-xs">
            <div className="space-y-0.5">
              <span className="text-slate-500 flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                <span>Thời gian</span>
              </span>
              <p className="font-medium text-slate-800 dark:text-slate-200">{formatUtcDateTime(log.createdAtUtc)}</p>
            </div>

            <div className="space-y-0.5">
              <span className="text-slate-500 flex items-center gap-1">
                <User className="h-3.5 w-3.5 text-slate-400" />
                <span>Người thực hiện</span>
              </span>
              <p className="font-medium text-slate-800 dark:text-slate-200">@{log.userName || 'System'}</p>
            </div>

            <div className="space-y-0.5">
              <span className="text-slate-500 flex items-center gap-1">
                <HardDrive className="h-3.5 w-3.5 text-slate-400" />
                <span>Pháp nhân</span>
              </span>
              <p className="font-medium text-slate-800 dark:text-slate-200">{log.legalEntityCode || log.legalEntityName || 'Toàn cầu / N/A'}</p>
            </div>

            <div className="space-y-0.5">
              <span className="text-slate-500 flex items-center gap-1">
                <Globe className="h-3.5 w-3.5 text-slate-400" />
                <span>Địa chỉ IP</span>
              </span>
              <p className="font-mono text-slate-800 dark:text-slate-200">{log.ipAddress || 'Internal'}</p>
            </div>

            <div className="space-y-0.5 col-span-2">
              <span className="text-slate-500 flex items-center gap-1">
                <Key className="h-3.5 w-3.5 text-slate-400" />
                <span>Correlation / Trace ID</span>
              </span>
              <p className="font-mono text-slate-800 dark:text-slate-200 break-all">{log.correlationId || log.traceId || 'N/A'}</p>
            </div>
          </div>

          {/* Diff Viewer Table */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                So sánh Dữ liệu Trước & Sau (Before / After Diff)
              </h3>
              <span className="text-xs text-slate-500">{allKeys.length} trường dữ liệu</span>
            </div>

            {allKeys.length > 0 ? (
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3 w-1/4">Trường (Field)</th>
                      <th className="py-2.5 px-3 w-3/8 border-l border-slate-200 dark:border-slate-800">Giá trị trước (Old)</th>
                      <th className="py-2.5 px-3 w-3/8 border-l border-slate-200 dark:border-slate-800">Giá trị sau (New)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {allKeys.map((k) => {
                      const oldVal = oldObj[k];
                      const newVal = newObj[k];
                      const isAdded = oldVal === undefined && newVal !== undefined;
                      const isDeleted = oldVal !== undefined && newVal === undefined;
                      const isModified =
                        oldVal !== undefined &&
                        newVal !== undefined &&
                        JSON.stringify(oldVal) !== JSON.stringify(newVal);

                      let rowBg = 'hover:bg-slate-50 dark:hover:bg-slate-800/40';
                      if (isModified) rowBg = 'bg-amber-50/50 dark:bg-amber-950/20 hover:bg-amber-50 dark:hover:bg-amber-950/30';
                      else if (isAdded) rowBg = 'bg-emerald-50/40 dark:bg-emerald-950/20 hover:bg-emerald-50 dark:hover:bg-emerald-950/30';
                      else if (isDeleted) rowBg = 'bg-rose-50/40 dark:bg-rose-950/20 hover:bg-rose-50 dark:hover:bg-rose-950/30';

                      return (
                        <tr key={k} className={`transition-colors ${rowBg}`}>
                          <td className="py-2.5 px-3 font-mono font-medium text-slate-800 dark:text-slate-200 align-top">
                            {k}
                            {isModified && (
                              <span className="block text-[10px] text-amber-600 font-sans font-normal">Đã sửa đổi</span>
                            )}
                            {isAdded && (
                              <span className="block text-[10px] text-emerald-600 font-sans font-normal">Trường mới</span>
                            )}
                            {isDeleted && (
                              <span className="block text-[10px] text-rose-600 font-sans font-normal">Đã xóa</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 border-l border-slate-200 dark:border-slate-800 align-top bg-white/50 dark:bg-slate-900/50">
                            {renderValue(oldVal)}
                          </td>
                          <td className="py-2.5 px-3 border-l border-slate-200 dark:border-slate-800 align-top bg-white/50 dark:bg-slate-900/50">
                            {renderValue(newVal)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-center py-12 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-xl text-slate-400 text-xs">
                Không có dữ liệu diff trước/sau cho bản ghi kiểm toán này.
              </div>
            )}
          </div>
        </div>
      )}
    </SideDrawer>
  );
};

export default AuditLogDetailDrawer;
