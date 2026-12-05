import React, { useState } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Edit2, Plus } from 'lucide-react';
import { Badge, Button, Can, Input, PageContainer, Select, SideDrawer, Switch } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { apiClient } from '@/lib/apiClient';
import { FORM_GRID } from '@/lib/controlSize';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import type { EmployeeCodePreview } from '@/types/employee';
import { StatusBadge } from '@/components/common/StatusBadge';

interface EmployeeCodeRule {
  id: string;
  legalEntityId?: string | null;
  legalEntityName?: string | null;
  name: string;
  pattern: string;
  sequenceScope: 'Global' | 'PerRule';
  sequenceReset: 'Never' | 'Yearly' | 'Monthly';
  sequenceStart: number;
  allowEditOnCreate: boolean;
  isActive: boolean;
  rowVersionBase64?: string | null;
}

type SaveRule = Omit<EmployeeCodeRule, 'id' | 'legalEntityName'>;

const BASE = '/hrm/employee-code';
const QUERY_KEY = ['employee-code-rules'];
const MANAGE = 'hrm.setup_catalog.manage';
const GROUP_WIDE = '__GROUP_WIDE__';

const TOKENS: { token: string; label: string }[] = [
  { token: '{LE}', label: 'Mã pháp nhân' },
  { token: '{BR}', label: 'Mã chi nhánh' },
  { token: '{YYYY}', label: 'Năm (4 số)' },
  { token: '{YY}', label: 'Năm (2 số)' },
  { token: '{MM}', label: 'Tháng' },
  { token: '{SEQ:4}', label: 'Số thứ tự' },
];

const SCOPE_OPTIONS = [
  { value: 'Global', label: 'Dùng chung một dãy số' },
  { value: 'PerRule', label: 'Dãy số riêng của công thức này' },
];
const RESET_OPTIONS = [
  { value: 'Never', label: 'Không đặt lại' },
  { value: 'Yearly', label: 'Đặt lại mỗi năm' },
  { value: 'Monthly', label: 'Đặt lại mỗi tháng' },
];

/** Dựng thử mã ngay trên trình duyệt (giống backend EmployeeCodeRule.Render) để xem trước khi chưa lưu. */
const renderSample = (pattern: string, seq: number, leCode = 'SHD', brCode = 'CN01', date = new Date()): string => {
  const seqTokens = pattern.match(/\{SEQ:[1-9]\}/g) ?? [];
  if (seqTokens.length !== 1) throw new Error('Công thức phải có đúng một mã {SEQ:n}, vd. {SEQ:4}.');
  const unknown = (pattern.match(/\{[^}]*\}/g) ?? []).filter((t) => !/^\{(LE|BR|YYYY|YY|MM|SEQ:[1-9])\}$/.test(t));
  if (unknown.length) throw new Error(`Mã thay thế không hợp lệ: ${unknown.join(', ')}.`);
  if (!/^[A-Za-z0-9_.-]*$/.test(pattern.replace(/\{[^}]*\}/g, '')))
    throw new Error('Phần chữ cố định chỉ dùng chữ không dấu, số, "-", "_" hoặc ".".');
  return pattern
    .replace('{LE}', leCode)
    .replace('{BR}', brCode)
    .replace('{YYYY}', String(date.getFullYear()))
    .replace('{YY}', String(date.getFullYear()).slice(2))
    .replace('{MM}', String(date.getMonth() + 1).padStart(2, '0'))
    .replace(/\{SEQ:([1-9])\}/, (_m, w) => String(seq).padStart(Number(w), '0'))
    .toUpperCase();
};

const EMPTY: SaveRule = {
  legalEntityId: null,
  name: '',
  pattern: 'SHD{YY}{SEQ:4}',
  sequenceScope: 'Global',
  sequenceReset: 'Yearly',
  sequenceStart: 1,
  allowEditOnCreate: false,
  isActive: true,
};

