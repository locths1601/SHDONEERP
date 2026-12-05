import React, { useState } from 'react';
import { cn } from '@/lib/utils';

export interface ShdLogoProps {
  /**
   * - `full`: Logo hình chữ nhật SHD nguyên bản (tỷ lệ 732×300), dùng cho Sidebar mở rộng & trang đăng nhập.
   * - `compact`: Huy hiệu vuông đỏ SHD (32px–36px), dùng cho Sidebar thu gọn & thanh tiêu đề di động.
   */
  variant?: 'full' | 'compact';
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

/**
 * Biểu trưng thương hiệu SHD (#D92528 nền đỏ — chữ SHD trắng đậm).
 * Tự động rơi về huy hiệu chữ sắc nét nếu ảnh tĩnh chưa sẵn sàng (vd. môi trường test/offline).
 */
export const ShdLogo: React.FC<ShdLogoProps> = ({
  variant = 'full',
  className,
  size = 'md',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (variant === 'compact') {
    const dim =
      size === 'sm'
        ? 'w-7 h-7 text-[10px] rounded-md'
        : size === 'lg'
          ? 'w-10 h-10 text-xs rounded-lg'
          : 'w-8 h-8 text-[11px] rounded-md';

    return (
      <span
        className={cn(
          'inline-flex items-center justify-center bg-[#D92528] text-white font-black tracking-tight shrink-0 select-none shadow-xs ring-1 ring-inset ring-white/15',
          dim,
          className,
        )}
        aria-label="SHD"
      >
        SHD
      </span>
    );
  }

  const heightCls =
    size === 'sm' ? 'h-6' : size === 'lg' ? 'h-9' : 'h-7';

  if (imgFailed) {
    return (
      <span
        className={cn(
          'inline-flex items-center justify-center px-2.5 bg-[#D92528] text-white font-black tracking-tight rounded-md shrink-0 select-none shadow-xs',
          heightCls,
          size === 'lg' ? 'text-base' : 'text-xs',
          className,
        )}
        aria-label="SHD"
      >
        SHD
      </span>
    );
  }

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-[5px] overflow-hidden bg-[#D92528] shadow-xs ring-1 ring-black/10 dark:ring-white/15 shrink-0 select-none',
        heightCls,
        className,
      )}
    >
      <img
        src="/shd-logo.png"
        alt="SHD"
        onError={() => setImgFailed(true)}
        className="h-full w-auto object-contain block"
        draggable={false}
      />
    </span>
  );
};

export default ShdLogo;
