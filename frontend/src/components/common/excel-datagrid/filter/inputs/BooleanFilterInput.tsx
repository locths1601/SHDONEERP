
interface BooleanFilterInputProps {
  value: any;
  onChange: (val: boolean) => void;
  className?: string;
}

export function BooleanFilterInput({
  value,
  onChange,
  className = '',
}: BooleanFilterInputProps) {
  const isTrue = value === true || value === 'true';
  const isFalse = value === false || value === 'false';

  return (
    <div className={`inline-flex items-center p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 h-[26px] shadow-2xs ${className}`}>
      <button
        type="button"
        onClick={() => onChange(true)}
        className={`px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
          isTrue
            ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-sky-400 shadow-xs'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
        }`}
      >
        CÃ³
      </button>
      <button
        type="button"
        onClick={() => onChange(false)}
        className={`px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
          isFalse
            ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-xs'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
        }`}
      >
        KhÃ´ng
      </button>
    </div>
  );
}
