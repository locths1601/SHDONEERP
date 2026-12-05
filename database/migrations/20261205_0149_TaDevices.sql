-- =========================================================================
-- MIGRATION: 20261205_0149_TaDevices.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-2, ticket T08 — thiết bị chấm công và máy đẩy log)
-- Mô tả:
--   1. UX_Ta_Devices_ApiKeyHash — index duy nhất có lọc trên [ApiKeyHash] (chỉ dòng đã có khóa): endpoint máy đẩy log tra
--      thiết bị theo hash của khóa API do máy gửi; hai thiết bị không thể có cùng khóa. Cột chỉ chứa hash (TA-DEC-05),
--      không bao giờ chứa khóa gốc.
--   2. sp_Ta_Device_GetPaged — danh sách thiết bị: pháp nhân, chi nhánh, số sê-ri, tên, đã có khóa hay chưa ([HasApiKey]),
--      lần cuối thiết bị đẩy log, trạng thái. KHÔNG trả [ApiKeyHash].
-- Phạm vi: FAIL-CLOSED — chỉ thiết bị có [LegalEntityId] thuộc pháp nhân mà user có quyền ta.log.view (fn_Ta_CanSee);
--   không có user, user bị khóa hoặc không được cấp quyền => không dòng nào, @TotalCount = 0.
-- Sắp xếp: whitelist bằng CASE (Name, Serial, LegalEntityName, BranchName, LastSeenAtUtc, IsActive, CreatedAtUtc);
--   cột lạ / bỏ trống => theo tên. Luôn có [Name], [Id] làm khóa phụ để các trang không xáo trộn.
-- Phụ thuộc: 20261204_0098 (Ta_Devices), 20261204_0100 (fn_Ta_CanSee).
-- Safety: Idempotent (index chỉ tạo khi chưa có, CREATE OR ALTER), không NOLOCK, không dynamic SQL, không đổi cột, không seed.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF OBJECT_ID(N'[dbo].[Ta_Devices]', N'U') IS NOT NULL
   AND NOT EXISTS (
       SELECT 1 FROM sys.indexes i
       WHERE i.[object_id] = OBJECT_ID(N'[dbo].[Ta_Devices]') AND i.[name] = N'UX_Ta_Devices_ApiKeyHash')
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Ta_Devices_ApiKeyHash]
        ON [dbo].[Ta_Devices] ([ApiKeyHash])
        WHERE [ApiKeyHash] IS NOT NULL;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Device_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @SearchTerm NVARCHAR(100) = NULL,
    @IsActive BIT = NULL,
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
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    -- Sắp xếp theo whitelist (không ghép chuỗi SQL); cột lạ / bỏ trống → theo tên.
    DECLARE @Dir NVARCHAR(4) = CASE WHEN UPPER(ISNULL(@SortOrder, N'')) = N'DESC' THEN N'DESC' ELSE N'ASC' END;

    -- Pháp nhân user được xem log (đã gồm bộ lọc pháp nhân nếu có) — rỗng thì không có dòng nào.
    DECLARE @Allowed TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    INSERT @Allowed ([LegalEntityId])
    SELECT le.[Id]
    FROM [dbo].[Org_LegalEntities] le
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.log.view', le.[Id]) v
    WHERE @LegalEntityId IS NULL OR le.[Id] = @LegalEntityId;

    SELECT @TotalCount = COUNT(1)
    FROM [dbo].[Ta_Devices] d
    WHERE d.[LegalEntityId] IN (SELECT a.[LegalEntityId] FROM @Allowed a)
      AND (@IsActive IS NULL OR d.[IsActive] = @IsActive)
      AND (@SearchTerm IS NULL OR d.[Name] LIKE N'%' + @SearchTerm + N'%' OR d.[Serial] LIKE N'%' + @SearchTerm + N'%');

    SELECT d.[Id], d.[LegalEntityId], le.[Name] AS [LegalEntityName], d.[BranchId], b.[Name] AS [BranchName],
           d.[Serial], d.[Name],
           CAST(CASE WHEN d.[ApiKeyHash] IS NULL THEN 0 ELSE 1 END AS BIT) AS [HasApiKey],
           d.[LastSeenAtUtc], d.[IsActive], d.[CreatedAtUtc], d.[UpdatedAtUtc], d.[RowVersion]
    FROM [dbo].[Ta_Devices] d
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = d.[LegalEntityId]
    LEFT JOIN [dbo].[Org_Branches] b ON b.[Id] = d.[BranchId]
    WHERE d.[LegalEntityId] IN (SELECT a.[LegalEntityId] FROM @Allowed a)
      AND (@IsActive IS NULL OR d.[IsActive] = @IsActive)
      AND (@SearchTerm IS NULL OR d.[Name] LIKE N'%' + @SearchTerm + N'%' OR d.[Serial] LIKE N'%' + @SearchTerm + N'%')
    ORDER BY
        CASE WHEN @SortBy = N'Serial' AND @Dir = N'ASC' THEN d.[Serial] END ASC,
        CASE WHEN @SortBy = N'Serial' AND @Dir = N'DESC' THEN d.[Serial] END DESC,
        CASE WHEN @SortBy = N'LegalEntityName' AND @Dir = N'ASC' THEN le.[Name] END ASC,
        CASE WHEN @SortBy = N'LegalEntityName' AND @Dir = N'DESC' THEN le.[Name] END DESC,
        CASE WHEN @SortBy = N'BranchName' AND @Dir = N'ASC' THEN b.[Name] END ASC,
        CASE WHEN @SortBy = N'BranchName' AND @Dir = N'DESC' THEN b.[Name] END DESC,
        CASE WHEN @SortBy = N'LastSeenAtUtc' AND @Dir = N'ASC' THEN d.[LastSeenAtUtc] END ASC,
        CASE WHEN @SortBy = N'LastSeenAtUtc' AND @Dir = N'DESC' THEN d.[LastSeenAtUtc] END DESC,
        CASE WHEN @SortBy = N'IsActive' AND @Dir = N'ASC' THEN d.[IsActive] END ASC,
        CASE WHEN @SortBy = N'IsActive' AND @Dir = N'DESC' THEN d.[IsActive] END DESC,
        CASE WHEN @SortBy = N'CreatedAtUtc' AND @Dir = N'ASC' THEN d.[CreatedAtUtc] END ASC,
        CASE WHEN @SortBy = N'CreatedAtUtc' AND @Dir = N'DESC' THEN d.[CreatedAtUtc] END DESC,
        CASE WHEN @SortBy = N'Name' AND @Dir = N'DESC' THEN d.[Name] END DESC,
        d.[Name] ASC, d.[Id] ASC
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

PRINT '--- Migration 20261205_0149 completed ---';
GO
