-- =========================================================================
-- Migration: 20261215_0219_EOfficeStationeryIssuePrice
-- Mục đích: PO 15/12/2026 — báo cáo cấp phát VPP tính theo ĐƠN GIÁ LÚC CẤP.
--   Từ nay phiếu kho loại Issue ghi đơn giá mặt hàng tại lúc cấp (EOffice_StationeryMovements.UnitPrice, cột đã có từ 0206).
--   sp_EOffice_Stationery_IssueReport_Get: Giá trị = Σ (số lượng × đơn giá trên phiếu); phiếu cấp trước migration này chưa có giá
--   thì lấy đơn giá hiện tại của mặt hàng. Quyền, khoảng tháng, cột trả về giữ nguyên như 0209.
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261215_0219: EOffice stationery issue price ---';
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
           CAST(SUM(-m.[Quantity] * ISNULL(m.[UnitPrice], i.[UnitPrice])) AS DECIMAL(18, 2)) AS [Amount],
           COUNT(DISTINCT m.[RequestId]) AS [RequestCount]
    FROM [dbo].[EOffice_StationeryMovements] m
    JOIN [dbo].[EOffice_StationeryItems] i ON i.[Id] = m.[ItemId]
    JOIN [dbo].[EOffice_StationeryRequests] r ON r.[Id] = m.[RequestId]
    OUTER APPLY (SELECT TOP 1 p.[OrgUnitName] FROM [dbo].[fn_Task_UserProfile](m.[OccurredOn]) p WHERE p.[UserId] = r.[RequesterUserId]) up
    WHERE m.[LegalEntityId] = @LegalEntityId
      AND m.[Kind] = N'Issue'
      AND m.[OccurredOn] >= @FromMonth AND m.[OccurredOn] < @ToExclusive
    GROUP BY DATEFROMPARTS(YEAR(m.[OccurredOn]), MONTH(m.[OccurredOn]), 1), up.[OrgUnitName], i.[Id], i.[Code], i.[Name], i.[Unit], i.[GroupName]
    HAVING SUM(-m.[Quantity]) <> 0
    ORDER BY [Month], CASE WHEN up.[OrgUnitName] IS NULL THEN 1 ELSE 0 END, up.[OrgUnitName], i.[Code];
END;
GO

PRINT '--- Migration 20261215_0219 done ---';
GO
