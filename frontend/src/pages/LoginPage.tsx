import React, { useEffect, useMemo, useState } from 'react';
import { Briefcase, GraduationCap, Moon, ShieldCheck, Sun, Sunrise, Sunset, Wallet } from 'lucide-react';
import { LoginForm } from '../features/identity/components/LoginForm';
import { useTheme } from '../contexts/ThemeContext';
import { ShdLogo } from '../components/common/ShdLogo';

/** Thông điệp truyền động lực — xoay vòng ở bảng thương hiệu. */
const MESSAGES = [
  { title: 'Mỗi hồ sơ là một ước mơ du học.', body: 'Sự chính xác của bạn hôm nay mở cánh cửa tương lai cho học viên SHD ngày mai.' },
  { title: 'Tận tâm trong từng chi tiết.', body: 'Một giấy tờ đúng hạn, một cuộc gọi đúng lúc — học viên luôn cảm nhận được sự chăm chút.' },
  { title: 'Cùng nhau, đi xa hơn.', body: 'Tuyển sinh, hồ sơ, tài chính, nhân sự — một nền tảng, một đội ngũ, một mục tiêu chung.' },
  { title: 'Đúng hạn là lời cam kết.', body: 'Theo dõi tiến độ minh bạch để không học viên nào bị bỏ lỡ kỳ nhập học.' },
];

const PILLARS = [
  { icon: <GraduationCap className="w-4 h-4" />, label: 'Học viên & Hồ sơ du học' },
  { icon: <Wallet className="w-4 h-4" />, label: 'Tài chính & Công nợ' },
  { icon: <Briefcase className="w-4 h-4" />, label: 'Nhân sự & Tổ chức' },
  { icon: <ShieldCheck className="w-4 h-4" />, label: 'Phân quyền & Kiểm toán' },
];

const greeting = () => {
  const h = new Date().getHours();
  if (h < 11) return { text: 'Chào buổi sáng', icon: <Sunrise className="w-3.5 h-3.5" /> };
  if (h < 14) return { text: 'Chào buổi trưa', icon: <Sun className="w-3.5 h-3.5" /> };
  if (h < 18) return { text: 'Chào buổi chiều', icon: <Sunset className="w-3.5 h-3.5" /> };
  return { text: 'Chào buổi tối', icon: <Moon className="w-3.5 h-3.5" /> };
};

