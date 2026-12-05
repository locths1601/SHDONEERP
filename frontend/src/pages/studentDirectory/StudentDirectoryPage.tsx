import React from 'react';
import { StudentDirectoryPage as StudentDirectoryFeaturePage } from '../../features/studentDirectory';

/**
 * Route wrapper cho tính năng Danh bạ Học viên (STUDENT-DIR-01).
 *
 * Theo Rule 20: page chỉ kết nối feature components với layout và routing,
 * không chứa logic gọi API trực tiếp.
 */
export const StudentDirectoryPage: React.FC = () => {
  return <StudentDirectoryFeaturePage />;
};

export default StudentDirectoryPage;
