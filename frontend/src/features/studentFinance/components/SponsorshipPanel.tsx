import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileText, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { IconButton } from '@/components/common/IconButton';
import { CustomSelect } from '@/components/common/CustomSelect';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DatePicker, Input, Textarea } from '@/components/common/Input';
import { BlockSkeleton, MutationErrorBanner, QueryErrorState } from '@/components/common/QueryState';
import { FIELD_HELP, FIELD_LABEL } from '@/lib/controlSize';
import { formatDateOnly } from '@/lib/utils';
import { useStudentDirectoryDetail } from '../../studentDirectory/hooks/useStudentDirectory';
import { studentDirectoryService } from '../../studentDirectory/services/studentDirectoryService';
import { useAttachSponsorshipDocument, useDeleteSponsorship, useReloadFinance, useSaveSponsorship, useSponsorships } from '../hooks';
import { todayIso } from './InvoiceComponents';
import { SPONSORSHIP_PURPOSE_LABELS, SponsorshipPurpose, StudentSponsorshipFile } from '../types';

interface Props {
  partyId: string;
  canManage?: boolean;
}

const OTHER = '__other__';
const toDateInput = (v?: string | null) => (v ? v.slice(0, 10) : '');

/**
 * Hồ sơ tài chính bảo lãnh (Excel SHD › Hồ sơ chi tiết: "File dựng thu nhập – cam kết bảo lãnh"
 * cho hồ sơ trường và hồ sơ visa; ngày dựng, người thực hiện).
 * Bản "Hồ sơ trường" là điều kiện để chuyển sang mốc "Nộp trường" (SHD-KR-HS-01).
 */
export const SponsorshipPanel: React.FC<Props> = ({ partyId, canManage }) => {
  const { data, isLoading, isError, error, refetch } = useSponsorships(partyId);
  const byPurpose = useMemo(() => new Map((data ?? []).map((s) => [s.purpose, s])), [data]);

  return (
    <section aria-labelledby="sponsorship-title" className="space-y-2">
      <div>
        <h3 id="sponsorship-title" className="text-sm font-semibold text-slate-800 dark:text-slate-100">Tài chính bảo lãnh</h3>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Xác định người bảo lãnh và nguồn thu nhập trước khi chuyển hồ sơ sang giai đoạn nộp trường.
        </p>
      </div>
      {isLoading ? (
        <BlockSkeleton blocks={2} />
      ) : isError ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
          <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được hồ sơ tài chính bảo lãnh" />
        </div>
      ) : (
        (['School', 'Visa'] as SponsorshipPurpose[]).map((p) => (
          <SponsorshipCard key={p} partyId={partyId} purpose={p} record={byPurpose.get(p)} canManage={canManage} />
        ))
      )}
    </section>
  );
};

