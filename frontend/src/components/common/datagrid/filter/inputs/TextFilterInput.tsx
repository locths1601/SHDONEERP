import { X } from 'lucide-react';

interface TextFilterInputProps {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
}

export function TextFilterInput({
  value,
  onChange,
  placeholder = 'Nhập từ khóa...',
  className = '',
}: TextFilterInputProps) {
  return (
    <div className={`relative flex items-center flex-1 min-w-0 ${className}`}>
      <input
        type="text"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label="Giá trị văn bản lọc"
        className="h-[26px] w-full px-2.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="absolute right-2 p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded cursor-pointer"
          aria-label="Xóa giá trị"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
