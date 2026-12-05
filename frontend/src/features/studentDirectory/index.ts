/**
 * Barrel export của feature Danh bạ Học viên (STUDENT-DIR-01).
 *
 * Theo Rule 20 (Module-First Directory Layout): page chỉ kết nối feature components
 * với layout và routing, không chứa logic gọi API trực tiếp.
 */
export { StudentDirectoryPage } from './pages/StudentDirectoryPage';
export { StudentProfileDrawer } from './components/StudentProfileDrawer';
export { StudentQuickEntryGrid } from './components/StudentQuickEntryGrid';
export { useStudentDirectoryPaged, useStudentDirectoryDetail } from './hooks/useStudentDirectory';
export { studentDirectoryService } from './services/studentDirectoryService';
export {
  STUDENT_DIRECTORY_PERMISSIONS,
  type StudentDirectoryFilterQuery,
  type StudentDirectoryListItem,
  type StudentDirectoryDetail,
} from './types/studentDirectory';
