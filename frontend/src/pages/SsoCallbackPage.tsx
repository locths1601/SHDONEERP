import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores/authStore';
import { ssoBind, ssoService } from '@/features/identity/sso/api';
import { parseSsoFragment, ssoErrorMessage } from '@/features/identity/sso/ssoErrors';

/**
 * Backend chuyển về đây sau khi nhà cung cấp SSO xác thực (thiết kế §5.6):
 * #code=… (đổi lấy token, kèm giá trị bind của tab), #linkCode=… (xác nhận liên kết bằng token đang đăng nhập)
 * hoặc #error=… — xóa phần # khỏi URL ngay khi đọc.
 */
export const SsoCallbackPage: React.FC = () => {
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const handled = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (handled.current) return; // StrictMode chạy effect 2 lần — mã chỉ dùng được 1 lần
    handled.current = true;
    const fragment = parseSsoFragment(window.location.hash);
    window.history.replaceState(null, '', window.location.pathname);

    if (fragment.kind === 'linkCode') {
      if (!isAuthenticated) { setError('Phiên đăng nhập đã hết — đăng nhập lại rồi liên kết từ trang Tài khoản của tôi.'); return; }
      ssoService.confirmLink(fragment.code)
        .then((r) => toast.success(`Đã liên kết tài khoản ${r.provider === 'Google' ? 'Google' : 'Microsoft'}.`))
        .catch((err: { code?: string; message?: string }) => toast.error(err.code ? ssoErrorMessage(err.code) : err.message || ssoErrorMessage(null)))
        .finally(() => navigate('/account', { replace: true }));
      return;
    }
    if (fragment.kind === 'error') {
      if (fragment.linkMode) {
        toast.error(ssoErrorMessage(fragment.code));
        navigate('/account', { replace: true });
      } else {
        setError(ssoErrorMessage(fragment.code));
      }
      return;
    }
    ssoService.exchange(fragment.code, ssoBind.take())
      .then((result) => {
        setAuth(result.user, result.accessToken, result.refreshToken);
        toast.success(`Chào mừng trở lại, ${result.user.fullName}!`);
        navigate('/', { replace: true });
      })
      .catch((err: { code?: string; message?: string }) => setError(err.code ? ssoErrorMessage(err.code) : err.message || ssoErrorMessage(null)));
  }, [navigate, setAuth, isAuthenticated]);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-slate-50 px-4 py-6 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {error ? (
          <div className="space-y-4">
            <AlertCircle className="mx-auto h-8 w-8 text-rose-500" />
            <div className="space-y-1">
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Không đăng nhập được</h1>
              <p role="alert" className="text-sm text-slate-600 dark:text-slate-300">{error}</p>
            </div>
            <Link to="/login" replace className="inline-flex h-10 items-center justify-center rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700">
              Quay lại trang đăng nhập
            </Link>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin" /> Đang hoàn tất đăng nhập…
          </div>
        )}
      </div>
    </div>
  );
};
