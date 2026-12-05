-- =========================================================================
-- MIGRATION: 20261130_0082_HrmRegistryNavigationRefresh.sql
-- Module: HRM — làm mới seed Registry (System_Features) theo menu HRM mới (gói FE-1, HRM Go-live backlog)
-- Thiết kế: docs/21_MODULE_AND_FEATURE_REGISTRY_FOUNDATION.md (§2.3 System_Features),
--           docs/hrm/HRM_GOLIVE_REVIEW_AND_BACKLOG.md (§2 Menu / FE-1)
-- Mô tả:
--   1. hrm.actions.pending (seed 20261116_0048): route '/hrm/actions/pending' + component 'PendingHrActionsPage'
--      không còn tồn tại (route chỉ còn Navigate sang hộp "Chờ tôi duyệt"). Trỏ về màn thật:
--      '/approvals?tab=hr-actions' (ApprovalInboxPage, tab "Quyết định nhân sự"), API '/api/v1/hrm/actions/pending'.
--   2. hrm.todo (seed 20261116_0050): đổi tên "Việc cần làm hôm nay" -> "Việc cần làm nhân sự"
--      cho khớp menu (tránh trùng khối "Việc hôm nay" ở Dashboard). Route '/hrm' giữ nguyên.
-- Safety: Idempotent (chỉ UPDATE theo Code, điều kiện khác giá trị đích; bỏ qua nếu bảng/cột chưa có).
--         Không sửa migration cũ. NOT_VERIFIED: chưa chạy trên DB.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL
   AND COL_LENGTH('dbo.System_Features', 'RoutePath') IS NOT NULL
   AND COL_LENGTH('dbo.System_Features', 'ComponentKey') IS NOT NULL
   AND COL_LENGTH('dbo.System_Features', 'ApiEndpoint') IS NOT NULL
   AND COL_LENGTH('dbo.System_Features', 'UpdatedAtUtc') IS NOT NULL
BEGIN
    -- 1. Quyết định chờ duyệt -> hộp Chờ tôi duyệt, tab Quyết định nhân sự
    UPDATE [dbo].[System_Features]
    SET [Name]         = N'Quyết định chờ duyệt',
        [Description]  = N'Duyệt / trả lại quyết định nhân sự cần duyệt (hộp Chờ tôi duyệt, tab Quyết định nhân sự)',
        [RoutePath]    = '/approvals?tab=hr-actions',
        [ApiEndpoint]  = '/api/v1/hrm/actions/pending',
        [ComponentKey] = 'ApprovalInboxPage',
        [UpdatedAtUtc] = SYSUTCDATETIME()
    WHERE [Code] = 'hrm.actions.pending'
      AND (   ISNULL([RoutePath], '')    <> '/approvals?tab=hr-actions'
           OR ISNULL([ApiEndpoint], '')  <> '/api/v1/hrm/actions/pending'
           OR ISNULL([ComponentKey], '') <> 'ApprovalInboxPage'
           OR [Name] <> N'Quyết định chờ duyệt');

    -- 2. Việc cần làm nhân sự
    UPDATE [dbo].[System_Features]
    SET [Name]         = N'Việc cần làm nhân sự',
        [UpdatedAtUtc] = SYSUTCDATETIME()
    WHERE [Code] = 'hrm.todo'
      AND [Name] <> N'Việc cần làm nhân sự';
END;
GO

PRINT '--- Migration 20261130_0082 completed ---';
GO
