-- =========================================================================
-- MIGRATION: 20261213_0204_EOfficeCalendarReminderAttendance.sql
-- Module: EOFFICE — Lịch công tác: nhắc lịch và điểm danh (ticket EO-11d)
-- Thiết kế: docs/business/06.E_OFFICE/SPEC – Lịch công tác.md (LCT-02, LCT-16, LCT-17)
-- Mô tả:
--   1. Thiết lập theo pháp nhân (LCT-02): nhắc trước giờ (mặc định 15 phút, 0 = tắt), mở điểm danh trước giờ (mặc định 30 phút).
--   2. EOffice_CalendarReminders ghi (sự kiện, giờ bắt đầu) đã nhắc: đổi giờ thì giờ mới chưa nhắc, job nhắc lại.
--   3. Điểm danh (LCT-17): EOffice_CalendarAttendances — một dòng = một người có mặt; chủ trì điểm danh hộ ghi MarkedByUserId.
--   4. SP: cài đặt chung trả thêm hai cột; chi tiết sự kiện trả thêm số phút mở điểm danh và danh sách có mặt.
--   5. Sự kiện thông báo NTF-EO-CAL-06 (nhắc lịch), chỉ trong ứng dụng.
-- Safety: Idempotent (IF OBJECT_ID / COL_LENGTH / CREATE OR ALTER / MERGE), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261213_0204: EOffice calendar reminder + attendance ---';
GO

-- =========================================================================
-- PHẦN 1: THIẾT LẬP THEO PHÁP NHÂN (LCT-02)
-- =========================================================================
IF COL_LENGTH('dbo.EOffice_LegalEntitySettings', 'CalendarReminderMinutes') IS NULL
    ALTER TABLE [dbo].[EOffice_LegalEntitySettings]
        ADD [CalendarReminderMinutes] INT NOT NULL CONSTRAINT [DF_EOffice_LegalEntitySettings_CalReminder] DEFAULT (15),
            CONSTRAINT [CK_EOffice_LegalEntitySettings_CalReminder] CHECK ([CalendarReminderMinutes] BETWEEN 0 AND 1440);
GO
IF COL_LENGTH('dbo.EOffice_LegalEntitySettings', 'CalendarAttendanceOpenMinutes') IS NULL
    ALTER TABLE [dbo].[EOffice_LegalEntitySettings]
        ADD [CalendarAttendanceOpenMinutes] INT NOT NULL CONSTRAINT [DF_EOffice_LegalEntitySettings_CalAttendance] DEFAULT (30),
            CONSTRAINT [CK_EOffice_LegalEntitySettings_CalAttendance] CHECK ([CalendarAttendanceOpenMinutes] BETWEEN 0 AND 240);
GO

-- =========================================================================
-- PHẦN 2: NHẮC LỊCH (LCT-16)
-- =========================================================================
-- Một dòng = đã nhắc sự kiện cho giờ bắt đầu này. Đổi giờ thì giờ mới chưa có dòng nên được nhắc lại.
-- Bảng riêng (không ghi vào EOffice_CalendarEvents) để job không đổi rowversion của sự kiện người dùng đang sửa.
-- Unique (EventId, StartUtc) giữ cho nhiều instance chạy song song không nhắc trùng.
IF OBJECT_ID('dbo.EOffice_CalendarReminders', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_CalendarReminders] (
        [Id]           UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_CalendarReminders_Id] DEFAULT NEWSEQUENTIALID() CONSTRAINT [PK_EOffice_CalendarReminders] PRIMARY KEY,
        [EventId]      UNIQUEIDENTIFIER NOT NULL,
        [StartUtc]     DATETIME2        NOT NULL,
        [CreatedAtUtc] DATETIME2        NOT NULL CONSTRAINT [DF_EOffice_CalendarReminders_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2        NULL,
        [RowVersion]   ROWVERSION       NOT NULL,
        CONSTRAINT [FK_EOffice_CalendarReminders_Event] FOREIGN KEY ([EventId]) REFERENCES [dbo].[EOffice_CalendarEvents] ([Id]) ON DELETE CASCADE
    );
    CREATE UNIQUE INDEX [UX_EOffice_CalendarReminders_EventStart] ON [dbo].[EOffice_CalendarReminders] ([EventId], [StartUtc]);
END;
GO
-- Job tìm sự kiện sắp bắt đầu theo (Status, StartUtc).
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_EOffice_CalendarEvents_Reminder' AND object_id = OBJECT_ID('dbo.EOffice_CalendarEvents'))
    CREATE INDEX [IX_EOffice_CalendarEvents_Reminder] ON [dbo].[EOffice_CalendarEvents] ([Status], [StartUtc])
        INCLUDE ([LegalEntityId], [IsAllDay]);
GO

