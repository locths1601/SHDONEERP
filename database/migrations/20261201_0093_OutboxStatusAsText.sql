-- =========================================================================
-- MIGRATION: 20261201_0093_OutboxStatusAsText.sql
-- Module: Platform (CR-SYS-02) — sửa lỗi phát hiện khi kiểm thử B2 trên DB thật
-- Mô tả:
--   System_OutboxMessages.Status là NVARCHAR (0013, mặc định 'Pending') nhưng EF trước đây ghi enum dạng số ("1"),
--   khiến OutboxDispatchHostedService lỗi InvalidCastException ở mọi lượt chạy. EF nay lưu tên enum;
--   migration này chuẩn hóa các dòng đã ghi dạng số sang tên tương ứng.
-- Safety: Idempotent (chỉ cập nhật dòng có giá trị số), không xóa dữ liệu.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261201_0093: Outbox status as text ---';
GO

UPDATE [dbo].[System_OutboxMessages]
SET [Status] = CASE [Status]
                   WHEN N'1' THEN N'Pending'
                   WHEN N'2' THEN N'Pending'      -- đang xử lý dở khi dừng → xử lý lại (consumer log chống trùng)
                   WHEN N'3' THEN N'Processed'
                   WHEN N'4' THEN N'Failed'
                   WHEN N'5' THEN N'DeadLetter'
               END
WHERE [Status] IN (N'1', N'2', N'3', N'4', N'5');
PRINT CONCAT('Đã chuẩn hóa ', @@ROWCOUNT, ' dòng outbox.');
GO

PRINT '--- Migration 20261201_0093 completed ---';
GO
