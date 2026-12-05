-- =========================================================================
-- MIGRATION: 20261201_0094_PlatformNotificationDigest.sql
-- Module: Platform (NOTIFICATION) — CRM Phase B, Sprint B3 (FEAT-16 hoàn thiện)
-- Thiết kế: docs/business/02_CRM/CRM_PHASE_B_SPECIFICATION.md (§6.4 bản tin / leo thang, SCR-SYS-NTF)
-- Mô tả:
--   1. Ntf_Runs: nhật ký chạy một lần mỗi ngày — bản tin theo người (DIGEST:{userId}), job quét hằng ngày (JOB:{code}).
--   2. sp_Ntf_Delivery_GetPaged: nhật ký gửi thông báo cho màn quản trị (lọc sự kiện / kênh / trạng thái / ngày / người nhận).
-- Safety: Idempotent (IF NOT EXISTS / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261201_0094: Platform notification digest ---';
GO

IF OBJECT_ID('dbo.Ntf_Runs', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ntf_Runs] (
        [RunKey]        NVARCHAR(100) NOT NULL,
        [RunDate]       DATE          NOT NULL,
        [ExecutedAtUtc] DATETIME2(7)  NOT NULL CONSTRAINT [DF_Ntf_Runs_ExecutedAtUtc] DEFAULT SYSUTCDATETIME(),
        [ItemCount]     INT           NOT NULL CONSTRAINT [DF_Ntf_Runs_ItemCount] DEFAULT 0,
        CONSTRAINT [PK_Ntf_Runs] PRIMARY KEY CLUSTERED ([RunKey], [RunDate])
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'IX_Ntf_Deliveries_Status_Channel' AND [object_id] = OBJECT_ID('dbo.Ntf_Deliveries'))
    CREATE INDEX [IX_Ntf_Deliveries_Status_Channel] ON [dbo].[Ntf_Deliveries] ([Status], [Channel]) INCLUDE ([NotificationId]);
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ntf_Delivery_GetPaged]
    @EventCode NVARCHAR(40) = NULL,
    @Channel NVARCHAR(20) = NULL,
    @Status NVARCHAR(20) = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 50,
    @TotalCount INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 50;
    IF @PageSize > 200 SET @PageSize = 200;
    SET @EventCode = NULLIF(LTRIM(RTRIM(@EventCode)), N'');
    SET @Channel = NULLIF(LTRIM(RTRIM(@Channel)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');

    DECLARE @From DATETIME2(7) = CAST(ISNULL(@FromDate, DATEADD(DAY, -7, CAST(SYSUTCDATETIME() AS DATE))) AS DATETIME2(7));
    DECLARE @To DATETIME2(7) = DATEADD(DAY, 1, CAST(ISNULL(@ToDate, CAST(SYSUTCDATETIME() AS DATE)) AS DATETIME2(7)));
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    SELECT d.[Id]
    INTO #Rows
    FROM [dbo].[Ntf_Deliveries] d
    JOIN [dbo].[Ntf_Notifications] n ON n.[Id] = d.[NotificationId]
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = n.[RecipientUserId]
    WHERE d.[AttemptedAtUtc] >= @From AND d.[AttemptedAtUtc] < @To
      AND (@EventCode IS NULL OR n.[EventCode] = @EventCode)
      AND (@Channel IS NULL OR d.[Channel] = @Channel)
      AND (@Status IS NULL OR d.[Status] = @Status)
      AND (@SearchTerm IS NULL OR n.[Title] LIKE N'%' + @SearchTerm + N'%' OR u.[FullName] LIKE N'%' + @SearchTerm + N'%');

    SELECT @TotalCount = COUNT(1) FROM #Rows;

    SELECT d.[Id], d.[NotificationId], n.[EventCode], e.[Name] AS [EventName], n.[Title], n.[RecipientUserId], u.[FullName] AS [RecipientName],
           d.[Channel], d.[Status], d.[SkipReason], n.[EscalationLevel], n.[IsRead], d.[AttemptedAtUtc]
    FROM #Rows r
    JOIN [dbo].[Ntf_Deliveries] d ON d.[Id] = r.[Id]
    JOIN [dbo].[Ntf_Notifications] n ON n.[Id] = d.[NotificationId]
    LEFT JOIN [dbo].[Ntf_EventDefinitions] e ON e.[Code] = n.[EventCode]
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = n.[RecipientUserId]
    ORDER BY d.[AttemptedAtUtc] DESC, d.[Id]
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;

    DROP TABLE #Rows;
END;
GO

PRINT '--- Migration 20261201_0094 completed ---';
GO
