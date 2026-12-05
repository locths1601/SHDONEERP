import React, { useState } from 'react';
import {
  X,
  Table,
  Plus,
  Trash2,
  Send,
} from 'lucide-react';
import { Button } from '../../../components/common/Button';
import { Input } from '../../../components/common/Input';
import { CustomSelect } from '../../../components/common/CustomSelect';
import {
  useFormDraft,
  useUpdateDraft,
  usePublishDraft,
  useCreateDraft,
} from '../hooks/useSystemForms';
import {
  FormRepeatableColumnDraftInput,
  FormRepeatableGroupDraftInput,
} from '../types/systemForms';
import { toast } from 'sonner';

interface RepeatableGroupConfigModalProps {
  formCode: string;
  isOpen: boolean;
  onClose: () => void;
  onPublished?: () => void;
}

export const RepeatableGroupConfigModal: React.FC<RepeatableGroupConfigModalProps> = ({
  formCode,
  isOpen,
  onClose,
  onPublished,
}) => {
  const [groupCode, setGroupCode] = useState<string>('STUDENT_CONTACT_HISTORY');
  const [label, setLabel] = useState<string>('Lịch sử liên hệ học viên');
  const [bindingMode, setBindingMode] = useState<'CUSTOM_COLLECTION' | 'BUSINESS_COLLECTION'>('CUSTOM_COLLECTION');
  const [bindingKey, setBindingKey] = useState<string>('');
  const [drawerTabKey, setDrawerTabKey] = useState<string>('ADDRESS_CONTACT');
  const [drawerSectionKey, setDrawerSectionKey] = useState<string>('ADDRESS_CONTACT');
  const [quickEntrySummaryLabel, setQuickEntrySummaryLabel] = useState<string>('Lịch sử liên hệ');
  const [maxRows, setMaxRows] = useState<number>(20);

  const [columns, setColumns] = useState<FormRepeatableColumnDraftInput[]>([
    { columnCode: 'contact_date', label: 'Ngày liên hệ', columnType: 'DATE', required: true, readOnly: false, displayOrder: 1, width: 135 },
    { columnCode: 'contact_channel', label: 'Kênh liên hệ', columnType: 'SELECT', required: true, readOnly: false, displayOrder: 2, width: 150 },
    { columnCode: 'contact_summary', label: 'Nội dung trao đổi', columnType: 'TEXT', required: true, readOnly: false, displayOrder: 3, width: 220 },
    { columnCode: 'next_action', label: 'Hướng xử lý tiếp theo', columnType: 'TEXT', required: false, readOnly: false, displayOrder: 4, width: 180 },
  ]);

  const draftQuery = useFormDraft(formCode);
  const createDraftMutation = useCreateDraft(formCode);
  const updateDraftMutation = useUpdateDraft(formCode);
  const publishMutation = usePublishDraft(formCode);

  if (!isOpen) return null;

  const handleAddColumn = () => {
    const nextIndex = columns.length + 1;
    setColumns([
      ...columns,
      {
        columnCode: `col_${nextIndex}`,
        label: `Cột ${nextIndex}`,
        columnType: 'TEXT',
        required: false,
        readOnly: false,
        displayOrder: nextIndex,
        width: 150,
      },
    ]);
  };

  const handleUpdateColumn = (index: number, patch: Partial<FormRepeatableColumnDraftInput>) => {
    setColumns(columns.map((c, idx) => (idx === index ? { ...c, ...patch } : c)));
  };

  const handleRemoveColumn = (index: number) => {
    if (columns.length <= 1) {
      toast.error('Nhóm lặp phải có ít nhất 1 cột.');
      return;
    }
    setColumns(columns.filter((_, idx) => idx !== index));
  };

  const handlePublish = async () => {
    if (!groupCode.trim()) {
      toast.error('Vui lòng nhập mã nhóm lặp.');
      return;
    }
    if (!label.trim()) {
      toast.error('Vui lòng nhập tên tiêu đề nhóm lặp.');
      return;
    }

    try {
      let currentDraft = draftQuery.data;
      if (!currentDraft) {
        currentDraft = await createDraftMutation.mutateAsync();
      }

      // Merge new group into draft repeatable groups
      const existingGroups = (currentDraft?.repeatableGroups || []).filter(
        (g) => g.groupCode !== groupCode.trim().toUpperCase()
      );

      const newGroup: FormRepeatableGroupDraftInput = {
        groupCode: groupCode.trim().toUpperCase(),
        label: label.trim(),
        componentType: 'REPEATABLE_GRID',
        bindingMode,
        bindingKey: bindingMode === 'BUSINESS_COLLECTION' ? bindingKey.trim() : null,
        drawerTabKey,
        drawerSectionKey,
        quickEntryGridKey: 'STUDENT_QUICK_ENTRY',
        quickEntryMode: 'SUMMARY_EDITOR',
        quickEntrySummaryLabel: quickEntrySummaryLabel.trim() || label.trim(),
        maxRows,
        displayOrder: 20,
        columns,
      };

      existingGroups.push(newGroup as any);

      await updateDraftMutation.mutateAsync({
        fields: currentDraft?.fields || [],
        placements: currentDraft?.placements || [],
        repeatableGroups: existingGroups,
      });

      await publishMutation.mutateAsync();

      toast.success(`Đã xuất bản nhóm lặp "${label}" thành công!`);
      onPublished?.();
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Có lỗi khi xuất bản nhóm lặp.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-800/40">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              <Table className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Cấu hình Nhóm lặp nhiều dòng (Repeatable Grid)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tạo sub-grid nhiều dòng trong Drawer và sinh cột tóm tắt kèm editor trên Lưới nhập nhanh Excel
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* General Config */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Mã nhóm (Group Code) *
              </label>
              <Input
                value={groupCode}
                onChange={(e) => setGroupCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''))}
                placeholder="ví dụ: CLUB_HISTORY_TEST"
                className="font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Tiêu đề nhóm (Label) *
              </label>
              <Input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="ví dụ: Lịch sử tham gia câu lạc bộ"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-x-4 gap-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nguồn lưu trữ (Binding Mode)
              </label>
              <CustomSelect
                size="sm"
                ariaLabel="Nguồn lưu trữ (Binding Mode)"
                value={bindingMode}
                onChange={(v) => setBindingMode(v as any)}
                options={[
                  { value: 'CUSTOM_COLLECTION', label: 'CUSTOM_COLLECTION (Lưu generic không cần tạo bảng)' },
                  { value: 'BUSINESS_COLLECTION', label: 'BUSINESS_COLLECTION (Adapter nghiệp vụ)' },
                ]}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Tab hiển thị Drawer
              </label>
              <CustomSelect
                size="sm"
                ariaLabel="Tab hiển thị Drawer"
                value={drawerTabKey}
                onChange={(v) => {
                  setDrawerTabKey(v);
                  setDrawerSectionKey(v);
                }}
                options={[
                  { value: 'GENERAL', label: 'Thông tin chung (GENERAL)' },
                  { value: 'EDUCATION', label: 'Học vấn & Nhân thân (EDUCATION)' },
                  { value: 'ADDRESS_CONTACT', label: 'Địa chỉ & Liên hệ (ADDRESS_CONTACT)' },
                  { value: 'FAMILY_FINANCE', label: 'Gia đình & Tài chính (FAMILY_FINANCE)' },
                ]}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nhãn tóm tắt trên Grid
              </label>
              <Input
                value={quickEntrySummaryLabel}
                onChange={(e) => setQuickEntrySummaryLabel(e.target.value)}
                placeholder="ví dụ: Lịch sử CLB"
              />
            </div>
          </div>

          {bindingMode === 'BUSINESS_COLLECTION' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Khóa nghiệp vụ (Binding Key) *
              </label>
              <Input
                value={bindingKey}
                onChange={(e) => setBindingKey(e.target.value)}
                placeholder="ví dụ: student.academicResults"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Số dòng tối đa (Max Rows)
            </label>
            <Input
              type="number"
              min={1}
              max={100}
              value={maxRows}
              onChange={(e) => setMaxRows(Number(e.target.value) || 10)}
            />
          </div>

          {/* Columns Config */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                Định nghĩa các cột trong Sub-Grid ({columns.length} cột)
              </label>
              <Button type="button" variant="outline" size="sm" onClick={handleAddColumn} className="text-xs flex items-center gap-1">
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm cột</span>
              </Button>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-800">
                    <th className="p-2.5 text-left">Mã cột</th>
                    <th className="p-2.5 text-left">Tiêu đề cột</th>
                    <th className="p-2.5 text-left">Kiểu dữ liệu</th>
                    <th className="p-2.5 text-center">Bắt buộc</th>
                    <th className="p-2.5 text-center">Độ rộng</th>
                    <th className="p-2.5 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {columns.map((col, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="p-2">
                        <Input
                          value={col.columnCode}
                          onChange={(e) => handleUpdateColumn(idx, { columnCode: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })}
                          className="font-mono text-xs py-1"
                        />
                      </td>
                      <td className="p-2">
                        <Input
                          value={col.label}
                          onChange={(e) => handleUpdateColumn(idx, { label: e.target.value })}
                          className="text-xs py-1"
                        />
                      </td>
                      <td className="p-2">
                        <CustomSelect
                          size="sm"
                          ariaLabel="Kiểu dữ liệu cột"
                          value={col.columnType}
                          onChange={(v) => handleUpdateColumn(idx, { columnType: v as any })}
                          options={[
                            { value: 'TEXT', label: 'Văn bản (TEXT)' },
                            { value: 'NUMBER', label: 'Số (NUMBER)' },
                            { value: 'DATE', label: 'Ngày tháng (DATE)' },
                            { value: 'BOOLEAN', label: 'Đúng / Sai (BOOLEAN)' },
                            { value: 'SELECT', label: 'Chọn danh mục (SELECT)' },
                          ]}
                        />
                      </td>
                      <td className="p-2 text-center">
                        <input
                          type="checkbox"
                          checked={col.required}
                          onChange={(e) => handleUpdateColumn(idx, { required: e.target.checked })}
                          className="rounded text-blue-600"
                        />
                      </td>
                      <td className="p-2 text-center">
                        <Input
                          type="number"
                          value={col.width}
                          onChange={(e) => handleUpdateColumn(idx, { width: parseInt(e.target.value) || 150 })}
                          className="w-18 text-center text-xs py-1 mx-auto"
                        />
                      </td>
                      <td className="p-2 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveColumn(idx)}
                          className="p-1 text-slate-400 hover:text-rose-500 rounded transition-colors"
                          title="Xóa cột"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 flex items-center justify-between">
          <Button variant="outline" size="sm" onClick={onClose}>
            Hủy bỏ
          </Button>
          <Button
            size="sm"
            onClick={handlePublish}
            disabled={publishMutation.isPending || updateDraftMutation.isPending}
            className="bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5"
          >
            <Send className="w-4 h-4" />
            <span>{publishMutation.isPending ? 'Đang xuất bản...' : 'Xuất bản nhóm lặp'}</span>
          </Button>
        </div>
      </div>
    </div>
  );
};