-- =========================================================================
-- PHẦN 3: ĐIỂM DANH (LCT-17)
-- =========================================================================
IF OBJECT_ID('dbo.EOffice_CalendarAttendances', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_CalendarAttendances] (
        [Id]              UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_CalendarAttendances_Id] DEFAULT NEWSEQUENTIALID() CONSTRAINT [PK_EOffice_CalendarAttendances] PRIMARY KEY,
        [EventId]         UNIQUEIDENTIFIER NOT NULL,
        [UserId]          UNIQUEIDENTIFIER NOT NULL,
        [CheckedInAtUtc]  DATETIME2        NOT NULL,
        [MarkedByUserId]  UNIQUEIDENTIFIER NOT NULL,
        [CreatedAtUtc]    DATETIME2        NOT NULL CONSTRAINT [DF_EOffice_CalendarAttendances_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]    DATETIME2        NULL,
        [RowVersion]   ROWVERSION       NOT NULL,
        CONSTRAINT [FK_EOffice_CalendarAttendances_Event] FOREIGN KEY ([EventId]) REFERENCES [dbo].[EOffice_CalendarEvents] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_EOffice_CalendarAttendances_User] FOREIGN KEY ([UserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [FK_EOffice_CalendarAttendances_MarkedBy] FOREIGN KEY ([MarkedByUserId]) REFERENCES [dbo].[Identity_Users] ([Id])
    );
    CREATE UNIQUE INDEX [UX_EOffice_CalendarAttendances_EventUser] ON [dbo].[EOffice_CalendarAttendances] ([EventId], [UserId]);
END;
GO

-- =========================================================================
-- PHẦN 4: SP ĐỌC
-- =========================================================================
-- Cài đặt chung Văn phòng số (thay bản 0198): thêm nhắc lịch và mở điểm danh.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Setting_LegalEntity_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT le.[Id] AS [LegalEntityId], le.[Code] AS [LegalEntityCode], le.[Name] AS [LegalEntityName],
           s.[Id], CAST(CASE WHEN s.[Id] IS NULL THEN 0 ELSE 1 END AS BIT) AS [HasSetting],
           s.[UnitAbbreviation],
           ISNULL(s.[RoomBookingStartMinutes], 420) AS [RoomBookingStartMinutes],
           ISNULL(s.[RoomBookingEndMinutes], 1200) AS [RoomBookingEndMinutes],
           ISNULL(s.[NewsfeedRequireApproval], CAST(1 AS BIT)) AS [NewsfeedRequireApproval],
           ISNULL(s.[NewsfeedAllowComments], CAST(1 AS BIT)) AS [NewsfeedAllowComments],
           ISNULL(s.[NewsfeedApproverSelfPublish], CAST(1 AS BIT)) AS [NewsfeedApproverSelfPublish],
           ISNULL(s.[CalendarReminderMinutes], 15) AS [CalendarReminderMinutes],
           ISNULL(s.[CalendarAttendanceOpenMinutes], 30) AS [CalendarAttendanceOpenMinutes],
           s.[UpdatedAtUtc], s.[RowVersion]
    FROM [dbo].[Org_LegalEntities] le
    LEFT JOIN [dbo].[EOffice_LegalEntitySettings] s ON s.[LegalEntityId] = le.[Id]
    WHERE le.[IsDeleted] = 0
      AND le.[Id] IN (SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.setting.manage') a)
    ORDER BY le.[Name], le.[Id];
END;
GO

-- Chi tiết sự kiện (thay bản 0200): thêm số phút mở điểm danh và danh sách có mặt (result set thứ 5).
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

-- =========================================================================
-- PHẦN 5: THÔNG BÁO NHẮC LỊCH — chỉ trong ứng dụng (rule 50). Không ghi đè nội dung admin đã sửa.
-- =========================================================================
IF OBJECT_ID('dbo.Ntf_EventDefinitions', 'U') IS NOT NULL
BEGIN
    MERGE [dbo].[Ntf_EventDefinitions] AS target
    USING (VALUES
        (N'NTF-EO-CAL-06', N'EOFFICE', N'Lịch công tác: nhắc lịch', N'Info', 0, N'InApp',
            N'Sắp tới: {{eventTitle}}', N'{{eventTypeName}} · {{timeText}} · {{locationText}}', N'/eoffice/calendar?event={{eventId}}')
    ) AS src ([Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate])
    ON target.[Code] = src.[Code]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate],
                [EscalateAfterMinutes], [IsActive], [CreatedAtUtc])
        VALUES (NEWID(), src.[Code], src.[Module], src.[Name], src.[Severity], src.[IsMandatory], src.[DefaultChannels], src.[TitleTemplate],
                src.[BodyTemplate], src.[DeepLinkTemplate], NULL, 1, SYSUTCDATETIME());
END;
GO

PRINT '--- Migration 20261213_0204 completed ---';
