import React, { useEffect, useMemo, useState } from 'react';
import { FilePlus2, Save } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { FORM_SECTION } from '@/lib/controlSize';
import { buildTemplateRequest, checkTemplateContent, commErrorDetails, EMPTY_TEMPLATE_META, validateTemplateMeta, type TemplateMetaForm } from '../helpers';
import { toastCommError, useCreateTemplate, useMergeFields } from '../hooks';
import { TemplateContentEditor, type ContentValue } from './TemplateContentEditor';
import { TemplateMetaFields } from './TemplateMetaFields';
import { TemplatePreviewPanel } from './TemplatePreviewPanel';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
}

const errCode = (e: unknown) => (e as { code?: string } | null)?.code;
const EMPTY_CONTENT: ContentValue = { subject: '', body: '' };

/** Tạo mẫu tin: thông tin + nội dung phiên bản 1 (Nháp). */
export const TemplateCreateDrawer: React.FC<Props> = ({ isOpen, onClose, onCreated }) => {
  const create = useCreateTemplate();
  const fieldsQ = useMergeFields(isOpen);
  const [meta, setMeta] = useState<TemplateMetaForm>(EMPTY_TEMPLATE_META);
  const [content, setContent] = useState<ContentValue>(EMPTY_CONTENT);
  const [touched, setTouched] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<unknown>(null);

  useEffect(() => {
    if (!isOpen) return;
    setMeta(EMPTY_TEMPLATE_META);
    setContent(EMPTY_CONTENT);
    setTouched(false);
    setCodeError(null);
    setServerError(null);
  }, [isOpen]);

  const fields = fieldsQ.data ?? [];
  const allowed = fieldsQ.data ? fields.map((f) => f.key) : null;
  const samples = useMemo(() => Object.fromEntries(fields.map((f) => [f.key, f.sample])), [fields]);
  const metaErrors = validateTemplateMeta(meta);
  const contentCheck = checkTemplateContent(meta.channel, meta.messageClass, content.subject, content.body, allowed, samples);
  const hasErrors = Object.keys(metaErrors).length > 0 || contentCheck.errors.length > 0;
  const dirty = JSON.stringify(meta) !== JSON.stringify(EMPTY_TEMPLATE_META) || content.subject !== '' || content.body !== '';

  const submit = async () => {
    setTouched(true);
    if (hasErrors) return;
    setCodeError(null);
    setServerError(null);
    try {
      const res = await create.mutateAsync(
        buildTemplateRequest(meta, { subject: meta.channel === 'Email' ? content.subject : null, body: content.body })
      );
      if (res?.id) onCreated(res.id);
      else onClose();
    } catch (e) {
      const code = errCode(e);
      if (code === 'DUPLICATE_CODE') setCodeError((e as { message?: string }).message || 'Mã mẫu đã tồn tại.');
      else if (code === 'VALIDATION_ERROR' || code === 'FORBIDDEN') setServerError(e);
      else toastCommError(e, 'Không tạo được mẫu tin.');
    }
  };

  const serverDetails = commErrorDetails(serverError);

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={dirty && !create.isPending}
      icon={<FilePlus2 className="w-5 h-5" />}
      title="Tạo mẫu tin"
      subtitle="Phiên bản 1 lưu ở trạng thái Nháp — gửi duyệt sau khi kiểm tra xem trước."
      footer={
        <div className="flex items-center gap-2 w-full">
          {touched && hasErrors && <span className="text-[11px] text-rose-600 mr-auto">Còn lỗi cần sửa</span>}
          <div className="flex items-center gap-2 ml-auto">
            <Button variant="ghost" onClick={onClose} disabled={create.isPending}>
              Hủy
            </Button>
            <Button icon={Save} loading={create.isPending} onClick={() => void submit()}>
              Tạo mẫu
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        <MutationErrorBanner error={serverError} />
        <section className={FORM_SECTION} aria-label="Thông tin mẫu">
          <TemplateMetaFields value={meta} onChange={(p) => setMeta((m) => ({ ...m, ...p }))} errors={{ ...metaErrors, ...(codeError ? { code: codeError } : {}) }} showErrors={touched || Boolean(codeError)} isNew />
        </section>
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-start">
          <section className={FORM_SECTION} aria-label="Nội dung phiên bản 1">
            <TemplateContentEditor
              channel={meta.channel}
              value={content}
              onChange={setContent}
              mergeFields={fields}
              mergeFieldsLoading={fieldsQ.isLoading}
              errors={touched ? [...contentCheck.errors, ...serverDetails] : serverDetails}
            />
            {contentCheck.warnings.length > 0 && (
              <ul className="space-y-0.5">
                {contentCheck.warnings.map((w) => (
                  <li key={w} className="text-xs text-amber-700 dark:text-amber-300">
                    {w}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <TemplatePreviewPanel channel={meta.channel} messageClass={meta.messageClass} brandCode={meta.brandCode} subject={content.subject} body={content.body} />
        </div>
      </div>
    </SideDrawer>
  );
};
