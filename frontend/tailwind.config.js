import plugin from 'tailwindcss/plugin';
import defaultTheme from 'tailwindcss/defaultTheme';

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      screens: {
        // Màn hình THẤP (laptop 1366x768, màn 1080p zoom 125–150%): viewport cao ≤ 800px.
        // Dùng `short:` để nén khung trang (header, tiêu đề, banner, toolbar) và nhường chiều cao cho lưới dữ liệu.
        // Xem quy tắc tại .cursor/rules/25-ui-ux-experience.mdc (mục Responsive).
        short: { raw: '(max-height: 800px)' },
      },
      fontSize: {
        // 11px — mã NV, mã hồ sơ, tiêu đề cột lưới, chú thích phụ. Thiếu khai báo này thì `text-2xs` rơi về 16px.
        '2xs': ['0.6875rem', { lineHeight: '1rem' }],
      },
      spacing: {
        '0.2': '0.05rem',
        '4.5': '1.125rem',
        '6.5': '1.625rem',
        '7.5': '1.875rem',
        '8.5': '2.125rem',
        '9.5': '2.375rem',
      },
      boxShadow: {
        '2xs': '0 1px 1px 0 rgb(15 23 42 / 0.04)',
        xs: '0 1px 2px 0 rgb(15 23 42 / 0.06)',
      },
      backdropBlur: {
        xs: '2px',
      },
      ringWidth: {
        '1.5': '1.5px',
      },
      colors: {
        slate: {
          850: '#162033',
        },
        border: 'hsl(var(--border) / <alpha-value>)',
        input: 'hsl(var(--input) / <alpha-value>)',
        ring: 'hsl(var(--ring) / <alpha-value>)',
        background: 'hsl(var(--background) / <alpha-value>)',
        foreground: 'hsl(var(--foreground) / <alpha-value>)',
        card: {
          DEFAULT: 'hsl(var(--card) / <alpha-value>)',
          foreground: 'hsl(var(--card-foreground) / <alpha-value>)',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover) / <alpha-value>)',
          foreground: 'hsl(var(--popover-foreground) / <alpha-value>)',
        },
        primary: {
          DEFAULT: 'hsl(var(--primary) / <alpha-value>)',
          foreground: 'hsl(var(--primary-foreground) / <alpha-value>)',
          hover: 'hsl(var(--primary-hover) / <alpha-value>)',
          soft: 'hsl(var(--primary-soft) / <alpha-value>)',
        },
        'btn-primary': {
          DEFAULT: 'hsl(var(--btn-primary) / <alpha-value>)',
          hover: 'hsl(var(--btn-primary-hover) / <alpha-value>)',
          active: 'hsl(var(--btn-primary-active) / <alpha-value>)',
          foreground: 'hsl(var(--btn-primary-foreground) / <alpha-value>)',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary) / <alpha-value>)',
          foreground: 'hsl(var(--secondary-foreground) / <alpha-value>)',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive) / <alpha-value>)',
          foreground: 'hsl(var(--destructive-foreground) / <alpha-value>)',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted) / <alpha-value>)',
          foreground: 'hsl(var(--muted-foreground) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent) / <alpha-value>)',
          foreground: 'hsl(var(--accent-foreground) / <alpha-value>)',
        },
      },
    },
  },
  plugins: [
    // Breakpoint `raw` (`short`) khiến Tailwind tự tắt các biến thể `max-sm:`/`max-md:`/`max-lg:`/`max-xl:`/`max-2xl:`.
    // Đăng ký lại chúng với đúng media query Tailwind 3.4 dùng (`not all and (min-width: …)`),
    // giữ nguyên `short:` và thứ tự CSS hiện có.
    plugin(({ addVariant }) => {
      Object.entries(defaultTheme.screens).forEach(([name, minWidth]) => {
        addVariant(`max-${name}`, `@media not all and (min-width: ${minWidth})`);
      });
    }),
  ],
};
