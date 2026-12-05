import React from 'react';
import { Printer } from 'lucide-react';
import { Button, Modal } from '@/components/common';
import {
  formatDate,
  formatMoney,
  SYSTEM_ACTION_LABELS,
  type HrActionBatchDetail,
  type WorkSnapshot,
} from '../api';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  detail: HrActionBatchDetail;
}

const parseSnap = (json?: string | null): WorkSnapshot => {
  if (!json) return {};
  try {
    return JSON.parse(json) as WorkSnapshot;
  } catch {
    return {};
  }
};

/**
 * Mẫu in Quyết định tập thể kèm Phụ lục danh sách N nhân sự (Phương án 3).
 * Dùng `window.print()` kết hợp CSS `@media print` để in hoặc xuất PDF trực tiếp.
 */
export const CollectiveDecisionPrintModal: React.FC<Props> = ({ isOpen, onClose, detail }) => {
  const { header, items } = detail;
  const activeItems = items.filter((i) => !['Cancelled', 'Reverted', 'Rejected'].includes(i.status));
  const decisionNo = header.collectiveDecisionNumber || header.batchCode;
  const actionLabel = SYSTEM_ACTION_LABELS[header.systemAction] || header.decisionTypeName;

  const handlePrint = () => {
    window.print();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Xem & In Quyết định tập thể kèm Phụ lục"
      size="xl"
      footer={
        <div className="flex justify-end gap-2 print:hidden">
          <Button variant="outline" size="md" onClick={onClose}>
            Đóng
          </Button>
          <Button size="md" onClick={handlePrint}>
            <Printer className="mr-1.5 h-4 w-4" /> In / Xuất PDF
          </Button>
        </div>
      }
    >
      <div
        id="collective-decision-print-area"
        className="mx-auto max-w-4xl space-y-5 rounded-lg border border-slate-200 bg-white p-6 text-slate-900 shadow-2xs print:max-w-none print:border-none print:p-0 print:shadow-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
      >
        {/* Quốc hiệu & Cơ quan ban hành */}
        <div className="grid grid-cols-1 gap-4 text-center sm:grid-cols-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide">{header.legalEntityName}</p>
            <p className="mt-1 font-mono text-xs text-slate-600 dark:text-slate-400">Số: {decisionNo}</p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Mã đợt: {header.batchCode}</p>
          </div>
          <div>
            <p className="text-xs font-bold uppercase">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
            <p className="text-xs font-semibold">Độc lập - Tự do - Hạnh phúc</p>
            <div className="mx-auto mt-1 h-px w-32 bg-slate-400" />
            <p className="mt-1.5 text-xs italic text-slate-600 dark:text-slate-400">
              Ngày hiệu lực: {formatDate(header.effectiveDate)}
            </p>
          </div>
        </div>

        {/* Tiêu đề Quyết định */}
        <div className="border-y border-slate-200 py-3 text-center dark:border-slate-800">
          <h2 className="text-base font-bold uppercase tracking-wide">
            QUYẾT ĐỊNH {header.decisionTypeName.toUpperCase()}
          </h2>
          <p className="mt-1 text-sm font-medium text-slate-700 dark:text-slate-300">{header.title}</p>
        </div>

        {/* Điều khoản hành chính chuẩn */}
        <div className="space-y-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
          <p>
            <strong>Điều 1.</strong> Thực hiện <strong>{actionLabel.toLowerCase()}</strong> đối với{' '}
            <strong className="tabular-nums">{activeItems.length} nhân sự</strong> có tên trong{' '}
            <em>Phụ lục Danh sách đính kèm Quyết định này</em>, có hiệu lực kể từ ngày{' '}
            <strong className="tabular-nums">{formatDate(header.effectiveDate)}</strong>.
          </p>
          {header.sourceOrgUnitName && header.targetOrgUnitName && (
            <p>
              <strong>Điều 2.</strong> Phạm vi điều động: từ <strong>{header.sourceOrgUnitName}</strong> sang{' '}
              <strong>{header.targetOrgUnitName}</strong>. Các đơn vị và cá nhân có tên chịu trách nhiệm bàn giao và thực hiện công việc theo phân công mới.
            </p>
          )}
          {header.notes && (
            <p>
              <strong>Ghi chú:</strong> {header.notes}
            </p>
          )}
        </div>

        {/* Phụ lục danh sách N nhân sự */}
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            PHỤ LỤC: DANH SÁCH NHÂN SỰ ÁP DỤNG ({activeItems.length} NHÂN SỰ)
          </h3>
          <div className="overflow-x-auto rounded-lg border border-slate-300 dark:border-slate-700">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-100 text-[11px] font-semibold uppercase text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                <tr>
                  <th className="border-b border-r border-slate-200 px-2.5 py-2 text-center dark:border-slate-700">STT</th>
                  <th className="border-b border-r border-slate-200 px-2.5 py-2 dark:border-slate-700">Mã NV</th>
                  <th className="border-b border-r border-slate-200 px-2.5 py-2 dark:border-slate-700">Họ và tên</th>
                  <th className="border-b border-r border-slate-200 px-2.5 py-2 dark:border-slate-700">Đơn vị / Chức vụ cũ</th>
                  <th className="border-b border-r border-slate-200 px-2.5 py-2 dark:border-slate-700">Nội dung thay đổi & Mới</th>
                  <th className="border-b border-r border-slate-200 px-2.5 py-2 text-right dark:border-slate-700">Số QĐ</th>
                  <th className="border-b border-slate-200 px-2.5 py-2 text-right dark:border-slate-700">Lương trước → sau</th>
                </tr>
              </thead>
              <tbody>
                {activeItems.map((it, idx) => {
                  const before = parseSnap(it.beforeJson);
                  return (
                    <tr key={it.id} className="border-b border-slate-200 last:border-b-0 dark:border-slate-800">
                      <td className="border-r border-slate-200 px-2.5 py-2 text-center tabular-nums dark:border-slate-800">{idx + 1}</td>
                      <td className="border-r border-slate-200 px-2.5 py-2 font-mono whitespace-nowrap dark:border-slate-800">{it.employeeCode}</td>
                      <td className="border-r border-slate-200 px-2.5 py-2 font-medium whitespace-nowrap dark:border-slate-800">{it.employeeName}</td>
                      <td className="border-r border-slate-200 px-2.5 py-2 dark:border-slate-800">
                        {[before.orgUnitName ?? it.currentDepartment, before.positionName ?? it.currentPosition].filter(Boolean).join(' · ') || '—'}
                      </td>
                      <td className="border-r border-slate-200 px-2.5 py-2 dark:border-slate-800">{it.summary}</td>
                      <td className="border-r border-slate-200 px-2.5 py-2 text-right font-mono whitespace-nowrap dark:border-slate-800">
                        {it.decisionNumber || decisionNo}
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {before.baseSalary != null ? formatMoney(before.baseSalary) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Chữ ký */}
        <div className="grid grid-cols-2 gap-6 pt-4 text-center text-xs">
          <div>
            <p className="font-semibold uppercase">Phòng Nhân sự / Người lập</p>
            <p className="mt-10 text-slate-500">{header.createdByName || '—'}</p>
          </div>
          <div>
            <p className="font-semibold uppercase">Đại diện Ban Giám đốc</p>
            <p className="mt-1 text-[11px] italic text-slate-500">(Ký, ghi rõ họ tên và đóng dấu)</p>
          </div>
        </div>
      </div>
    </Modal>
  );
};
