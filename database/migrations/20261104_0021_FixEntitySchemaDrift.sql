-- =============================================================================
-- Migration: 20261104_0021_FixEntitySchemaDrift.sql
-- Purpose : Bổ sung các cột còn thiếu trong DB so với entity EF Core.
--            Đồng thời KHẮC PHỤC lỗi runtime khiến toàn bộ luồng ghi vào bảng
--            Party_Parties / Adm_ApplicationDocumentLinks / Wf_Definitions thất bại
--            với lỗi "Invalid column name ...".
-- Context : Drift phát hiện bằng cách đối chiếu model EF Core với sys.columns
--            trên ShdOneErpDb (2026-11-04). Lỗi này là TỒN TẠI từ trước, KHÔNG do
--            module Student Directory (STUDENT-DIR-01) gây ra: endpoint tạo Party
--            của Party360 cũng đang trả 500 với cùng lỗi.
-- Safety  : Idempotent (IF NOT EXISTS / IF COL_LENGTH IS NULL) - chạy lại an toàn.
-- Note    : Migration đã apply là bất biến; thay đổi schema phải tạo file MỚI.
-- =============================================================================

PRINT '--- Migration 20261104_0021: Fix entity/schema drift ---';
GO

-- -----------------------------------------------------------------------------
-- 1) Party_Parties.DeletedAtUtc
--    Entity Party.SoftDelete() gán DeletedAtUtc nhưng cột này chưa tồn tại.
-- -----------------------------------------------------------------------------
IF COL_LENGTH('dbo.Party_Parties', 'DeletedAtUtc') IS NULL
BEGIN
    PRINT '  + ADD Party_Parties.DeletedAtUtc';
    ALTER TABLE [dbo].[Party_Parties] ADD [DeletedAtUtc] DATETIME2(7) NULL;
END
ELSE
    PRINT '  = Party_Parties.DeletedAtUtc đã tồn tại - bỏ qua';
GO

-- -----------------------------------------------------------------------------
-- 2) Adm_ApplicationDocumentLinks.CreatedAtUtc / UpdatedAtUtc
--    BaseEntity định nghĩa 2 cột này cho mọi entity kế thừa.
-- -----------------------------------------------------------------------------
IF COL_LENGTH('dbo.Adm_ApplicationDocumentLinks', 'CreatedAtUtc') IS NULL
BEGIN
    PRINT '  + ADD Adm_ApplicationDocumentLinks.CreatedAtUtc';
    ALTER TABLE [dbo].[Adm_ApplicationDocumentLinks] ADD [CreatedAtUtc] DATETIME2(7) NOT NULL
        CONSTRAINT [DF_Adm_ApplicationDocumentLinks_CreatedAtUtc] DEFAULT (SYSUTCDATETIME());
END
ELSE
    PRINT '  = Adm_ApplicationDocumentLinks.CreatedAtUtc đã tồn tại - bỏ qua';
GO

IF COL_LENGTH('dbo.Adm_ApplicationDocumentLinks', 'UpdatedAtUtc') IS NULL
BEGIN
    PRINT '  + ADD Adm_ApplicationDocumentLinks.UpdatedAtUtc';
    ALTER TABLE [dbo].[Adm_ApplicationDocumentLinks] ADD [UpdatedAtUtc] DATETIME2(7) NULL;
END
ELSE
    PRINT '  = Adm_ApplicationDocumentLinks.UpdatedAtUtc đã tồn tại - bỏ qua';
GO

-- -----------------------------------------------------------------------------
-- 3) Wf_Definitions.RowVersion / UpdatedAtUtc
--    Entity WorkflowDefinition kế thừa BaseEntity (RowVersion là concurrency token).
-- -----------------------------------------------------------------------------
IF COL_LENGTH('dbo.Wf_Definitions', 'RowVersion') IS NULL
BEGIN
    PRINT '  + ADD Wf_Definitions.RowVersion';
    ALTER TABLE [dbo].[Wf_Definitions] ADD [RowVersion] ROWVERSION NOT NULL;
END
ELSE
    PRINT '  = Wf_Definitions.RowVersion đã tồn tại - bỏ qua';
GO

IF COL_LENGTH('dbo.Wf_Definitions', 'UpdatedAtUtc') IS NULL
BEGIN
    PRINT '  + ADD Wf_Definitions.UpdatedAtUtc';
    ALTER TABLE [dbo].[Wf_Definitions] ADD [UpdatedAtUtc] DATETIME2(7) NULL;
END
ELSE
    PRINT '  = Wf_Definitions.UpdatedAtUtc đã tồn tại - bỏ qua';
GO

PRINT '--- Migration 20261104_0021 hoàn tất ---';
GO
