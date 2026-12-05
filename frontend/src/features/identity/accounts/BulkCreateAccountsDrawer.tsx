import React, { useEffect, useMemo, useState } from 'react';
import { Users } from 'lucide-react';
import { Button, SearchInput, SideDrawer, StatusBadge } from '@/components/common';
import { useAccountMutation, useBulkCandidates, userAccountService, type BulkCandidate, type BulkCreateRow } from './api';

/** Lý do không tạo được tài khoản cho một hồ sơ (null = tạo được). */
export function candidateBlocker(c: BulkCandidate): string | null {
  if (!c.workEmail) return 'Thiếu email công việc';
  if (c.emailInUse) return 'Email đã có tài khoản';
  if (c.usernameInUse) return 'Mã NV đã là tên đăng nhập của tài khoản khác';
  return null;
}

/**
 * Tạo hàng loạt tài khoản cho hồ sơ nhân sự chưa có tài khoản: tên đăng nhập = mã NV, email = email công việc,
 * không mật khẩu (SSO sau, hoặc đặt lại mật khẩu từng người). Tự vào nhóm Toàn bộ nhân viên.
 */
export const BulkCreateAccountsDrawer: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [results, setResults] = useState<BulkCreateRow[] | null>(null);
  useEffect(() => { const t = window.setTimeout(() => setTerm(search.trim()), 300); return () => window.clearTimeout(t); }, [search]);
  const { data, isLoading, isError, error, refetch } = useBulkCandidates(term, isOpen);
  const rows = data?.items ?? [];
  const eligible = useMemo(() => rows.filter((r) => !candidateBlocker(r)).map((r) => r.employeeId), [rows]);
  const create = useAccountMutation((ids: string[]) => userAccountService.bulkCreate(ids),
    (r) => `Đã tạo ${r.filter((x) => x.status === 'Created').length} tài khoản.`);

  const close = () => { setSelected(new Set()); setResults(null); setSearch(''); onClose(); };
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allChecked = eligible.length > 0 && eligible.every((id) => selected.has(id));

  return (
    <SideDrawer isOpen={isOpen} onClose={close} title="Tạo tài khoản hàng loạt" icon={<Users className="h-4 w-4" />}
      subtitle="Cho hồ sơ nhân sự đang làm việc chưa có tài khoản"
      footer={results ? (
        <div className="flex justify-end"><Button onClick={close}>Đóng</Button></div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-slate-500">Đã chọn {selected.size}</span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={close}>Hủy</Button>
            <Button disabled={selected.size === 0} isLoading={create.isPending}
              onClick={async () => { try { setResults(await create.mutateAsync([...selected])); setSelected(new Set()); } catch { /* toast đã hiện */ } }}>
              Tạo {selected.size || ''} tài khoản
            </Button>
          </div>
        </div>
      )}>
      {results ? (
        <div className="space-y-2">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Tạo {results.filter((r) => r.status === 'Created').length} · bỏ qua {results.filter((r) => r.status === 'Skipped').length}.
            Tài khoản mới chưa có mật khẩu — mở từng tài khoản, bấm <b>Đặt lại mật khẩu</b> nếu cần đăng nhập bằng mật khẩu.
          </p>
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500 dark:bg-slate-800/60">
                <tr><th className="px-3 py-2">Mã NV</th><th className="px-3 py-2">Kết quả</th><th className="px-3 py-2">Tên đăng nhập / lý do</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {results.map((r) => (
                  <tr key={r.employeeId}>
                    <td className="whitespace-nowrap px-3 py-1.5 font-mono">{r.employeeCode ?? '—'}</td>
                    <td className="px-3 py-1.5"><StatusBadge status={r.status} label={r.status === 'Created' ? 'Đã tạo' : 'Bỏ qua'} tone={r.status === 'Created' ? 'success' : 'warning'} size="sm" /></td>
                    <td className="px-3 py-1.5">{r.status === 'Created' ? <span className="font-mono">{r.username}</span> : <span className="text-amber-700">{r.reason}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex min-w-0 items-center gap-2">
            <div className="min-w-0 flex-1"><SearchInput value={search} onChange={setSearch} placeholder="Mã NV, họ tên, email công việc" /></div>
            <span className="shrink-0 text-xs text-slate-500">{(data?.totalItems ?? 0).toLocaleString('vi-VN')} hồ sơ</span>
          </div>
          {isLoading ? (
            <p className="py-10 text-center text-xs text-slate-400">Đang tải hồ sơ…</p>
          ) : isError ? (
            <div className="space-y-2 py-10 text-center text-xs text-rose-500">
              <p>{(error as Error | null)?.message || 'Không tải được danh sách hồ sơ.'}</p>
              <Button variant="outline" size="sm" onClick={() => refetch()}>Thử lại</Button>
            </div>
          ) : rows.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">Mọi hồ sơ đang làm việc đều đã có tài khoản.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500 dark:bg-slate-800/60">
                  <tr>
                    <th className="w-8 px-3 py-2">
                      <input type="checkbox" aria-label="Chọn tất cả hồ sơ tạo được" checked={allChecked} disabled={eligible.length === 0}
                        onChange={(e) => setSelected(e.target.checked ? new Set(eligible) : new Set())} />
                    </th>
                    <th className="px-3 py-2">Nhân viên</th>
                    <th className="px-3 py-2">Email công việc</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rows.map((r) => {
                    const blocker = candidateBlocker(r);
                    return (
                      <tr key={r.employeeId} className={blocker ? 'opacity-70' : undefined}>
                        <td className="px-3 py-1.5">
                          <input type="checkbox" aria-label={`Chọn ${r.employeeCode}`} disabled={Boolean(blocker)} checked={selected.has(r.employeeId)} onChange={() => toggle(r.employeeId)} />
                        </td>
                        <td className="min-w-0 px-3 py-1.5">
                          <span className="block truncate font-medium text-slate-800 dark:text-slate-100">{r.employeeCode} · {r.fullName}</span>
                          <span className="block truncate text-xs text-slate-500">{[r.jobTitle, r.legalEntityName].filter(Boolean).join(' · ')}</span>
                        </td>
                        <td className="px-3 py-1.5">
                          {r.workEmail ? <span className="break-all">{r.workEmail}</span> : <span className="text-slate-400">—</span>}
                          {blocker && <span className="block text-xs text-amber-700">{blocker}</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-slate-500">Hồ sơ thiếu email công việc: mở hồ sơ nhân sự → <b>Công việc hiện tại</b> → Email công việc.</p>
        </div>
      )}
    </SideDrawer>
  );
};
