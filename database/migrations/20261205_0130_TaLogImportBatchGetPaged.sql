-- =========================================================================
-- MIGRATION: 20261205_0130_TaLogImportBatchGetPaged.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-2, ticket T06 — màn "Log chấm công", tab "Lịch sử nhập")
-- Mô tả: sp_Ta_Log_ImportBatch_GetPaged — lịch sử nhập log chấm công từ tệp (Ta_LogImportBatches), mỗi dòng một đợt nhập:
--        tệp, pháp nhân, số dòng của tệp / đã thành log / bị bỏ qua, người nhập, thời điểm, và các dòng bị bỏ qua
--        ([ErrorsJson] — ứng dụng chỉ lưu tối đa 100 dòng mỗi đợt nên cột này nhỏ).
-- Phạm vi: FAIL-CLOSED — chỉ đợt nhập có [LegalEntityId] thuộc pháp nhân mà user có quyền ta.log.import (fn_Ta_CanSee);
--        không có user, user bị khóa hoặc không được cấp quyền => không dòng nào, @TotalCount = 0.
--        Dùng quyền NHẬP (không phải ta.log.view): rule 40 — tài khoản chỉ có quyền nhập vẫn phải xem được việc mình nhập,
--        và quyền xem log không mở được lịch sử nhập.
-- Sắp xếp: whitelist bằng CASE (CreatedAtUtc, FileName, LegalEntityName, TotalRows, AcceptedRows, RejectedRows);
--        cột lạ / bỏ trống => mới nhất trước. Luôn có [CreatedAtUtc] DESC, [Id] làm khóa phụ để các trang không xáo trộn.
-- Index: IX_Ta_LogImportBatches_LegalEntityCreated ([LegalEntityId], [CreatedAtUtc] DESC) phục vụ đúng bộ lọc + thứ tự mặc định.
-- Phụ thuộc: 20261204_0098 (Ta_LogImportBatches), 20261204_0100 (fn_Ta_CanSee).
-- Safety: Idempotent (CREATE OR ALTER, index chỉ tạo khi chưa có), không NOLOCK, không dynamic SQL, không đổi cột, không seed.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF OBJECT_ID(N'[dbo].[Ta_LogImportBatches]', N'U') IS NOT NULL
   AND NOT EXISTS (
       SELECT 1 FROM sys.indexes i
       WHERE i.[object_id] = OBJECT_ID(N'[dbo].[Ta_LogImportBatches]') AND i.[name] = N'IX_Ta_LogImportBatches_LegalEntityCreated')
    CREATE NONCLUSTERED INDEX [IX_Ta_LogImportBatches_LegalEntityCreated]
        ON [dbo].[Ta_LogImportBatches] ([LegalEntityId], [CreatedAtUtc] DESC);
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Log_ImportBatch_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @SortBy NVARCHAR(50) = NULL,
    @SortOrder NVARCHAR(10) = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 25,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @TotalCount = 0;
    IF @PageNumber IS NULL OR @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize IS NULL OR @PageSize < 1 SET @PageSize = 25;
    IF @PageSize > 100 SET @PageSize = 100;
    -- Sắp xếp theo whitelist (không ghép chuỗi SQL); cột lạ / bỏ trống → thứ tự mặc định.
    DECLARE @Dir NVARCHAR(4) = CASE WHEN UPPER(ISNULL(@SortOrder, N'')) = N'DESC' THEN N'DESC' ELSE N'ASC' END;

    -- Pháp nhân user được nhập log (đã gồm bộ lọc pháp nhân nếu có) — rỗng thì không có dòng nào.
    DECLARE @Allowed TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    INSERT @Allowed ([LegalEntityId])
    SELECT le.[Id]
    FROM [dbo].[Org_LegalEntities] le
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.log.import', le.[Id]) v
    WHERE @LegalEntityId IS NULL OR le.[Id] = @LegalEntityId;

    SELECT @TotalCount = COUNT(1)
    FROM [dbo].[Ta_LogImportBatches] b
    WHERE b.[LegalEntityId] IN (SELECT a.[LegalEntityId] FROM @Allowed a);

    SELECT b.[Id], b.[LegalEntityId], le.[Name] AS [LegalEntityName], b.[FileName],
           b.[TotalRows], b.[AcceptedRows], b.[RejectedRows], b.[Status], b.[ErrorsJson],
           b.[CreatedByUserId], cu.[FullName] AS [CreatedByName], b.[CreatedAtUtc]
    FROM [dbo].[Ta_LogImportBatches] b
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = b.[LegalEntityId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = b.[CreatedByUserId]
    WHERE b.[LegalEntityId] IN (SELECT a.[LegalEntityId] FROM @Allowed a)
    ORDER BY
        CASE WHEN @SortBy = N'CreatedAtUtc' AND @Dir = N'ASC' THEN b.[CreatedAtUtc] END ASC,
        CASE WHEN @SortBy = N'CreatedAtUtc' AND @Dir = N'DESC' THEN b.[CreatedAtUtc] END DESC,
        CASE WHEN @SortBy = N'FileName' AND @Dir = N'ASC' THEN b.[FileName] END ASC,
        CASE WHEN @SortBy = N'FileName' AND @Dir = N'DESC' THEN b.[FileName] END DESC,
        CASE WHEN @SortBy = N'LegalEntityName' AND @Dir = N'ASC' THEN le.[Name] END ASC,
        CASE WHEN @SortBy = N'LegalEntityName' AND @Dir = N'DESC' THEN le.[Name] END DESC,
        CASE WHEN @SortBy = N'TotalRows' AND @Dir = N'ASC' THEN b.[TotalRows] END ASC,
        CASE WHEN @SortBy = N'TotalRows' AND @Dir = N'DESC' THEN b.[TotalRows] END DESC,
        CASE WHEN @SortBy = N'AcceptedRows' AND @Dir = N'ASC' THEN b.[AcceptedRows] END ASC,
        CASE WHEN @SortBy = N'AcceptedRows' AND @Dir = N'DESC' THEN b.[AcceptedRows] END DESC,
        CASE WHEN @SortBy = N'RejectedRows' AND @Dir = N'ASC' THEN b.[RejectedRows] END ASC,
        CASE WHEN @SortBy = N'RejectedRows' AND @Dir = N'DESC' THEN b.[RejectedRows] END DESC,
        b.[CreatedAtUtc] DESC, b.[Id] DESC
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

PRINT '--- Migration 20261205_0130 completed ---';
GO
