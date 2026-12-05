import React, { useEffect, useState } from 'react';
import { Copy, Info } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { asApiError } from '@/components/common/QueryState';
import { FIELD_ERROR, FORM_GRID } from '@/lib/controlSize';
import { useCopyChecklistTemplate } from '../hooks';
import { ChecklistTemplateListItem, TEMPLATE_STATUS_LABELS } from '../types';

interface Props {
  template: ChecklistTemplateListItem | null;
  onClose: () => void;
  /** Gọi với id bản nháp mới sau khi sao chép thành công (thường để mở trình soạn). */
  onCopied: (newId: string) => void;
}

/** Gợi ý mã mới: thêm hậu tố -COPY, -COPY2... */
const suggestCode = (code: string) => `${code}-COPY`.slice(0, 50);

export const CopyChecklistTemplateModal: React.FC<Props> = ({ template, onClose, onCopied }) => {
  const copy = useCopyChecklistTemplate();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!template) return;
    setCode(suggestCode(template.code));
    setName(`${template.name} (bản sao)`);
    setError(null);
  }, [template]);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!template) return;
    const normalized = code.trim().toUpperCase();
    if (!normalized) {
      setError('Vui lòng nhập mã bộ checklist mới.');
      return;
    }
    if (normalized.length > 50) {
      setError('Mã tối đa 50 ký tự.');
      return;
    }
    if (normalized === template.code.toUpperCase()) {
      setError('Mã mới phải khác mã gốc. Muốn sửa bộ cùng mã, hãy dùng "Tạo phiên bản mới".');
      return;
    }
    setError(null);
    try {
      const newId = await copy.mutateAsync({ id: template.id, code: normalized, name: name.trim() || undefined });
      onCopied(newId);
    } catch (err: unknown) {
      setError(asApiError(err).message || 'Không sao chép được bộ checklist.');
    }
  };

  return (
    <Modal
      isOpen={Boolean(template)}
      onClose={onClose}
      size="md"
      title={
        <span className="inline-flex items-center gap-2">
          <Copy className="w-4 h-4 text-sky-600" /> Sao chép bộ checklist
        </span>
      }
      description={template ? `Từ "${template.name}" · ${template.code} v${template.versionNo} (${TEMPLATE_STATUS_LABELS[template.status]})` : undefined}
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <Button variant="secondary" size="md" onClick={onClose} disabled={copy.isPending}>Huỷ</Button>
          <Button variant="primary" size="md" icon={<Copy className="w-3.5 h-3.5" />} isLoading={copy.isPending} onClick={() => submit()}>
            Sao chép &amp; mở bản nháp
          </Button>
        </div>
      }
    >
      <form onSubmit={submit} className={`${FORM_GRID} grid-cols-1`}>
        <Input id="copy-code" label="Mã bộ checklist mới" required autoFocus className="font-mono uppercase" value={code} maxLength={50}
          onChange={(e) => setCode(e.target.value)} placeholder="VD: CK-JP-2027" />
        <Input id="copy-name" label="Tên bộ checklist mới" value={name} maxLength={200}
          onChange={(e) => setName(e.target.value)} placeholder="Bỏ trống = tên gốc kèm “(bản sao)”" />

        <div className="flex items-start gap-2 p-3 rounded-lg bg-sky-50 dark:bg-sky-950/30 border border-sky-100 dark:border-sky-900/50 text-xs text-sky-900 dark:text-sky-200">
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <ul className="space-y-0.5 list-disc pl-4">
            <li>Chép toàn bộ giai đoạn, hạng mục hồ sơ, thị trường, pháp nhân và văn bản nguồn.</li>
            <li>Bộ mới là <strong>bản nháp phiên bản 1</strong>, hiệu lực mặc định từ hôm nay — chỉnh lại trước khi ban hành.</li>
            <li>Bộ gốc và học viên đã áp bộ gốc không bị ảnh hưởng.</li>
          </ul>
        </div>

        {error && <p role="alert" className={FIELD_ERROR}>{error}</p>}
      </form>
    </Modal>
  );
};
