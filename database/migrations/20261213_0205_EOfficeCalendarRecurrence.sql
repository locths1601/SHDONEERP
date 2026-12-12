-- =========================================================================
-- MIGRATION: 20261213_0205_EOfficeCalendarRecurrence.sql
-- Module: EOFFICE — Lịch công tác: lặp lại (ticket EO-11d, LCT-07)
-- Thiết kế: docs/business/06.E_OFFICE/SPEC – Lịch công tác.md (LCT-07)
-- Mô tả:
--   1. EOffice_CalendarSeries: quy tắc lặp (hằng ngày / hằng tuần theo thứ / hằng tháng; đến ngày hoặc số lần) và mô tả ngắn.
--   2. EOffice_CalendarEvents.SeriesId: mỗi lần lặp là một sự kiện riêng (phòng, người tham gia, trả lời, điểm danh riêng).
--   3. Chi tiết sự kiện (thay bản 0204): thêm chuỗi lặp, mô tả và số lần còn lại sau lần này.
-- Safety: Idempotent (IF OBJECT_ID / COL_LENGTH / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261213_0205: EOffice calendar recurrence ---';
GO

IF OBJECT_ID('dbo.EOffice_CalendarSeries', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_CalendarSeries] (
        [Id]               UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_CalendarSeries_Id] DEFAULT NEWSEQUENTIALID() CONSTRAINT [PK_EOffice_CalendarSeries] PRIMARY KEY,
        [LegalEntityId]    UNIQUEIDENTIFIER NOT NULL,
        [Frequency]        NVARCHAR(20)     NOT NULL,
        [Interval]         INT              NOT NULL CONSTRAINT [DF_EOffice_CalendarSeries_Interval] DEFAULT (1),
        [WeekDays]         NVARCHAR(20)     NULL,
        [UntilDate]        DATE             NULL,
        [OccurrenceCount]  INT              NULL,
        [RuleText]         NVARCHAR(200)    NOT NULL,
        [CreatedByUserId]  UNIQUEIDENTIFIER NOT NULL,
        [CreatedAtUtc]     DATETIME2        NOT NULL CONSTRAINT [DF_EOffice_CalendarSeries_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]     DATETIME2        NULL,
        [RowVersion]       ROWVERSION       NOT NULL,
        CONSTRAINT [FK_EOffice_CalendarSeries_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_EOffice_CalendarSeries_CreatedBy] FOREIGN KEY ([CreatedByUserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [CK_EOffice_CalendarSeries_Frequency] CHECK ([Frequency] IN (N'Daily', N'Weekly', N'Monthly')),
        CONSTRAINT [CK_EOffice_CalendarSeries_Interval] CHECK ([Interval] BETWEEN 1 AND 12),
        CONSTRAINT [CK_EOffice_CalendarSeries_End] CHECK ([UntilDate] IS NOT NULL OR [OccurrenceCount] IS NOT NULL)
    );
END;
GO

IF COL_LENGTH('dbo.EOffice_CalendarEvents', 'SeriesId') IS NULL
    ALTER TABLE [dbo].[EOffice_CalendarEvents] ADD [SeriesId] UNIQUEIDENTIFIER NULL
        CONSTRAINT [FK_EOffice_CalendarEvents_Series] REFERENCES [dbo].[EOffice_CalendarSeries] ([Id]);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_EOffice_CalendarEvents_Series' AND object_id = OBJECT_ID('dbo.EOffice_CalendarEvents'))
    CREATE INDEX [IX_EOffice_CalendarEvents_Series] ON [dbo].[EOffice_CalendarEvents] ([SeriesId], [StartUtc]) WHERE [SeriesId] IS NOT NULL;
GO

-- Chi tiết sự kiện (thay bản 0204): thêm chuỗi lặp lại.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Calendar_Event_GetById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Level NVARCHAR(10), @IsHost BIT, @IsCreator BIT, @IsParticipant BIT, @CanManage BIT, @DelegatorUserId UNIQUEIDENTIFIER;
    SELECT @Level = a.[AccessLevel], @IsHost = a.[IsHost], @IsCreator = a.[IsCreator], @IsParticipant = a.[IsParticipant], @CanManage = a.[CanManage],
           @DelegatorUserId = a.[DelegatorUserId]
    FROM [dbo].[fn_EOffice_Calendar_Access](@Id, @CurrentUserId) a;

    SELECT e.[Id], e.[LegalEntityId], le.[Name] AS [LegalEntityName], @Level AS [AccessLevel],
           @IsHost AS [IsHost], @IsCreator AS [IsCreator], @IsParticipant AS [IsParticipant], @CanManage AS [CanManage],
           @DelegatorUserId AS [DelegatorUserId],
           e.[StartUtc], e.[EndUtc], e.[IsAllDay], e.[Status], e.[ShowAs], e.[IsPrivate],
           CASE WHEN @Level = N'Busy' THEN CASE e.[ShowAs] WHEN N'Away' THEN N'Vắng mặt' ELSE N'Bận' END ELSE e.[Title] END AS [Title],
           CASE WHEN @Level = N'Busy' THEN NULL ELSE e.[EventTypeId] END AS [EventTypeId],
           CASE WHEN @Level = N'Busy' THEN NULL ELSE t.[Name] END AS [EventTypeName],
           CASE WHEN @Level = N'Busy' THEN N'neutral' ELSE t.[Color] END AS [EventTypeColor],
           CASE WHEN @Level = N'Busy' THEN NULL ELSE e.[LocationKind] END AS [LocationKind],
           CASE WHEN @Level = N'Busy' THEN NULL ELSE e.[RoomId] END AS [RoomId],
           CASE WHEN @Level = N'Busy' THEN NULL ELSE r.[Name] END AS [RoomName],
           CASE WHEN @Level = N'Full' THEN e.[OnlineUrl] END AS [OnlineUrl],
           CASE WHEN @Level = N'Full' THEN e.[Address] END AS [Address],
           CASE WHEN @Level = N'Busy' THEN NULL ELSE e.[HostUserId] END AS [HostUserId],
           CASE WHEN @Level = N'Busy' THEN NULL ELSE hu.[FullName] END AS [HostName],
           CASE WHEN @Level = N'Full' THEN e.[CreatedByUserId] END AS [CreatedByUserId],
           CASE WHEN @Level = N'Full' THEN cu.[FullName] END AS [CreatedByName],
           CASE WHEN @Level = N'Full' THEN e.[OnBehalfOfUserId] END AS [OnBehalfOfUserId],
           CASE WHEN @Level = N'Full' THEN bu.[FullName] END AS [OnBehalfOfName],
           CASE WHEN @Level = N'Full' THEN e.[Agenda] END AS [Agenda],
           CASE WHEN @Level = N'Full' THEN e.[PreparationItems] END AS [PreparationItems],
           CASE WHEN @Level = N'Full' THEN e.[PreparationNote] END AS [PreparationNote],
           e.[AttendanceEnabled],
           ISNULL(st.[CalendarAttendanceOpenMinutes], 30) AS [AttendanceOpenMinutes],
           e.[SeriesId], sr.[RuleText] AS [SeriesRuleText],
           (SELECT COUNT(*) FROM [dbo].[EOffice_CalendarEvents] f
             WHERE f.[SeriesId] = e.[SeriesId] AND f.[StartUtc] > e.[StartUtc] AND f.[Status] = N'Scheduled') AS [SeriesFollowingCount],
           CASE WHEN @Level = N'Full' THEN e.[CancelReason] END AS [CancelReason],
           e.[CancelledAtUtc],
           CASE WHEN @Level = N'Full' THEN xu.[FullName] END AS [CancelledByName],
           e.[CreatedAtUtc], e.[UpdatedAtUtc], e.[RowVersion]
    FROM [dbo].[EOffice_CalendarEvents] e
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = e.[LegalEntityId]
    JOIN [dbo].[EOffice_CalendarEventTypes] t ON t.[Id] = e.[EventTypeId]
    LEFT JOIN [dbo].[EOffice_MeetingRooms] r ON r.[Id] = e.[RoomId]
    LEFT JOIN [dbo].[Identity_Users] hu ON hu.[Id] = e.[HostUserId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = e.[CreatedByUserId]
    LEFT JOIN [dbo].[Identity_Users] bu ON bu.[Id] = e.[OnBehalfOfUserId]
    LEFT JOIN [dbo].[Identity_Users] xu ON xu.[Id] = e.[CancelledByUserId]
    LEFT JOIN [dbo].[EOffice_LegalEntitySettings] st ON st.[LegalEntityId] = e.[LegalEntityId]
    LEFT JOIN [dbo].[EOffice_CalendarSeries] sr ON sr.[Id] = e.[SeriesId]
    WHERE e.[Id] = @Id AND @Level IS NOT NULL;

    SELECT p.[UserId], u.[FullName], up.[EmployeeCode], up.[OrgUnitName], up.[JobTitle], p.[Response], p.[RespondedAtUtc]
    FROM [dbo].[EOffice_CalendarParticipants] p
    JOIN [dbo].[Identity_Users] u ON u.[Id] = p.[UserId]
    LEFT JOIN [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up ON up.[UserId] = p.[UserId]
    WHERE p.[EventId] = @Id AND @Level = N'Full'
    ORDER BY u.[FullName], p.[UserId];

    SELECT g.[Id], g.[FullName], g.[Organization], g.[JobTitle], g.[Companions], g.[SortOrder]
    FROM [dbo].[EOffice_CalendarGuests] g
    WHERE g.[EventId] = @Id AND @Level = N'Full'
    ORDER BY g.[SortOrder], g.[Id];

    SELECT l.[Action], l.[ActorUserId], au.[FullName] AS [ActorName], l.[OnBehalfOfUserId], ou.[FullName] AS [OnBehalfOfName], l.[CreatedAtUtc]
    FROM [dbo].[EOffice_CalendarEventLogs] l
    JOIN [dbo].[Identity_Users] au ON au.[Id] = l.[ActorUserId]
    LEFT JOIN [dbo].[Identity_Users] ou ON ou.[Id] = l.[OnBehalfOfUserId]
    WHERE l.[EventId] = @Id AND @Level = N'Full'
    ORDER BY l.[CreatedAtUtc], l.[Id];

    -- Điểm danh (LCT-17): ai đã có mặt, lúc nào, ai điểm danh hộ. Chỉ người xem đầy đủ.
    SELECT a.[UserId], a.[CheckedInAtUtc], a.[MarkedByUserId], mu.[FullName] AS [MarkedByName]
    FROM [dbo].[EOffice_CalendarAttendances] a
    LEFT JOIN [dbo].[Identity_Users] mu ON mu.[Id] = a.[MarkedByUserId]
    WHERE a.[EventId] = @Id AND @Level = N'Full'
    ORDER BY a.[CheckedInAtUtc], a.[UserId];
END;
GO

PRINT '--- Migration 20261213_0205 completed ---';
