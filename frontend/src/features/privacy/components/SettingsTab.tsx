import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Pencil, Plus, Save, Settings2 } from 'lucide-react';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FIELD_HELP } from '@/lib/controlSize';
import { useHasPermission } from '@/hooks/usePermission';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { LegalEntitySelect } from '@/features/crm/components/CrmUi';
import { buildSettingRows, MINOR_AGE_MAX, MINOR_AGE_MIN, validateMinorAge } from '../helpers';
import { toastPrivacyError, usePrivacySettings, useSavePrivacySetting } from '../hooks';
import { PRIVACY_PERMISSIONS } from '../types';

export const MINOR_AGE_LABEL = 'Tuổi cần người giám hộ đồng ý (AS-A-07, chờ pháp chế xác nhận)';

type SettingRow = ReturnType<typeof buildSettingRows>[number] & { id: string };

/** Tab "Thiết lập" — tuổi cần người giám hộ đồng ý: mặc định tập đoàn + ghi đè theo pháp nhân (privacy.consent.admin). */
export const SettingsTab: React.FC = () => {
  const canEdit = useHasPermission(PRIVACY_PERMISSIONS.admin);
  const q = usePrivacySettings();
  const leQ = useQuery({ queryKey: ['legal-entities', 'lookup'], queryFn: () => legalEntityService.getLookup(), staleTime: 1000 * 60 * 10 });
  const save = useSavePrivacySetting();
  const [editor, setEditor] = useState<{ open: boolean; legalEntityId: string | null; isNew: boolean; value: string }>({ open: false, legalEntityId: null, isNew: false, value: '' });
  const [touched, setTouched] = useState(false);

  const leName = useMemo(() => {
    const m = new Map((leQ.data ?? []).map((x) => [x.id, x.name] as const));
    return (id: string) => m.get(id);
  }, [leQ.data]);
  const rows: SettingRow[] = useMemo(
    () => (q.data ? buildSettingRows(q.data, leName).map((r) => ({ ...r, id: r.legalEntityId ?? 'default' })) : []),
    [q.data, leName]
  );
  const defaultValue = rows[0]?.minorAgeThreshold;
  const overriddenIds = new Set(rows.filter((r) => r.legalEntityId).map((r) => r.legalEntityId as string));

  useEffect(() => {
    if (editor.open) setTouched(false);
  }, [editor.open]);

  const num = editor.value === '' ? null : Number(editor.value);
  const valueError = validateMinorAge(num);
  const leError = editor.isNew && !editor.legalEntityId ? 'Chọn pháp nhân.' : editor.isNew && editor.legalEntityId && overriddenIds.has(editor.legalEntityId) ? 'Pháp nhân này đã có thiết lập riêng — sửa dòng đó.' : null;

  const submit = async () => {
    setTouched(true);
    if (valueError || leError) return;
    try {
      await save.mutateAsync({ legalEntityId: editor.legalEntityId, minorAgeThreshold: num as number });
      setEditor((e) => ({ ...e, open: false }));
    } catch (e) {
      toastPrivacyError(e, 'Không lưu được thiết lập.');
    }
  };

  const openEdit = (r: SettingRow) => setEditor({ open: true, legalEntityId: r.legalEntityId, isNew: false, value: String(r.minorAgeThreshold) });

  const columns: Column<SettingRow>[] = [
    {
      key: 'scope',
      header: 'Phạm vi',
      minWidth: '240px',
      stickyLeft: true,
      accessorFn: (r) => r.name,
      render: (r) => (
        <div className="flex items-center gap-2 min-w-0">
          <span className={r.isDefault ? 'text-[13px] font-semibold truncate' : 'text-[13px] truncate'}>{r.name}</span>
          {r.isDefault && <StatusBadge status="Default" label="Mặc định" tone="info" size="sm" />}
          {r.missing && <span className="text-[11px] text-amber-700 dark:text-amber-300 shrink-0">Chưa lưu — đang dùng giá trị hệ thống</span>}
        </div>
      ),
    },
    {
      key: 'age',
      header: 'Tuổi cần người giám hộ',
      width: '200px',
      align: 'right',
      accessorFn: (r) => r.minorAgeThreshold,
      render: (r) => (
        <span className="tabular-nums text-[13px] font-medium">
          Dưới {r.minorAgeThreshold} tuổi
          {!r.isDefault && defaultValue !== undefined && r.minorAgeThreshold !== defaultValue && (
            <span className="ml-1.5 text-[11px] font-normal text-slate-500">(mặc định {defaultValue})</span>
          )}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      width: '56px',
      stickyRight: true,
      hideable: false,
      render: (r) =>
        canEdit ? (
          <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              aria-label={`Sửa tuổi giám hộ — ${r.name}`}
              title="Sửa"
              onClick={() => openEdit(r)}
              className="h-[23px] w-[23px] inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-blue-500/40"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : null,
    },
  ];

  const editingName = editor.isNew ? 'pháp nhân' : editor.legalEntityId ? leName(editor.legalEntityId) ?? 'pháp nhân' : 'Mặc định tập đoàn';

  return (
    <>
      <DataGrid<SettingRow>
        gridStorageKey="privacy_settings"
        columns={columns}
        data={rows}
        rowKey={(r) => r.id}
        isLoading={q.isLoading}
        isError={q.isError}
        error={q.error}
        onRetry={() => q.refetch()}
        errorTitle="Không tải được thiết lập"
        pageSize={50}
        onRowClick={canEdit ? openEdit : undefined}
        toolbarExtraLeft={
          <span className="text-xs text-slate-600 dark:text-slate-300 truncate min-w-0" title={MINOR_AGE_LABEL}>
            {MINOR_AGE_LABEL}
          </span>
        }
        toolbarExtraRight={
          canEdit ? (
            <Button size="sm" icon={Plus} onClick={() => setEditor({ open: true, legalEntityId: null, isNew: true, value: String(defaultValue ?? 16) })} title="Thêm thiết lập riêng cho pháp nhân" aria-label="Thêm thiết lập riêng cho pháp nhân">
              <span className="hidden sm:inline">Thêm theo pháp nhân</span>
            </Button>
          ) : null
        }
        emptyIcon={<Settings2 className="w-6 h-6" />}
        emptyTitle="Chưa có thiết lập"
      />
      <Modal
        isOpen={editor.open}
        onClose={() => !save.isPending && setEditor((e) => ({ ...e, open: false }))}
        title={editor.isNew ? 'Thêm thiết lập theo pháp nhân' : `Tuổi cần người giám hộ — ${editingName}`}
        size="md"
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <Button variant="ghost" onClick={() => setEditor((e) => ({ ...e, open: false }))} disabled={save.isPending}>
              Hủy
            </Button>
            <Button icon={Save} loading={save.isPending} onClick={() => void submit()}>
              Lưu
            </Button>
          </div>
        }
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {editor.isNew && (
            <LegalEntitySelect value={editor.legalEntityId} onChange={(v) => setEditor((e) => ({ ...e, legalEntityId: v || null }))} required error={touched ? leError ?? undefined : undefined} />
          )}
          <Input
            label={MINOR_AGE_LABEL}
            type="number"
            min={MINOR_AGE_MIN}
            max={MINOR_AGE_MAX}
            step={1}
            required
            value={editor.value}
            onChange={(e) => setEditor((x) => ({ ...x, value: e.target.value }))}
            className="text-right tabular-nums"
            error={touched ? valueError ?? undefined : undefined}
            helperText={`Học sinh dưới số tuổi này cần người giám hộ hợp pháp đồng ý thay cho các mục đích yêu cầu đồng ý rõ ràng. Khoảng ${MINOR_AGE_MIN}–${MINOR_AGE_MAX}.`}
          />
          {!editor.isNew && editor.legalEntityId === null && <p className={FIELD_HELP}>Áp dụng cho mọi pháp nhân chưa có thiết lập riêng.</p>}
          <p className={FIELD_HELP}>TBD: giá trị chính thức chờ pháp chế xác nhận (AS-A-07).</p>
        </form>
      </Modal>
    </>
  );
};
