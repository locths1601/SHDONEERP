import {
  format,
  
  
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  startOfQuarter,
  endOfQuarter,
} from 'date-fns';
import { DateRangeValue } from './filterTypes';

export interface DatePreset {
  id: string;
  label: string;
  getValue: (referenceDate?: Date) => DateRangeValue;
}

export const DATE_PRESETS: DatePreset[] = [
  {
    id: 'today',
    label: 'Hôm nay',
    getValue: (ref = new Date()) => {
      const todayStr = format(ref, 'yyyy-MM-dd');
      return { from: todayStr, to: todayStr };
    },
  },
  {
    id: 'this_week',
    label: 'Tuần này',
    getValue: (ref = new Date()) => {
      const start = startOfWeek(ref, { weekStartsOn: 1 });
      const end = endOfWeek(ref, { weekStartsOn: 1 });
      return {
        from: format(start, 'yyyy-MM-dd'),
        to: format(end, 'yyyy-MM-dd'),
      };
    },
  },
  {
    id: 'this_month',
    label: 'Tháng này',
    getValue: (ref = new Date()) => {
      const start = startOfMonth(ref);
      const end = endOfMonth(ref);
      return {
        from: format(start, 'yyyy-MM-dd'),
        to: format(end, 'yyyy-MM-dd'),
      };
    },
  },
  {
    id: 'this_quarter',
    label: 'Quý này',
    getValue: (ref = new Date()) => {
      const start = startOfQuarter(ref);
      const end = endOfQuarter(ref);
      return {
        from: format(start, 'yyyy-MM-dd'),
        to: format(end, 'yyyy-MM-dd'),
      };
    },
  },
];
