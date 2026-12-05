-- =========================================================================
-- MIGRATION: 20261205_0161_TaCompOffLedgerSchema.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-4; ticket T26 — sổ nghỉ bù)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §3.4 (Ta_CompOffLedger, D9), §3.1 (CompOffExpiryMonths, TA-DEC-02);
--           wiki ta-business-decisions Q-COMP-1 / A4 (phút nghỉ bù = phút OT × hệ số mức OT).
-- Mô tả:
--   1. Ta_LeaveTypes.DebitsCompOff (bẫy schema S7, Q-COMP-2): loại nghỉ dùng sổ nghỉ bù thay cho quỹ phép. Chỉ loại có lương,
--      không trừ quỹ phép (CK_Ta_LeaveTypes_CompOff). Đơn nghỉ loại này bị chặn khi số dư sổ không đủ (Application).
--   2. Ta_CompOffLedger.UpdatedAtUtc (bẫy schema S6): dòng Ot / LeaveUse là hình chiếu của bảng công — lần tính lại ghi đè số phút
--      TẠI CHỖ (giữ một dòng cho mỗi (loại, nguồn, ngày) theo UX_Ta_CompOffLedger_Source) và xoá dòng khi về 0; cột này ghi lần
--      ghi đè gần nhất. Dòng Adjust của HR vẫn chỉ-thêm.
--   3. sp_Ta_Setup_LeaveType_GetList (0100) phát hành lại: thêm cột DebitsCompOff cho màn thiết lập loại nghỉ.
-- Phụ thuộc: 0098 (Ta_LeaveTypes, Ta_CompOffLedger), 0100 (fn_Ta_CanSee, thân cũ của sp_Ta_Setup_LeaveType_GetList).
-- Safety: Idempotent (COL_LENGTH / OBJECT_ID / CREATE OR ALTER), không sửa migration cũ, không dynamic SQL, không NOLOCK.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0161: TA comp-off ledger schema ---';
GO

-- =========================================================================
-- PHẦN 1: CỜ "TRỪ SỔ NGHỈ BÙ" CỦA LOẠI NGHỈ
-- =========================================================================
IF COL_LENGTH(N'dbo.Ta_LeaveTypes', N'DebitsCompOff') IS NULL
    ALTER TABLE [dbo].[Ta_LeaveTypes] ADD [DebitsCompOff] BIT NOT NULL CONSTRAINT [DF_Ta_LeaveTypes_DebitsCompOff] DEFAULT (0);
GO

IF OBJECT_ID(N'[dbo].[CK_Ta_LeaveTypes_CompOff]', N'C') IS NULL
    ALTER TABLE [dbo].[Ta_LeaveTypes] WITH CHECK ADD CONSTRAINT [CK_Ta_LeaveTypes_CompOff]
        CHECK ([DebitsCompOff] = 0 OR ([PayType] = N'Paid' AND [DeductBalance] = 0));
GO

-- =========================================================================
-- PHẦN 2: SỔ NGHỈ BÙ — LẦN GHI ĐÈ GẦN NHẤT CỦA DÒNG DO TÍNH CÔNG GHI
-- =========================================================================
IF COL_LENGTH(N'dbo.Ta_CompOffLedger', N'UpdatedAtUtc') IS NULL
    ALTER TABLE [dbo].[Ta_CompOffLedger] ADD [UpdatedAtUtc] DATETIME2 NULL;
GO

-- =========================================================================
-- PHẦN 3: DANH SÁCH LOẠI NGHỈ CỦA MÀN THIẾT LẬP (thân 0100 + DebitsCompOff)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Setup_LeaveType_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[Code], t.[Name], t.[IsActive],
           t.[PayType], t.[DeductBalance], t.[DebitsCompOff], t.[AllowDay], t.[AllowHalfDay], t.[AllowHour], t.[RequiresAttachment],
           t.[MaxDaysPerRequest], t.[OrderIndex],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Ta_LeaveTypes] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.setup.view', t.[LegalEntityId]) v
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY t.[OrderIndex], t.[Code];
END;
GO

PRINT '--- Migration 20261205_0161 completed ---';
GO
