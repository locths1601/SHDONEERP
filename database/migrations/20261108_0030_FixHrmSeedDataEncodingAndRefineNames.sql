-- ============================================================================
-- Migration: 20261108_0030_FixHrmSeedDataEncodingAndRefineNames.sql
-- Description: Chuẩn hóa bộ mã ký tự Unicode Tiếng Việt cho dữ liệu cán bộ nhân sự,
--              phòng ban, chức danh công tác và tài khoản định danh người dùng.
-- ============================================================================

-- 1. Cập nhật bảng Party_Persons
UPDATE p
SET p.FirstName = N'Quản trị', p.LastName = N'Hệ thống'
FROM [dbo].[Party_Persons] p
INNER JOIN [dbo].[Hrm_Employees] e ON p.PartyId = e.PartyId
WHERE e.EmployeeCode = 'SHD-EMP-001';

UPDATE p
SET p.FirstName = N'Tuấn', p.LastName = N'Nguyễn Văn'
FROM [dbo].[Party_Persons] p
INNER JOIN [dbo].[Hrm_Employees] e ON p.PartyId = e.PartyId
WHERE e.EmployeeCode = 'SHD-SALES-001';

UPDATE p
SET p.FirstName = N'Mai', p.LastName = N'Trần Thị'
FROM [dbo].[Party_Persons] p
INNER JOIN [dbo].[Hrm_Employees] e ON p.PartyId = e.PartyId
WHERE e.EmployeeCode = 'SHD-PROC-001';

UPDATE p
SET p.FirstName = N'Min-soo', p.LastName = N'Kim'
FROM [dbo].[Party_Persons] p
INNER JOIN [dbo].[Hrm_Employees] e ON p.PartyId = e.PartyId
WHERE e.EmployeeCode = 'SHD-TEACH-001';

-- 2. Cập nhật bảng Hrm_Employees
UPDATE [dbo].[Hrm_Employees]
SET Department = N'Ban Giám Đốc',
    JobTitle = N'Quản Trị Hệ Thống & Vận Hành'
WHERE EmployeeCode = 'SHD-EMP-001';

UPDATE [dbo].[Hrm_Employees]
SET Department = N'Phòng Tuyển Sinh & Tư Vấn Du Học',
    JobTitle = N'Chuyên viên Tư vấn Tuyển sinh (Sales)'
WHERE EmployeeCode = 'SHD-SALES-001';

UPDATE [dbo].[Hrm_Employees]
SET Department = N'Phòng Xử Lý Hồ Sơ & Visa',
    JobTitle = N'Cán sự Xử lý Hồ sơ Du học'
WHERE EmployeeCode = 'SHD-PROC-001';

UPDATE [dbo].[Hrm_Employees]
SET Department = N'Khối Đào Tạo Ngôn Ngữ',
    JobTitle = N'Giáo viên Tiếng Hàn Bản ngữ'
WHERE EmployeeCode = 'SHD-TEACH-001';

-- 3. Cập nhật bảng Hrm_WorkAssignments
UPDATE wa
SET wa.DepartmentName = e.Department,
    wa.PositionTitle = e.JobTitle
FROM [dbo].[Hrm_WorkAssignments] wa
INNER JOIN [dbo].[Hrm_Employments] emp ON wa.EmploymentId = emp.Id
INNER JOIN [dbo].[Hrm_Employees] e ON emp.EmployeeId = e.Id;

-- 4. Cập nhật bảng Identity_Users
UPDATE [dbo].[Identity_Users]
SET FullName = N'Hệ thống Quản trị'
WHERE Username = 'admin';

UPDATE [dbo].[Identity_Users]
SET FullName = N'Nguyễn Văn Tuấn'
WHERE Username = 'tuan.nguyen';

UPDATE [dbo].[Identity_Users]
SET FullName = N'Trần Thị Mai'
WHERE Username = 'mai.tran';

UPDATE [dbo].[Identity_Users]
SET FullName = N'Kim Min-soo'
WHERE Username = 'minsoo.kim';
GO
