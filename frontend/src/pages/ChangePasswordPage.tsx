import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Check, KeyRound, LogOut, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Input } from '@/components/common';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { apiClient } from '@/lib/apiClient';
import { useAuthStore } from '@/stores/authStore';
import type { LoginResult } from '@/features/identity/services/authService';

/** Chính sách mật khẩu — khớp ChangePasswordRequestValidator ở backend. */
export const PASSWORD_RULES: Array<{ label: string; test: (p: string) => boolean }> = [
  { label: 'Ít nhất 12 ký tự', test: (p) => p.length >= 12 },
  { label: 'Có chữ in hoa', test: (p) => /[A-Z]/.test(p) },
  { label: 'Có chữ thường', test: (p) => /[a-z]/.test(p) },
  { label: 'Có chữ số', test: (p) => /[0-9]/.test(p) },
  { label: 'Có ký tự đặc biệt', test: (p) => /[\W_]/.test(p) },
];

/**
 * Đổi mật khẩu. Bắt buộc khi đăng nhập lần đầu bằng mật khẩu tạm / sau khi admin đặt lại —
 * khi đó backend chặn mọi API khác (PASSWORD_CHANGE_REQUIRED) và mọi trang chuyển về đây.
 */
export const ChangePasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, isAuthenticated, setAuth, logout } = useAuthStore();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);

  if (!isAuthenticated || !user) return <Navigate to="/login" replace />;
  const forced = user.mustChangePassword;
  const allOk = PASSWORD_RULES.every((r) => r.test(next)) && next === confirm && next !== current;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (next !== confirm) {
      setError({ message: 'Mật khẩu nhập lại không khớp.' });
      return;
    }
    setSaving(true);
    try {
      const result = await apiClient.post<LoginResult>('/auth/change-password', {
        currentPassword: current,
        newPassword: next,
      });
      setAuth(result.user, result.accessToken, result.refreshToken);
      toast.success('Đã đổi mật khẩu thành công.');
      navigate('/', { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-slate-50 px-4 py-6 short:py-3 dark:bg-slate-950">
      <form
        onSubmit={submit}
        className="w-full max-w-md space-y-4 short:space-y-3 rounded-xl border border-slate-200 bg-white p-6 short:p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="space-y-1">
          <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-slate-100">
            <KeyRound className="h-5 w-5 text-blue-600 dark:text-sky-400" /> Đổi mật khẩu
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {forced ? (
              <>
                Tài khoản <b className="text-slate-800 dark:text-slate-200">{user.username}</b> đang dùng mật khẩu tạm. Đặt mật khẩu mới để tiếp tục.
              </>
            ) : (
              <>
                Tài khoản <b className="text-slate-800 dark:text-slate-200">{user.username}</b>
              </>
            )}
          </p>
        </div>

        <MutationErrorBanner error={error} />

        <Input
          id="cp-current"
          label={forced ? 'Mật khẩu tạm (hiện tại)' : 'Mật khẩu hiện tại'}
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          helperText="Tài khoản chưa có mật khẩu (chỉ SSO) thì để trống."
        />
        <Input
          id="cp-new"
          label="Mật khẩu mới"
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
        />
        <ul className="grid grid-cols-2 gap-1.5 text-xs max-sm:grid-cols-1 rounded-lg bg-slate-50 dark:bg-slate-800/60 p-2.5 border border-slate-100 dark:border-slate-800" aria-label="Yêu cầu mật khẩu">
          {PASSWORD_RULES.map((r) => {
            const ok = r.test(next);
            return (
              <li
                key={r.label}
                className={`flex items-center gap-1.5 ${ok ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-500 dark:text-slate-400'}`}
              >
                {ok ? <Check className="h-3.5 w-3.5 shrink-0" /> : <X className="h-3.5 w-3.5 shrink-0 opacity-60" />}
                {r.label}
              </li>
            );
          })}
          <li
            className={`flex items-center gap-1.5 ${next && next !== current ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-500 dark:text-slate-400'}`}
          >
            {next && next !== current ? <Check className="h-3.5 w-3.5 shrink-0" /> : <X className="h-3.5 w-3.5 shrink-0 opacity-60" />}
            Khác mật khẩu hiện tại
          </li>
        </ul>
        <Input
          id="cp-confirm"
          label="Nhập lại mật khẩu mới"
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={confirm && confirm !== next ? 'Chưa khớp mật khẩu mới.' : undefined}
        />
        <div className="flex items-center justify-between gap-2 pt-1">
          <Button
            type="button"
            variant="ghost"
            className="gap-1"
            onClick={() => {
              logout();
              navigate('/login', { replace: true });
            }}
          >
            <LogOut className="h-4 w-4" /> Đăng xuất
          </Button>
          <div className="flex gap-2">
            {!forced && (
              <Button type="button" variant="outline" onClick={() => navigate(-1)}>
                Hủy
              </Button>
            )}
            <Button type="submit" disabled={!allOk} isLoading={saving}>
              Đổi mật khẩu
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
};
