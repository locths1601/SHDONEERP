import { Fingerprint } from 'lucide-react';
import { defineTaArea } from '../shared';
import { TA_LOG_VIEW_PERMISSION } from './constants';
import { TaLogPage } from './pages/TaLogPage';

/** TA-2: Log chấm công (hồ sơ chấm công của nhân viên; log, import, thiết bị ở các ticket sau). */
export default defineTaArea({
  key: 'logs',
  screens: [
    {
      path: 'ta/logs',
      permission: TA_LOG_VIEW_PERMISSION,
      page: TaLogPage,
      nav: {
        group: 'ta',
        order: 40,
        label: 'Log chấm công',
        icon: Fingerprint,
        keywords: 'log cham cong ho so cham cong ma cham cong may cham cong check-in web mobile mien cham cong attendance',
      },
    },
  ],
});