export const LoginPage: React.FC = () => {
  const [idx, setIdx] = useState(0);
  const hello = useMemo(greeting, []);
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  useEffect(() => {
    document.title = 'Đăng nhập | SHD OneERP';
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    const t = window.setInterval(() => setIdx((i) => (i + 1) % MESSAGES.length), 6000);
    return () => window.clearInterval(t);
  }, []);

  const msg = MESSAGES[idx];

  return (
    <div className="min-h-[100dvh] w-full grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] bg-[var(--app-bg,#ffffff)] text-foreground">
      {/* ===== Bảng thương hiệu SHD ===== */}
      <section className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-[#181214] text-white p-10 xl:p-14 short:p-7">
        <div
          className="absolute inset-0 opacity-[0.07] pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.6) 1px, transparent 1px)',
            backgroundSize: '44px 44px',
            maskImage: 'radial-gradient(ellipse at 30% 40%, black 30%, transparent 75%)',
          }}
        />
        <div className="absolute -top-32 -left-24 w-[28rem] h-[28rem] rounded-full bg-[#D92528]/35 blur-3xl pointer-events-none" />
        <div className="absolute bottom-[-10rem] right-[-6rem] w-[30rem] h-[30rem] rounded-full bg-[#E86245]/25 blur-3xl pointer-events-none" />
        <div className="absolute top-1/3 right-1/4 w-56 h-56 rounded-full bg-rose-400/10 blur-3xl pointer-events-none" />

        {/* Logo SHD */}
        <div className="relative flex items-center gap-3.5">
          <ShdLogo variant="full" size="lg" />
          <div className="border-l border-white/20 pl-3.5">
            <div className="font-bold text-lg tracking-wide leading-none">OneERP</div>
            <div className="text-[11px] uppercase tracking-[0.18em] text-rose-200/85 mt-1">Tập đoàn Giáo dục SHD</div>
          </div>
        </div>

        {/* Thông điệp */}
        <div className="relative max-w-xl">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-xs text-rose-100">
            {hello.icon} {hello.text}, chúc bạn một ngày làm việc hiệu quả!
          </span>
          <div key={idx} className="mt-6 short:mt-3 animate-[fadeUp_.6s_ease-out] motion-reduce:animate-none">
            <h1 className="text-4xl xl:text-5xl short:text-3xl font-extrabold leading-[1.15] tracking-tight">
              <span className="bg-gradient-to-r from-white via-rose-100 to-orange-200 bg-clip-text text-transparent">{msg.title}</span>
            </h1>
            <p className="mt-4 short:mt-2 text-base xl:text-lg short:text-sm text-zinc-300 leading-relaxed">{msg.body}</p>
          </div>
          <div className="mt-6 short:mt-3 flex items-center gap-1.5" role="tablist" aria-label="Thông điệp">
            {MESSAGES.map((m, i) => (
              <button
                key={m.title}
                type="button"
                role="tab"
                aria-selected={i === idx}
                aria-label={`Thông điệp ${i + 1}`}
                onClick={() => setIdx(i)}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${i === idx ? 'w-8 bg-[#E86245]' : 'w-3 bg-white/25 hover:bg-white/40'}`}
              />
            ))}
          </div>

          <div className="mt-10 short:mt-4 grid grid-cols-2 gap-3 short:gap-2 max-w-lg short:hidden">
            {PILLARS.map((p) => (
              <div key={p.label} className="flex items-center gap-2.5 px-3.5 py-3 rounded-xl bg-white/[0.06] border border-white/10 backdrop-blur-sm">
                <span className="w-8 h-8 rounded-lg bg-[#D92528]/25 text-rose-200 flex items-center justify-center shrink-0">{p.icon}</span>
                <span className="text-sm text-zinc-200">{p.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative flex items-center justify-between text-xs text-zinc-400">
          <span>© {new Date().getFullYear()} Tập đoàn Giáo dục SHD</span>
          <span>Một nền tảng · Một đội ngũ · Một mục tiêu</span>
        </div>
      </section>

      {/* ===== Biểu mẫu đăng nhập ===== */}
      <section className="relative flex flex-col min-h-[100dvh] bg-[var(--app-bg,#ffffff)]">
        <div className="absolute right-4 top-4 z-20">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Chuyển sang nền sáng' : 'Chuyển sang nền tối'}
            title={isDark ? 'Chuyển sang nền sáng' : 'Chuyển sang nền tối'}
            className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-white/15 lg:border-border bg-white/10 lg:bg-card text-white lg:text-muted-foreground hover:bg-white/20 lg:hover:bg-muted transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        {/* Đầu trang trên màn hình hẹp */}
        <div className="lg:hidden relative overflow-hidden bg-[#181214] text-white px-6 pt-8 pb-14 short:pt-5 short:pb-10">
          <div className="absolute -top-20 -right-16 w-64 h-64 rounded-full bg-[#D92528]/35 blur-3xl pointer-events-none" />
          <div className="relative flex items-center gap-3">
            <ShdLogo variant="full" size="md" />
            <div className="border-l border-white/20 pl-3">
              <div className="font-bold leading-none">OneERP</div>
              <div className="text-[10px] uppercase tracking-[0.18em] text-rose-200/85 mt-1">Tập đoàn Giáo dục SHD</div>
            </div>
          </div>
          <p className="relative mt-6 short:mt-3 text-xl short:text-lg font-bold leading-snug">{MESSAGES[0].title}</p>
        </div>

        <div className="flex-1 flex items-start lg:items-center justify-center px-5 sm:px-8 -mt-8 lg:mt-0 pb-6 short:py-3">
          <div className="w-full max-w-[400px] bg-white dark:bg-slate-900 lg:dark:bg-transparent rounded-2xl lg:rounded-none p-6 sm:p-8 lg:p-0 shadow-xl shadow-slate-900/5 lg:shadow-none border border-slate-100 dark:border-slate-800 lg:border-0">
            <div className="mb-6 short:mb-4">
              <h2 className="text-2xl short:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Đăng nhập</h2>
              <p className="text-sm short:text-xs text-slate-500 dark:text-slate-400 mt-1">Chào mừng bạn quay lại không gian làm việc SHD.</p>
            </div>
            <LoginForm />
          </div>
        </div>

        <p className="pb-5 short:pb-3 text-center text-[11px] text-slate-400 dark:text-slate-500 flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5" /> Phiên đăng nhập được bảo mật và ghi nhật ký kiểm toán.
        </p>
      </section>

      <style>{`@keyframes fadeUp{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}`}</style>
    </div>
  );
};
