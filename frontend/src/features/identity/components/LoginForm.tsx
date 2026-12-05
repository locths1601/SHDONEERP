import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, Lock, User } from 'lucide-react';
import { useLogin } from '../hooks/useAuth';
import { LoginPayload } from '../services/authService';
import { SsoButtons } from '../sso/SsoButtons';

const inputCls = (hasError: boolean) =>
  `w-full h-10 pl-10 pr-4 text-sm rounded-md border bg-card text-foreground placeholder:text-muted-foreground transition focus:outline-none focus:ring-2 ${
    hasError
      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
      : 'border-border hover:border-foreground/30 focus:border-primary focus:ring-ring/20'
  }`;

export const LoginForm: React.FC = () => {
  const loginMutation = useLogin();
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginPayload>({
    defaultValues: {
      usernameOrEmail: import.meta.env.DEV ? 'admin@shdcorp.vn' : '',
      password: '',
    },
  });

  const onSubmit = (data: LoginPayload) => {
    loginMutation.mutate({ ...data, usernameOrEmail: data.usernameOrEmail.trim() });
  };

  const detectCaps = (e: React.KeyboardEvent<HTMLInputElement>) =>
    setCapsLock(e.getModifierState?.('CapsLock') ?? false);

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 short:space-y-3" noValidate>
      {loginMutation.isError && (
        <div
          role="alert"
          className="flex items-start gap-2 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70 text-xs sm:text-sm text-rose-700 dark:text-rose-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            {(loginMutation.error as any)?.message ||
              'Đăng nhập không thành công. Vui lòng kiểm tra lại thông tin.'}
          </span>
        </div>
      )}

      <div>
        <label htmlFor="login-user" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          Tên đăng nhập hoặc email
        </label>
        <div className="relative">
          <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="login-user"
            type="text"
            autoComplete="username"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            {...register('usernameOrEmail', { required: 'Vui lòng nhập tên đăng nhập hoặc email' })}
            placeholder="ten.ban@shdcorp.vn"
            aria-invalid={Boolean(errors.usernameOrEmail)}
            className={inputCls(Boolean(errors.usernameOrEmail))}
          />
        </div>
        {errors.usernameOrEmail && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400 mt-1">{errors.usernameOrEmail.message}</p>
        )}
      </div>

      <div>
        <label htmlFor="login-password" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          Mật khẩu
        </label>
        <div className="relative">
          <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="login-password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            {...register('password', { required: 'Vui lòng nhập mật khẩu' })}
            onKeyUp={detectCaps}
            onKeyDown={detectCaps}
            placeholder="Nhập mật khẩu"
            aria-invalid={Boolean(errors.password)}
            className={`${inputCls(Boolean(errors.password))} pr-11`}
          />
          <button
            type="button"
            aria-pressed={showPassword}
            onClick={() => setShowPassword((v) => !v)}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        {errors.password && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400 mt-1">{errors.password.message}</p>
        )}
        {capsLock && !errors.password && (
          <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">Caps Lock đang bật.</p>
        )}
      </div>

      <button
        type="submit"
        disabled={loginMutation.isPending}
        className="group w-full h-10 inline-flex items-center justify-center gap-2 rounded-md bg-btn-primary text-btn-primary-foreground text-sm font-semibold shadow-md shadow-btn-primary/20 hover:bg-btn-primary-hover active:bg-btn-primary-active active:scale-[0.99] focus:outline-none focus:ring-2 focus:ring-ring/40 disabled:opacity-70 transition-all cursor-pointer"
      >
        {loginMutation.isPending ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" /> Đang đăng nhập…
          </>
        ) : (
          <>
            Vào không gian làm việc
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
          </>
        )}
      </button>

      <SsoButtons />

      <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
        Quên mật khẩu hoặc chưa có tài khoản? Liên hệ quản trị hệ thống của đơn vị.
      </p>

      {import.meta.env.DEV && (
        <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-600 dark:text-slate-300 short:hidden">
          <p className="font-semibold text-slate-700 dark:text-slate-200 mb-0.5">Môi trường phát triển · tài khoản khởi tạo</p>
          <p>
            Email: <code className="bg-white dark:bg-slate-900 px-1 py-0.5 rounded font-mono border border-slate-200 dark:border-slate-700">admin@shdcorp.vn</code>
          </p>
          <p className="mt-0.5">
            Mật khẩu: <code className="bg-white dark:bg-slate-900 px-1 py-0.5 rounded font-mono border border-slate-200 dark:border-slate-700">ChangeMeOnFirstLogin@2026!</code>
          </p>
        </div>
      )}
    </form>
  );
};