const SponsorshipCard: React.FC<{ partyId: string; purpose: SponsorshipPurpose; record?: StudentSponsorshipFile; canManage?: boolean }> = ({
  partyId,
  purpose,
  record,
  canManage,
}) => {
  const detail = useStudentDirectoryDetail(partyId);
  const staff = useQuery({
    queryKey: ['student-directory', 'staff-lookup', 'all'],
    queryFn: () => studentDirectoryService.lookupStaff({}),
    staleTime: 5 * 60 * 1000,
    enabled: Boolean(canManage),
  });
  const save = useSaveSponsorship();
  const reload = useReloadFinance();
  const remove = useDeleteSponsorship();
  const attach = useAttachSponsorshipDocument();
  const fileRef = useRef<HTMLInputElement>(null);

  const members = detail.data?.familyMembers?.filter((m) => m.id) ?? [];
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [form, setForm] = useState({ sponsor: '', sponsorName: '', incomeSource: '', preparedDate: '', preparedBy: '', note: '' });

  useEffect(() => {
    if (!editing) return;
    save.reset();
    setForm({
      sponsor: record?.sponsorFamilyMemberId ?? (record?.sponsorName ? OTHER : ''),
      sponsorName: record?.sponsorFamilyMemberId ? '' : record?.sponsorName ?? '',
      incomeSource: record?.incomeSource ?? '',
      preparedDate: toDateInput(record?.preparedDate),
      preparedBy: record?.preparedByEmployeeId ?? '',
      note: record?.note ?? '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, record]);

  const selectedMember = members.find((m) => m.id === form.sponsor);
  const isSchool = purpose === 'School';

  const submit = async () => {
    try {
      await save.mutateAsync({
        partyId,
        purpose,
        payload: {
          sponsorFamilyMemberId: form.sponsor && form.sponsor !== OTHER ? form.sponsor : null,
          sponsorName: form.sponsor === OTHER ? form.sponsorName.trim() || null : null,
          incomeSource: form.incomeSource.trim() || null,
          preparedDate: form.preparedDate || null,
          preparedByEmployeeId: form.preparedBy || null,
          note: form.note.trim() || null,
        },
      });
      setEditing(false);
    } catch {
      /* toast trong hook */
    }
  };

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 bg-white dark:bg-slate-900/60">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">{SPONSORSHIP_PURPOSE_LABELS[purpose]}</span>
            <StatusBadge
              size="sm"
              status={record?.isSponsorIdentified ? 'Identified' : 'NotIdentified'}
              tone={record?.isSponsorIdentified ? 'success' : 'warning'}
              label={record?.isSponsorIdentified ? 'Đã xác định nguồn tài chính' : 'Chưa xác định nguồn tài chính'}
            />
          </div>
          {record && !editing && (
            <dl className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5 text-[11px]">
              <div><dt className="inline text-slate-400">Người bảo lãnh: </dt><dd className="inline text-slate-700 dark:text-slate-200">{record.sponsorName || '—'}{record.sponsorRelationshipName ? ` (${record.sponsorRelationshipName})` : ''}</dd></div>
              <div><dt className="inline text-slate-400">Nguồn thu nhập: </dt><dd className="inline text-slate-700 dark:text-slate-200">{record.incomeSource || '—'}</dd></div>
              <div><dt className="inline text-slate-400">Ngày dựng: </dt><dd className="inline text-slate-700 dark:text-slate-200">{record.preparedDate ? formatDateOnly(record.preparedDate) : '—'}</dd></div>
              <div><dt className="inline text-slate-400">Người thực hiện: </dt><dd className="inline text-slate-700 dark:text-slate-200">{record.preparedByName || '—'}</dd></div>
              {record.note && <div className="sm:col-span-2"><dt className="inline text-slate-400">Ghi chú: </dt><dd className="inline text-slate-700 dark:text-slate-200">{record.note}</dd></div>}
            </dl>
          )}
          {!record && !editing && (
            <p className="mt-1 text-[11px] text-slate-500">
              Chưa có hồ sơ.{isSchool ? ' Cần có để chuyển sang mốc "Nộp trường".' : ''}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {record?.documentId && (
            <Button size="xs" variant="ghost" className="text-emerald-700 dark:text-emerald-400"
              icon={<FileText className="w-3.5 h-3.5" aria-hidden />}
              title={record.documentFileName ?? undefined}
              onClick={() => studentDirectoryService.downloadDocument(record.documentId as string, record.documentFileName || 'file-dung.pdf').catch(() => undefined)}>
              File dựng
            </Button>
          )}
          {canManage && record && !editing && (
            <>
              <input ref={fileRef} type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx"
                aria-label={`Tải file dựng ${SPONSORSHIP_PURPOSE_LABELS[purpose]}`}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) attach.mutate({ partyId, purpose, file: f });
                  e.target.value = '';
                }} />
              <Button size="xs" variant="ghost" isLoading={attach.isPending} onClick={() => fileRef.current?.click()}
                icon={<Upload className="w-3.5 h-3.5" aria-hidden />}>
                {attach.isPending ? 'Đang tải…' : record.documentId ? 'Thay file' : 'Tải file dựng'}
              </Button>
            </>
          )}
          {canManage && !editing && (
            <Button size="xs" variant="secondary" onClick={() => setEditing(true)}>{record ? 'Sửa' : 'Khai báo'}</Button>
          )}
          {canManage && record && !editing && (
            <IconButton size="xs" icon={Trash2} label="Xoá hồ sơ tài chính bảo lãnh"
              loading={remove.isPending}
              onClick={() => setConfirmDelete(true)}
              className="text-slate-500 hover:text-rose-600 dark:hover:text-rose-400" />
          )}
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Xoá hồ sơ tài chính bảo lãnh"
        description={`Xoá thông tin người bảo lãnh và file dựng của ${SPONSORSHIP_PURPOSE_LABELS[purpose].toLowerCase()}? Học viên sẽ không chuyển tiếp được sang mốc "Nộp trường" nếu thiếu hồ sơ trường.`}
        variant="danger"
        confirmLabel="Xoá"
        onConfirm={() => {
          remove.mutate({ partyId, purpose });
          setConfirmDelete(false);
        }}
      />

      {editing && (
        <div className="mt-3 space-y-3">
          <MutationErrorBanner
            error={save.error}
            onReloadLatest={() => {
              reload();
              setEditing(false);
            }}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
            <div>
              <label className={FIELD_LABEL} htmlFor={`sp-${purpose}-sponsor`}>
                Người bảo lãnh <span className="text-rose-500" aria-hidden="true">*</span>
              </label>
              <CustomSelect
                id={`sp-${purpose}-sponsor`}
                size="md"
                value={form.sponsor}
                placeholder="— Chọn —"
                onChange={(v) => {
                  const m = members.find((x) => x.id === v);
                  setForm((f) => ({ ...f, sponsor: v, incomeSource: f.incomeSource || m?.occupation || '' }));
                }}
                options={[
                  ...members.map((m) => ({
                    value: m.id ?? '',
                    label: `${m.fullName}${m.relationshipName ? ` (${m.relationshipName})` : ''}`,
                  })),
                  { value: OTHER, label: 'Người khác (nhập tên)' },
                ]}
              />
              {members.length === 0 && <p className={FIELD_HELP}>Chưa khai báo thành viên gia đình trong hồ sơ học viên.</p>}
            </div>
            {form.sponsor === OTHER ? (
              <Input
                id={`sp-${purpose}-name`}
                label="Tên người bảo lãnh"
                required
                maxLength={200}
                value={form.sponsorName}
                onChange={(e) => setForm((f) => ({ ...f, sponsorName: e.target.value }))}
              />
            ) : <div className="hidden sm:block" />}
            <div className="sm:col-span-2">
              <Input
                id={`sp-${purpose}-income`}
                label="Nguồn thu nhập / nghề nghiệp"
                required
                maxLength={500}
                value={form.incomeSource}
                placeholder={selectedMember?.occupation ? `Theo hồ sơ: ${selectedMember.occupation}` : 'Ví dụ: Nuôi tôm cua, kinh doanh tạp hoá…'}
                onChange={(e) => setForm((f) => ({ ...f, incomeSource: e.target.value }))}
              />
            </div>
            <DatePicker
              id={`sp-${purpose}-date`}
              label="Ngày dựng"
              size="md"
              value={form.preparedDate}
              maxDate={todayIso()}
              onChange={(v) => setForm((f) => ({ ...f, preparedDate: v }))}
            />
            <div>
              <label className={FIELD_LABEL} htmlFor={`sp-${purpose}-by`}>Người thực hiện</label>
              <CustomSelect
                id={`sp-${purpose}-by`}
                size="md"
                value={form.preparedBy}
                placeholder="— Chọn —"
                searchable
                onChange={(v) => setForm((f) => ({ ...f, preparedBy: v }))}
                options={[
                  { value: '', label: '— Chọn —' },
                  ...(staff.data ?? []).map((s) => ({
                    value: s.id ?? '',
                    label: `${s.fullName}${s.employeeCode ? ` · ${s.employeeCode}` : ''}`,
                  })),
                ]}
              />
            </div>
            <div className="sm:col-span-2">
              <Textarea
                id={`sp-${purpose}-note`}
                label="Ghi chú"
                rows={2}
                maxLength={1000}
                value={form.note}
                onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
              />
            </div>
            <div className="sm:col-span-2 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditing(false)} disabled={save.isPending}>Huỷ</Button>
              <Button variant="primary" onClick={submit} isLoading={save.isPending}
                disabled={!form.sponsor || (form.sponsor === OTHER && !form.sponsorName.trim())}>
                Lưu
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