/** Thiết lập › Công thức mã nhân viên (HRM-EMP-001 mục 4.4, DEC-EMP-01). */
export const EmployeeCodeRulesPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<SaveRule | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const patternRef = React.useRef<HTMLInputElement>(null);

  const { data: rules = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => apiClient.get<EmployeeCodeRule[]>(`${BASE}/rules`),
  });
  const { data: legalEntities = [] } = useQuery({
    queryKey: ['legal-entities-lookup'],
    queryFn: async () => (await legalEntityService.getLookup()) || [],
    staleTime: 5 * 60 * 1000,
  });
  const previews = useQueries({
    queries: rules.map((r) => ({
      queryKey: [...QUERY_KEY, 'preview', r.id, r.rowVersionBase64],
      queryFn: () => apiClient.get<EmployeeCodePreview>(`${BASE}/rules/${r.id}/preview`),
    })),
  });

  const saveMutation = useMutation({
    mutationFn: async (payload: SaveRule): Promise<void> => {
      if (editingId) await apiClient.put(`${BASE}/rules/${editingId}`, payload);
      else await apiClient.post(`${BASE}/rules`, payload);
    },
    onSuccess: () => {
      toast.success(editingId ? 'Đã cập nhật công thức.' : 'Đã thêm công thức.');
      setForm(null);
      setEditingId(null);
    },
    // Lỗi (kể cả 409) hiện ở banner đầu ngăn kéo; toast chỉ báo nhanh.
    onError: (err: any) => toast.error(err?.message || 'Không lưu được công thức.'),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['employee-code-preview'] });
    },
  });

  let sample: string[] = [];
  let sampleError: string | null = null;
  if (form) {
    try {
      sample = [0, 1, 2].map((i) => renderSample(form.pattern, Math.max(form.sequenceStart, 0) + i));
    } catch (e) {
      sampleError = (e as Error).message;
    }
  }

  /** Mở ngăn kéo: xoá lỗi lần lưu trước. Sửa → chép cả rowVersion lúc mở để backend phát hiện 409. */
  const openForm = (rule: EmployeeCodeRule | null) => {
    saveMutation.reset();
    setNameError(null);
    setEditingId(rule?.id ?? null);
    setForm(rule ? { ...rule } : { ...EMPTY });
  };
  const closeForm = () => {
    setForm(null);
    setEditingId(null);
  };
  /** 409: nạp lại bản mới nhất (danh sách đã tự tải lại ở onSettled). */
  const reloadLatest = () => {
    const latest = rules.find((r) => r.id === editingId);
    saveMutation.reset();
    if (latest) setForm({ ...latest });
    else refetch();
  };

  const insertToken = (token: string) => {
    if (!form) return;
    const el = patternRef.current;
    const start = el?.selectionStart ?? form.pattern.length;
    const end = el?.selectionEnd ?? form.pattern.length;
    const next = form.pattern.slice(0, start) + token + form.pattern.slice(end);
    setForm({ ...form, pattern: next });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const columns: Column<EmployeeCodeRule>[] = [
    {
      key: 'scope',
      header: 'Phạm vi',
      width: '190px',
      render: (r) =>
        r.legalEntityId ? (
          <span title={r.legalEntityName ?? undefined}>
            <Badge variant="secondary" size="sm" className="max-w-[170px]"><span className="min-w-0 truncate">{r.legalEntityName}</span></Badge>
          </span>
        ) : (
          <Badge variant="outline" size="sm" className="whitespace-nowrap">Chung tập đoàn</Badge>
        ),
    },
    { key: 'name', header: 'Tên', minWidth: '180px', render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'pattern', header: 'Công thức', width: '170px', render: (r) => <code className="text-xs">{r.pattern}</code> },
    { key: 'sequenceScope', header: 'Bộ đếm', width: '130px', render: (r) => <span className="text-sm">{r.sequenceScope === 'Global' ? 'Dùng chung' : 'Riêng công thức'}</span> },
    { key: 'sequenceReset', header: 'Đặt lại số', width: '130px', render: (r) =>
        <span className="text-sm">{r.sequenceReset === 'Yearly' ? 'Mỗi năm' : r.sequenceReset === 'Monthly' ? 'Mỗi tháng' : 'Không đặt lại'}</span> },
    { key: 'sequenceStart', header: 'Bắt đầu từ', width: '100px', align: 'center', render: (r) => <span className="text-sm">{r.sequenceStart}</span> },
    {
      key: 'next',
      header: 'Mã kế tiếp',
      width: '230px',
      render: (r) => {
        const p = previews[rules.indexOf(r)]?.data;
        if (!r.isActive) return <span className="text-xs text-slate-400">—</span>;
        if (p?.problem) return <span className="text-xs text-amber-700 dark:text-amber-400">{p.problem}</span>;
        return <span className="font-mono text-xs">{p?.nextCodes?.join(', ') ?? '…'}</span>;
      },
    },
    {
      key: 'edit',
      header: 'Cho sửa khi tạo',
      width: '110px',
      align: 'center',
      render: (r) => (r.allowEditOnCreate ? 'Có' : 'Không'),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '110px',
      render: (r) => <StatusBadge status={r.isActive ? 'Active' : 'Inactive'} label={r.isActive ? 'Đang dùng' : 'Ngừng dùng'} size="sm" />,
    },
    {
      key: 'actions',
      header: '',
      width: '60px',
      align: 'right',
      render: (r) => (
        <Can permission={MANAGE}>
          <Button variant="ghost" size="icon" title="Sửa" aria-label={`Sửa ${r.name}`}
            onClick={() => openForm(r)}>
            <Edit2 className="h-4 w-4" />
          </Button>
        </Can>
      ),
    },
  ];

  return (
    <PageContainer
      compact
      title="Công thức mã nhân viên"
      subtitle="Mã nhân viên được hệ thống tự sinh khi tiếp nhận. Công thức riêng của pháp nhân được ưu tiên hơn công thức chung."
      breadcrumbs={[{ label: 'Nhân sự (HRM)' }, { label: 'Thiết lập' }, { label: 'Công thức mã nhân viên' }]}
      actions={
        <Can permission={MANAGE}>
          <Button onClick={() => openForm(null)}>
            <Plus className="mr-1.5 h-4 w-4" /> Thêm công thức
          </Button>
        </Can>
      }
    >
      <DataGrid columns={columns} data={rules} rowKey={(r) => r.id} isLoading={isLoading} density="compact"
        gridStorageKey="hrm-setup-employee-code-rules"
        isError={isError} error={error} onRetry={() => refetch()} errorTitle="Không tải được công thức mã nhân viên"
        emptyTitle="Chưa có công thức" emptyDescription="Chưa có công thức thì HR nhập mã nhân viên bằng tay."
        emptyAction={
          <Can permission={MANAGE}>
            <Button size="sm" onClick={() => openForm(null)}><Plus className="mr-1.5 h-4 w-4" /> Thêm công thức</Button>
          </Can>
        } />

      <SideDrawer
        isOpen={!!form}
        onClose={closeForm}
        isDirty={Boolean(
          form && (editingId
            ? (() => {
                const orig = rules.find((r) => r.id === editingId);
                return orig
                  ? form.name !== orig.name ||
                    form.pattern !== orig.pattern ||
                    form.sequenceScope !== orig.sequenceScope ||
                    form.sequenceReset !== orig.sequenceReset ||
                    form.sequenceStart !== orig.sequenceStart ||
                    form.allowEditOnCreate !== orig.allowEditOnCreate ||
                    form.isActive !== orig.isActive
                  : false;
              })()
            : Boolean(form.name.trim() || form.pattern !== EMPTY.pattern))
        )}
        title={editingId ? 'Sửa công thức mã nhân viên' : 'Thêm công thức mã nhân viên'}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={closeForm}>Hủy</Button>
            <Button isLoading={saveMutation.isPending} disabled={!!sampleError}
              onClick={() => {
                if (!form) return;
                if (!form.name.trim()) return setNameError('Nhập tên công thức.');
                saveMutation.mutate(form);
              }}>
              Lưu
            </Button>
          </div>
        }
      >
        {form && (
          <div className="space-y-4">
            <MutationErrorBanner error={saveMutation.error} onReloadLatest={editingId ? reloadLatest : undefined} />
            <Select
              label="Áp dụng cho"
              isClearable={false}
              disabled={!!editingId}
              options={[{ value: GROUP_WIDE, label: 'Chung tập đoàn' }, ...legalEntities.map((le) => ({ value: le.id, label: `Riêng ${le.name}` }))]}
              value={form.legalEntityId || GROUP_WIDE}
              onChange={(v: any) => {
                const next = String(v?.target?.value ?? v ?? '');
                setForm({ ...form, legalEntityId: next === GROUP_WIDE ? null : next });
              }}
            />
            <Input id="code-rule-name" label="Tên công thức" required value={form.name} placeholder="VD: Mã nhân viên SHD Hà Nội"
              error={nameError ?? undefined}
              onChange={(e) => { setForm({ ...form, name: e.target.value }); if (nameError) setNameError(null); }} />
            <div>
              <Input ref={patternRef} id="code-rule-pattern" label="Công thức" required className="font-mono" value={form.pattern}
                error={sampleError ?? undefined}
                onChange={(e) => setForm({ ...form, pattern: e.target.value })} />
              <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Chèn mã thay thế">
                {TOKENS.map((t) => (
                  <Button key={t.token} type="button" size="sm" variant="outline" title={t.label} onClick={() => insertToken(t.token)}>
                    {t.label} <code className="ml-1 text-xs">{t.token}</code>
                  </Button>
                ))}
              </div>
            </div>
            <div className="rounded-md border border-blue-200 bg-blue-50 p-3 dark:border-blue-900 dark:bg-blue-950/30" aria-live="polite">
              <div className="text-xs font-semibold uppercase tracking-wider text-blue-800 dark:text-blue-300">Xem trước</div>
              {sampleError ? (
                <p className="mt-1 text-sm text-rose-700 dark:text-rose-400">{sampleError}</p>
              ) : (
                <p className="mt-1 font-mono text-base font-semibold text-blue-900 dark:text-blue-100">{sample.join('   ·   ')}</p>
              )}
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Ví dụ với mã pháp nhân SHD, chi nhánh CN01, ngày hôm nay. Mã thật bỏ qua số đã có người dùng.</p>
            </div>
            <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
              <Select label="Dãy số" isClearable={false} options={SCOPE_OPTIONS} value={form.sequenceScope}
                onChange={(v: any) => setForm({ ...form, sequenceScope: String(v?.target?.value ?? v) as SaveRule['sequenceScope'] })} />
              <Select label="Đặt lại số thứ tự" isClearable={false} options={RESET_OPTIONS} value={form.sequenceReset}
                onChange={(v: any) => setForm({ ...form, sequenceReset: String(v?.target?.value ?? v) as SaveRule['sequenceReset'] })} />
              <Input id="code-rule-start" label="Số bắt đầu" type="number" min={0} value={String(form.sequenceStart)}
                helperText="Dùng khi chuyển từ hệ thống cũ (vd. 1000)."
                onChange={(e) => setForm({ ...form, sequenceStart: Math.max(0, Number(e.target.value) || 0) })} />
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
              <Switch aria-label="Cho HR sửa mã khi tạo" checked={form.allowEditOnCreate} onCheckedChange={(c) => setForm({ ...form, allowEditOnCreate: c })} />
              Cho HR sửa mã gợi ý khi tiếp nhận (mã đã lưu thì không sửa được)
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
              <Switch aria-label="Đang dùng" checked={form.isActive} onCheckedChange={(c) => setForm({ ...form, isActive: c })} />
              Đang dùng (mỗi phạm vi chỉ một công thức đang dùng — bật công thức này sẽ ngừng công thức cũ)
            </label>
          </div>
        )}
      </SideDrawer>
    </PageContainer>
  );
};

export default EmployeeCodeRulesPage;
