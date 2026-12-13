-- =========================================================================
-- Migration: 20261213_0209_EOfficeStationeryIssueReport
-- Mục đích: Báo cáo cấp phát văn phòng phẩm (HC-V06, SPEC – Hành chính §3): số lượng thực cấp theo tháng × phòng ban × mặt hàng
--   trong kho của MỘT pháp nhân.
--   - Nguồn: phiếu kho loại Issue (số lượng âm = đã cấp), ngày phiếu = ngày cấp.
--   - Phòng ban: đơn vị chính của người lập đề nghị TẠI NGÀY CẤP (fn_Task_UserProfile); không có hồ sơ nhân sự → NULL ("Chưa xác định").
--   - Giá trị = số lượng × đơn giá HIỆN TẠI của mặt hàng (phiếu cấp không lưu giá) — giao diện ghi rõ "theo đơn giá hiện tại".
--   - Quyền: eoffice.stationery.manage, eoffice.stationery_request.approve hoặc eoffice.stationery.export tại pháp nhân đó;
--     không có quyền → tập rỗng. Khoảng tối đa 12 tháng.
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261213_0209: EOffice stationery issue report ---';
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Stationery_IssueReport_Get]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @FromMonth DATE = NULL,
    @ToMonth DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL OR @LegalEntityId IS NULL OR @FromMonth IS NULL OR @ToMonth IS NULL RETURN;
    SET @FromMonth = DATEFROMPARTS(YEAR(@FromMonth), MONTH(@FromMonth), 1);
    SET @ToMonth = DATEFROMPARTS(YEAR(@ToMonth), MONTH(@ToMonth), 1);
    IF @ToMonth < @FromMonth OR DATEDIFF(MONTH, @FromMonth, @ToMonth) > 11 RETURN;

    IF NOT EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery.manage') a WHERE a.[LegalEntityId] = @LegalEntityId)
       AND NOT EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery_request.approve') a WHERE a.[LegalEntityId] = @LegalEntityId)
       AND NOT EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery.export') a WHERE a.[LegalEntityId] = @LegalEntityId)
        RETURN;

    DECLARE @ToExclusive DATE = DATEADD(MONTH, 1, @ToMonth);

    SELECT CONVERT(CHAR(7), DATEFROMPARTS(YEAR(m.[OccurredOn]), MONTH(m.[OccurredOn]), 1), 126) AS [Month],
           up.[OrgUnitName],
           i.[Id] AS [ItemId], i.[Code] AS [ItemCode], i.[Name] AS [ItemName], i.[Unit], i.[GroupName],
           SUM(-m.[Quantity]) AS [Quantity],
           CAST(SUM(-m.[Quantity]) * i.[UnitPrice] AS DECIMAL(18, 2)) AS [Amount],
           COUNT(DISTINCT m.[RequestId]) AS [RequestCount]
    FROM [dbo].[EOffice_StationeryMovements] m
    JOIN [dbo].[EOffice_StationeryItems] i ON i.[Id] = m.[ItemId]
    JOIN [dbo].[EOffice_StationeryRequests] r ON r.[Id] = m.[RequestId]
    OUTER APPLY (SELECT TOP 1 p.[OrgUnitName] FROM [dbo].[fn_Task_UserProfile](m.[OccurredOn]) p WHERE p.[UserId] = r.[RequesterUserId]) up
    WHERE m.[LegalEntityId] = @LegalEntityId
      AND m.[Kind] = N'Issue'
      AND m.[OccurredOn] >= @FromMonth AND m.[OccurredOn] < @ToExclusive
    GROUP BY DATEFROMPARTS(YEAR(m.[OccurredOn]), MONTH(m.[OccurredOn]), 1), up.[OrgUnitName], i.[Id], i.[Code], i.[Name], i.[Unit], i.[GroupName], i.[UnitPrice]
    HAVING SUM(-m.[Quantity]) <> 0
    ORDER BY [Month], CASE WHEN up.[OrgUnitName] IS NULL THEN 1 ELSE 0 END, up.[OrgUnitName], i.[Code];
END;
GO

PRINT '--- Migration 20261213_0209 xong ---';
GO
