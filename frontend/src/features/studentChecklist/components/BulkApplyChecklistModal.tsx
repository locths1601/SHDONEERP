import React, { useEffect, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { CustomSelect } from '@/components/common/CustomSelect';
import { Input } from '@/components/common/Input';
import { formatDateOnly } from '@/lib/utils';
import { useHasPermission } from '@/hooks/usePermission';
import type { BulkOperationResult } from '../../studentDirectory/types/studentDirectory';
import { useBulkApplyStudentChecklist, useChecklistTemplates } from '../hooks';
import { CHECKLIST_PERMISSIONS } from '../types';

interface Props {
  isOpen: boolean;
  partyIds: string[];
  onClose: () => void;
}

/** Áp checklist hồ sơ THỦ CÔNG cho nhiều học viên (quyết định PO: không tự động áp). */
export const BulkApplyChecklistModal: React.FC<Props> = ({ isOpen, partyIds, onClose }) => {
  const canViewTemplates = useHasPermission(CHECKLIST_PERMISSIONS.templateView);
  // Chỉ tải danh sách bộ checklist khi mở hộp thoại (trước đây chạy ngay lúc vào trang danh sách học viên).
  const templates = useChecklistTemplates({ status: 'Published' }, isOpen && canViewTemplates);
  const bulkApply = useBulkApplyStudentChecklist();
  const [templateId, setTemplateId] = useState('');
  const [enrollmentDate, setEnrollmentDate] = useState('');
  const [result, setResult] = useState<BulkOperationResult | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTemplateId('');
      setEnrollmentDate('');
      setResult(null);
    }
  }, [isOpen]);

  const submit = async () => {
    try {
      const res = await bulkApply.mutateAsync({
        partyIds,
        templateId: templateId || null,
        enrollmentDate: enrollmentDate || null,
      });
      setResult(res);
    } catch {
      // toast đã hiển thị trong hook
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={result ? 'Kết quả áp checklist hồ sơ' : 'Áp checklist hồ sơ hàng loạt'}
      description={result ? `Đã xử lý ${result.total} học viên.` : `Áp bộ checklist hồ sơ cho ${partyIds.length} học viên đã chọn.`}
      size="md"
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <Button variant="secondary" size="md" onClick={onClose} disabled={bulkApply.isPending}>{result ? 'Đóng' : 'Huỷ'}</Button>
          {!result && (
            <Button variant="primary" size="md" onClick={submit} isLoading={bulkApply.isPending} disabled={partyIds.length === 0}>
              Áp checklist
            </Button>
          )}
        </div>
      }
    >
      {result ? (
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              <span className="font-semibold text-emerald-900 dark:text-emerald-200">{result.succeeded} thành công</span>
            </div>
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center gap-2">
              <XCircle className="w-5 h-5 text-rose-600" />
              <span className="font-semibold text-rose-900 dark:text-rose-200">{result.failed} không áp được</span>
            </div>
          </div>
          {result.failed > 0 && (
            <ul className="max-h-48 overflow-y-auto space-y-1 border border-slate-200 dark:border-slate-800 rounded-lg p-2">
              {result.results.filter((r) => !r.success).map((r) => (
                <li key={r.partyId} className="p-1.5 rounded bg-rose-50/60 dark:bg-rose-950/20 text-rose-800 dark:text-rose-300">
                  <span className="font-mono">{r.code || r.partyId.slice(0, 8)}</span>: {r.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-x-4 gap-y-3 text-xs">
          <div>
            <CustomSelect id="bulk-template" label="Bộ checklist" searchable value={templateId} onChange={(v) => setTemplateId(v)}
              placeholder="Tự chọn bộ đang hiệu lực theo ngày nhập học của từng học viên"
              options={[
                { value: '', label: 'Tự chọn bộ đang hiệu lực theo ngày nhập học của từng học viên' },
                ...(templates.data ?? []).map((t) => ({
                  value: t.id,
                  label: `${t.name} (v${t.versionNo}) · ${formatDateOnly(t.effectiveFrom)} → ${t.effectiveTo ? formatDateOnly(t.effectiveTo) : 'không thời hạn'}`,
                })),
              ]} />
          </div>
          <Input id="bulk-enroll" type="date" label="Ngày nhập học" value={enrollmentDate}
            helperText="Chỉ dùng cho học viên chưa có ngày nhập học."
            onChange={(e) => setEnrollmentDate(e.target.value)} />
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 space-y-1">
            <p>• Học viên đã có checklist đang áp dụng sẽ được bỏ qua (giữ nguyên phiên bản cũ).</p>
            <p>• Học viên không có ngày nhập học và để trống ô trên sẽ dùng ngày tạo hồ sơ làm mốc.</p>
            <p>• Kiểm tra quyền theo phạm vi dữ liệu trên từng học viên và ghi nhật ký hệ thống.</p>
          </div>
        </div>
      )}
    </Modal>
  );
};
