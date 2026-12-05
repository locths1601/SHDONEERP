import React, { useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Modal } from '@/components/common';
import {
  LOCK_MODE_LABELS, dmy, downloadApiFile, offboardingService, useOffboardingMutation, type ImportCommitResult, type ImportPreview,
} from '../api';

/**
 * Nhập nghỉ việc từ Excel (E5.2): tải file mẫu → chọn tệp → xem trước từng dòng (hợp lệ / lỗi) → lưu các dòng hợp lệ → kết quả từng dòng.
 */
export const OffboardingImportModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportCommitResult | null>(null);
  const [onlyErrors, setOnlyErrors] = useState(false);

  const parse = useOffboardingMutation((file: File) => offboardingService.importPreview(file));
  const commit = useOffboardingMutation(
    () => offboardingService.importCommit(preview!.rows.filter((r) => r.isValid).map((r) => ({
      rowNumber: r.rowNumber, employeeId: r.employeeId!, employmentId: r.employmentId, submittedDate: r.submittedDate!, lastDay: r.lastDay!,
      terminationReasonId: r.terminationReasonId!, reasonNote: r.reasonNote ?? undefined, rehireEligible: r.rehireEligible ?? undefined,
      exitInterviewRequired: r.exitInterviewRequired ?? undefined, exitInterviewWaiverReason: r.exitInterviewWaiverReason ?? undefined,
      accountLockMode: r.accountLockMode ?? undefined,
    }))),
    (r) => (r.failed === 0 ? `Đã ghi nhận nghỉ việc cho ${r.created} nhân viên.` : `Đã ghi nhận ${r.created} dòng, ${r.failed} dòng lỗi.`),
  );

  const close = () => {
    setPreview(null);
    setResult(null);
    setOnlyErrors(false);
    onClose();
  };
  const onFile = (file?: File | null) => {
    if (!file) return;
    setResult(null);
    parse.mutate(file, { onSuccess: (p) => { setPreview(p); setOnlyErrors(p.validRows < p.totalRows); } });
  };
  const template = async () => {
    try {
      await downloadApiFile(offboardingService.importTemplateUrl, 'Mau_nhap_nghi_viec.xlsx');
    } catch (e: any) {
      toast.error(e?.message || 'Không tải được file mẫu.');
    }
  };

  const rows = preview ? (onlyErrors ? preview.rows.filter((r) => !r.isValid) : preview.rows) : [];
  const resultByRow = new Map(result?.rows.map((r) => [r.rowNumber, r]) ?? []);

  return (
    <Modal isOpen={isOpen} onClose={close} title="Nhập nghỉ việc từ Excel" size="4xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" className="gap-1" onClick={() => void template()}><Download className="h-4 w-4" />Tải file mẫu</Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={close}>{result ? 'Đóng' : 'Hủy'}</Button>
            {preview && !result && (
              <Button disabled={preview.validRows === 0} isLoading={commit.isPending}
                onClick={() => commit.mutate(undefined, { onSuccess: setResult })}>
                Lưu {preview.validRows} dòng hợp lệ
              </Button>
            )}
          </div>
        </div>
      }>
      <div className="space-y-3 text-sm">
        <ol className="list-decimal space-y-0.5 pl-5 text-slate-600 dark:text-slate-300">
          <li>Tải file mẫu (sheet "Lý do nghỉ việc" có sẵn mã lý do theo pháp nhân).</li>
          <li>Điền mỗi dòng một nhân viên, chọn tệp để xem trước. Dòng lỗi không được lưu, các dòng khác vẫn lưu bình thường.</li>
        </ol>
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-4 py-5 text-slate-600 hover:border-blue-400 hover:text-blue-700 dark:border-slate-700">
          <FileSpreadsheet className="h-5 w-5" />
          {parse.isPending ? 'Đang đọc tệp…' : preview ? `${preview.fileName} — chọn tệp khác` : 'Chọn tệp .xlsx hoặc .csv'}
          <input type="file" accept=".xlsx,.csv" className="sr-only" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
        </label>

        {preview && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p>
                <b>{preview.totalRows}</b> dòng · <span className="text-emerald-700">{preview.validRows} hợp lệ</span> ·{' '}
                <span className="text-rose-700">{preview.totalRows - preview.validRows} lỗi</span>
                {result && <> · đã lưu <b>{result.created}</b>{result.failed > 0 && <>, <span className="text-rose-700">{result.failed} lỗi khi lưu</span></>}</>}
              </p>
              <label className="flex items-center gap-1.5 text-xs">
                <input type="checkbox" checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} />Chỉ xem dòng lỗi
              </label>
            </div>
            <div className="max-h-[50vh] overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-2xs font-semibold uppercase text-slate-500 dark:bg-slate-800">
                  <tr>
                    {['Dòng', 'Kết quả', 'Mã NV', 'Họ tên', 'Pháp nhân', 'Ngày nộp', 'Ngày làm việc cuối', 'Lý do', 'Tái tuyển', 'Khóa tài khoản'].map((h) => (
                      <th key={h} className="whitespace-nowrap px-3 py-2">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rows.map((r) => {
                    const saved = resultByRow.get(r.rowNumber);
                    return (
                      <tr key={r.rowNumber} className={r.isValid && saved?.success !== false ? '' : 'bg-rose-50/60 dark:bg-rose-950/20'}>
                        <td className="px-3 py-2 tabular-nums">{r.rowNumber}</td>
                        <td className="min-w-[220px] px-3 py-2">
                          {saved ? (
                            saved.success
                              ? <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />{saved.caseNumber}</span>
                              : <span className="text-rose-700">{saved.message}</span>
                          ) : r.isValid ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />Hợp lệ</span>
                          ) : (
                            <ul className="space-y-0.5 text-rose-700">
                              {r.errors.map((e) => <li key={e} className="flex gap-1"><XCircle className="mt-0.5 h-3 w-3 shrink-0" />{e}</li>)}
                            </ul>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono">{r.employeeCode || '—'}</td>
                        <td className="whitespace-nowrap px-3 py-2">{r.employeeName ?? '—'}</td>
                        <td className="whitespace-nowrap px-3 py-2">{r.legalEntityName ?? '—'}</td>
                        <td className="whitespace-nowrap px-3 py-2 tabular-nums">{dmy(r.submittedDate)}</td>
                        <td className="whitespace-nowrap px-3 py-2 tabular-nums">{dmy(r.lastDay)}</td>
                        <td className="px-3 py-2">{r.reasonName ?? r.reasonCode ?? '—'}</td>
                        <td className="px-3 py-2">{r.rehireEligible == null ? 'Theo lý do' : r.rehireEligible ? 'Có' : 'Không'}</td>
                        <td className="whitespace-nowrap px-3 py-2">
                          {r.accountLockMode ? LOCK_MODE_LABELS[r.accountLockMode] : r.hasUserAccount ? '—' : 'Không có tài khoản'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};
