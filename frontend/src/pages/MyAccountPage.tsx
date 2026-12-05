import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { KeyRound, Link2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button, PageContainer, StatusBadge } from '@/components/common';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { formatUtcDateTime } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { ssoService, useMySsoLinks, useSsoProviders, type SsoProvider } from '@/features/identity/sso/api';
import { ssoErrorMessage } from '@/features/identity/sso/ssoErrors';
import { ProviderMark } from '@/features/identity/sso/SsoButtons';

/**
 * Tài khoản của tôi: thông tin đăng nhập, đổi mật khẩu, liên kết Microsoft / Google (thiết kế §5.6 —
 * cách duy nhất để admin và tài khoản không gắn hồ sơ dùng SSO). Gỡ liên kết do quản trị viên làm.
 */
export const MyAccountPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const { data: providers, isLoading: loadingProviders } = useSsoProviders();
  const { data: links, isLoading: loadingLinks, isError, error, refetch } = useMySsoLinks();
  const [starting, setStarting] = useState<SsoProvider | null>(null);

  const link = async (provider: SsoProvider) => {
    setStarting(provider);
    try {
      const { url } = await ssoService.startLink(provider);
      window.location.assign(url);
    } catch (err) {
      setStarting(null);
      const e = err as { code?: string; message?: string };
      toast.error(e.code?.startsWith('SSO_') ? ssoErrorMessage(e.code) : e.message || ssoErrorMessage(null));
    }
  };

  const enabled = providers ?? [];
  const linkedOf = (p: string) => (links ?? []).filter((l) => l.provider === p);

  return (
    <PageContainer
      compact
      title="Tài khoản của tôi"
      subtitle="Thông tin đăng nhập và liên kết tài khoản công ty"
      breadcrumbs={[{ label: 'Trang chủ', href: '/' }, { label: 'Tài khoản của tôi' }]}
    >
      <div className="grid max-w-3xl gap-4">
        <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <p className="font-semibold text-slate-900 dark:text-slate-100">{user?.fullName}</p>
              <p className="break-all text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                <span className="font-mono">{user?.username}</span>
                {user?.email ? ` · ${user.email}` : ''}
              </p>
            </div>
            <Button asChild variant="outline">
              <Link to="/change-password">
                <KeyRound className="h-4 w-4 mr-1.5" /> Đổi mật khẩu
              </Link>
            </Button>
          </div>
        </section>

        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 shadow-2xs">
          <div className="space-y-0.5">
            <h2
              className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100"
              title="Liên kết xong, bạn đăng nhập được bằng nút Microsoft / Google ở trang đăng nhập. Cần gỡ liên kết thì liên hệ quản trị hệ thống."
            >
              <Link2 className="h-4 w-4 text-blue-600 dark:text-sky-400" /> Đăng nhập bằng tài khoản công ty (SSO)
            </h2>
            <p className="sr-only">
              Liên kết xong, bạn đăng nhập được bằng nút Microsoft / Google ở trang đăng nhập. Cần gỡ liên kết thì liên hệ quản trị hệ thống.
            </p>
          </div>

          {loadingProviders || loadingLinks ? (
            <BlockSkeleton blocks={2} />
          ) : isError ? (
            <QueryErrorState compact error={error} onRetry={() => refetch()} title="Không tải được liên kết đăng nhập" />
          ) : enabled.length === 0 && (links ?? []).length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-xs sm:text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Hệ thống chưa bật đăng nhập Microsoft / Google.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
              {Array.from(new Set([...enabled.map((p) => p.provider), ...(links ?? []).map((l) => l.provider)])).map((p) => {
                const linked = linkedOf(p);
                const canLink = enabled.some((x) => x.provider === p);
                return (
                  <li key={p} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ProviderMark provider={p} className="h-5 w-5 shrink-0" />
                      <div className="min-w-0 text-sm">
                        <p className="font-medium text-slate-800 dark:text-slate-100">{p}</p>
                        {linked.length > 0 ? (
                          linked.map((l) => (
                            <p key={l.id} className="break-all text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              {l.emailAtLink ?? 'Đã liên kết'} · liên kết {formatUtcDateTime(l.linkedAtUtc)}
                              {l.lastUsedAtUtc ? ` · dùng gần nhất ${formatUtcDateTime(l.lastUsedAtUtc)}` : ''}
                            </p>
                          ))
                        ) : (
                          <p className="text-xs text-slate-500 dark:text-slate-400">Chưa liên kết</p>
                        )}
                      </div>
                    </div>
                    {linked.length === 0 && canLink && (
                      <Button
                        size="sm"
                        variant="outline"
                        isLoading={starting === p}
                        disabled={starting !== null}
                        onClick={() => link(p)}
                      >
                        Liên kết {p}
                      </Button>
                    )}
                    {linked.length > 0 && <StatusBadge status="Active" label="Đã liên kết" size="sm" />}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </PageContainer>
  );
};
