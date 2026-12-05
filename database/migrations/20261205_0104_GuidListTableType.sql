-- =========================================================================
-- MIGRATION: 20261205_0104_GuidListTableType.sql
-- Module: Dùng chung — nền cho TA (engine tính công, gói TA-3; ticket T03)
-- Mô tả: Kiểu bảng dbo.GuidList — danh sách GUID truyền vào stored procedure bằng tham số kiểu bảng
--        (khai báo `@Ten dbo.GuidList READONLY`), ví dụ @EmployeeIds của sp_Ta_Timecard_Calculate
--        (docs/hrm/TA_CORE_SPEC_V1.md §4: rỗng = toàn bộ nhân viên trong phạm vi).
--        Một cột [Id], khóa chính: danh sách không được trùng — phía ứng dụng (SpParameters.AddGuidList)
--        đã loại trùng trước khi gửi.
-- Lưu ý: kiểu bảng không sửa được khi đã có thủ tục dùng nó (phải gỡ hết thủ tục phụ thuộc mới DROP TYPE được),
--        nên hình dạng này coi như cố định; cần danh sách khác thì tạo kiểu mới.
-- Phụ thuộc: không.
-- Safety: Idempotent (chỉ tạo khi TYPE_ID là NULL), không đụng dữ liệu, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO

IF TYPE_ID(N'dbo.GuidList') IS NULL
    CREATE TYPE [dbo].[GuidList] AS TABLE
    (
        [Id] UNIQUEIDENTIFIER NOT NULL PRIMARY KEY CLUSTERED
    );
GO
