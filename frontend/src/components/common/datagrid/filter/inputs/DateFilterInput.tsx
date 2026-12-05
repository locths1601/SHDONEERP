import { DatePicker } from '@/components/common/DatePicker';
import { FilterOperator, DateRangeValue } from '../filterTypes';
import { DATE_PRESETS } from '../filterPresets';

interface DateFilterInputProps {
  operator: FilterOperator;
  value: any;
  onChange: (val: any) => void;
  showTime?: boolean;
  className?: string;
}

export function DateFilterInput({
  operator,
  value,
  onChange,
  showTime = false,
  className = '',
}: DateFilterInputProps) {
  // 1. Khoảng ngày (Date between)
  if (operator === 'date_between') {
    const range: DateRangeValue =
      typeof value === 'object' && value !== null ? value : {};

    const handlePresetClick = (presetVal: DateRangeValue) => {
      onChange(presetVal);
    };

    return (
      <div className={`flex flex-col gap-1.5 flex-1 min-w-0 ${className}`}>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <DatePicker
            value={range.from || ''}
            onChange={(val) =>
              onChange({
                ...range,
                from: val,
              })
            }
            placeholder="Từ ngày..."
            size="sm"
            showTime={showTime}
            isClearable
            containerClassName="flex-1 min-w-[125px]"
          />
          <span className="text-xs text-slate-400 shrink-0 font-medium">đến</span>
          <DatePicker
            value={range.to || ''}
            onChange={(val) =>
              onChange({
                ...range,
                to: val,
              })
            }
            placeholder="Đến ngày..."
            size="sm"
            showTime={showTime}
            isClearable
            containerClassName="flex-1 min-w-[125px]"
          />
        </div>

        {/* Quick Date Presets */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] text-slate-400 font-medium shrink-0">Nhanh:</span>
          {DATE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handlePresetClick(preset.getValue())}
              className="px-2 py-0.5 text-[10px] rounded-md bg-slate-100 hover:bg-blue-50 hover:text-blue-600 dark:bg-slate-800 dark:hover:bg-blue-950/50 dark:hover:text-sky-300 text-slate-600 dark:text-slate-300 font-medium transition-colors border border-slate-200/60 dark:border-slate-700/60 shadow-2xs cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  // 2. Ngày đơn
  const singleValue =
    typeof value === 'object' && value !== null ? value?.from || value?.to || '' : value || '';

  const getPlaceholder = () => {
    switch (operator) {
      case 'before':
        return 'Trước ngày...';
      case 'after':
        return 'Sau ngày...';
      case 'date_from':
        return 'Từ ngày (>=)...';
      case 'date_to':
        return 'Đến ngày (<=)...';
      case 'date_equals':
      default:
        return 'Chọn ngày...';
    }
  };

  return (
    <div className={`flex-1 min-w-0 ${className}`}>
      <DatePicker
        value={singleValue}
        onChange={(val) => onChange(val)}
        placeholder={getPlaceholder()}
        size="sm"
        showTime={showTime}
        isClearable
        containerClassName="w-full"
      />
    </div>
  );
}
