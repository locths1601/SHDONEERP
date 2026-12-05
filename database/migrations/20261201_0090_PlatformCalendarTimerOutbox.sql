-- =========================================================================
-- MIGRATION: 20261201_0090_PlatformCalendarTimerOutbox.sql
-- Module: Platform (SYSTEM) — CRM Phase B, Sprint B0 (DEC-15)
-- Thiết kế: docs/business/02_CRM/CRM_PHASE_B_SPECIFICATION.md (§5.1, §6.1, §6.2, §10 CR-SYS-02/03/04)
-- Mô tả:
--   1. CR-SYS-02: System_OutboxConsumerLog — mỗi (message, consumer) xử lý đúng một lần, bền vững qua khởi động lại.
--   2. FND-CAL: Sys_BusinessCalendars / Hours / Holidays / Assignments (gán lịch cho pháp nhân / khối / chi nhánh,
--      thay cho cột trên Org_* — CR-ORG-01). Seed VN_DEFAULT (08:00–18:00 T2–T7, mặc định) + KR_SEOUL; ngày nghỉ VN 2027.
--   3. FND-TMR: Sys_Timers (hẹn giờ bền vững).
--   4. Quyền system.calendar.manage + feature registry; SP đọc lịch.
-- Safety: Idempotent (IF NOT EXISTS / MERGE / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261201_0090: Platform calendar, timer, outbox consumer log ---';
GO

-- 1. CR-SYS-02
IF OBJECT_ID('dbo.System_OutboxConsumerLog', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[System_OutboxConsumerLog] (
        [MessageId]      UNIQUEIDENTIFIER NOT NULL,
        [ConsumerName]   NVARCHAR(200)    NOT NULL,
        [ProcessedAtUtc] DATETIME2(7)     NOT NULL CONSTRAINT [DF_System_OutboxConsumerLog_ProcessedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_System_OutboxConsumerLog] PRIMARY KEY CLUSTERED ([MessageId], [ConsumerName]),
        CONSTRAINT [FK_System_OutboxConsumerLog_Message] FOREIGN KEY ([MessageId]) REFERENCES [dbo].[System_OutboxMessages] ([Id])
    );
END;
GO

-- 2. FND-CAL
IF OBJECT_ID('dbo.Sys_BusinessCalendars', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Sys_BusinessCalendars] (
        [Id]              UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Sys_BusinessCalendars_Id] DEFAULT NEWSEQUENTIALID(),
        [Code]            NVARCHAR(40)     NOT NULL,
        [Name]            NVARCHAR(200)    NOT NULL,
        [TimeZoneId]      NVARCHAR(64)     NOT NULL,
        [LegalEntityId]   UNIQUEIDENTIFIER NULL,
        [IsDefault]       BIT              NOT NULL CONSTRAINT [DF_Sys_BusinessCalendars_IsDefault] DEFAULT 0,
        [IsActive]        BIT              NOT NULL CONSTRAINT [DF_Sys_BusinessCalendars_IsActive] DEFAULT 1,
        [CreatedAtUtc]    DATETIME2(7)     NOT NULL CONSTRAINT [DF_Sys_BusinessCalendars_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedAtUtc]    DATETIME2(7)     NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [RowVersion]      ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Sys_BusinessCalendars] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [UQ_Sys_BusinessCalendars_Code] UNIQUE ([Code]),
        CONSTRAINT [FK_Sys_BusinessCalendars_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id])
    );
    CREATE UNIQUE INDEX [UX_Sys_BusinessCalendars_Default] ON [dbo].[Sys_BusinessCalendars] ([IsDefault]) WHERE [IsDefault] = 1;
END;
GO

IF OBJECT_ID('dbo.Sys_BusinessCalendarHours', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Sys_BusinessCalendarHours] (
        [Id]         UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Sys_BusinessCalendarHours_Id] DEFAULT NEWSEQUENTIALID(),
        [CalendarId] UNIQUEIDENTIFIER NOT NULL,
        [DayOfWeek]  INT              NOT NULL,
        [StartTime]  TIME(0)          NOT NULL,
        [EndTime]    TIME(0)          NOT NULL,
        CONSTRAINT [PK_Sys_BusinessCalendarHours] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Sys_BusinessCalendarHours_Calendar] FOREIGN KEY ([CalendarId]) REFERENCES [dbo].[Sys_BusinessCalendars] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [CK_Sys_BusinessCalendarHours_Day] CHECK ([DayOfWeek] BETWEEN 0 AND 6),
        CONSTRAINT [CK_Sys_BusinessCalendarHours_Range] CHECK ([EndTime] > [StartTime])
    );
    CREATE INDEX [IX_Sys_BusinessCalendarHours_Calendar] ON [dbo].[Sys_BusinessCalendarHours] ([CalendarId], [DayOfWeek]);
END;
GO

IF OBJECT_ID('dbo.Sys_BusinessCalendarHolidays', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Sys_BusinessCalendarHolidays] (
        [Id]           UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Sys_BusinessCalendarHolidays_Id] DEFAULT NEWSEQUENTIALID(),
        [CalendarId]   UNIQUEIDENTIFIER NOT NULL,
        [Date]         DATE             NOT NULL,
        [Name]         NVARCHAR(200)    NOT NULL,
        [IsWorkingDay] BIT              NOT NULL CONSTRAINT [DF_Sys_BusinessCalendarHolidays_Working] DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7)     NOT NULL CONSTRAINT [DF_Sys_BusinessCalendarHolidays_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Sys_BusinessCalendarHolidays] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Sys_BusinessCalendarHolidays_Calendar] FOREIGN KEY ([CalendarId]) REFERENCES [dbo].[Sys_BusinessCalendars] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [UQ_Sys_BusinessCalendarHolidays_Date] UNIQUE ([CalendarId], [Date])
    );
END;
GO

IF OBJECT_ID('dbo.Sys_BusinessCalendarAssignments', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Sys_BusinessCalendarAssignments] (
        [Id]           UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Sys_BusinessCalendarAssignments_Id] DEFAULT NEWSEQUENTIALID(),
        [CalendarId]   UNIQUEIDENTIFIER NOT NULL,
        [ScopeType]    NVARCHAR(20)     NOT NULL,
        [ScopeId]      UNIQUEIDENTIFIER NOT NULL,
        [CreatedAtUtc] DATETIME2(7)     NOT NULL CONSTRAINT [DF_Sys_BusinessCalendarAssignments_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Sys_BusinessCalendarAssignments] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Sys_BusinessCalendarAssignments_Calendar] FOREIGN KEY ([CalendarId]) REFERENCES [dbo].[Sys_BusinessCalendars] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [UQ_Sys_BusinessCalendarAssignments_Scope] UNIQUE ([ScopeType], [ScopeId]),
        CONSTRAINT [CK_Sys_BusinessCalendarAssignments_Type] CHECK ([ScopeType] IN (N'LegalEntity', N'BusinessUnit', N'Branch'))
    );
END;
GO

-- 3. FND-TMR
IF OBJECT_ID('dbo.Sys_Timers', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Sys_Timers] (
        [Id]             UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Sys_Timers_Id] DEFAULT NEWSEQUENTIALID(),
        [TimerType]      NVARCHAR(60)     NOT NULL,
        [EntityType]     NVARCHAR(60)     NOT NULL,
        [EntityId]       UNIQUEIDENTIFIER NOT NULL,
        [DueAtUtc]       DATETIME2(7)     NOT NULL,
        [PayloadJson]    NVARCHAR(MAX)    NULL,
        [Status]         NVARCHAR(20)     NOT NULL CONSTRAINT [DF_Sys_Timers_Status] DEFAULT N'Pending',
        [Attempts]       INT              NOT NULL CONSTRAINT [DF_Sys_Timers_Attempts] DEFAULT 0,
        [LastError]      NVARCHAR(1000)   NULL,
        [CorrelationKey] NVARCHAR(100)    NOT NULL CONSTRAINT [DF_Sys_Timers_Key] DEFAULT N'',
        [CreatedAtUtc]   DATETIME2(7)     NOT NULL CONSTRAINT [DF_Sys_Timers_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [FiredAtUtc]     DATETIME2(7)     NULL,
        [RowVersion]     ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Sys_Timers] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [CK_Sys_Timers_Status] CHECK ([Status] IN (N'Pending', N'Fired', N'Cancelled', N'Failed'))
    );
    CREATE INDEX [IX_Sys_Timers_Due] ON [dbo].[Sys_Timers] ([Status], [DueAtUtc]);
    CREATE INDEX [IX_Sys_Timers_Entity] ON [dbo].[Sys_Timers] ([EntityId]) INCLUDE ([TimerType], [Status]);
    CREATE UNIQUE INDEX [UX_Sys_Timers_PendingKey] ON [dbo].[Sys_Timers] ([TimerType], [EntityId], [CorrelationKey]) WHERE [Status] = N'Pending';
END;
GO

-- 4. Seed lịch (AS-B-06 / BR-CRM-005)
IF NOT EXISTS (SELECT 1 FROM [dbo].[Sys_BusinessCalendars] WHERE [Code] = N'VN_DEFAULT')
BEGIN
    DECLARE @vn UNIQUEIDENTIFIER = NEWID();
    INSERT INTO [dbo].[Sys_BusinessCalendars] ([Id], [Code], [Name], [TimeZoneId], [IsDefault], [IsActive], [CreatedAtUtc])
    VALUES (@vn, N'VN_DEFAULT', N'Lịch làm việc Việt Nam (mặc định)', N'SE Asia Standard Time', 1, 1, SYSUTCDATETIME());
    INSERT INTO [dbo].[Sys_BusinessCalendarHours] ([Id], [CalendarId], [DayOfWeek], [StartTime], [EndTime])
    SELECT NEWID(), @vn, d.[d], '08:00', '18:00' FROM (VALUES (1), (2), (3), (4), (5), (6)) d ([d]);
    INSERT INTO [dbo].[Sys_BusinessCalendarHolidays] ([Id], [CalendarId], [Date], [Name], [IsWorkingDay])
    VALUES (NEWID(), @vn, '2027-01-01', N'Tết Dương lịch', 0),
           (NEWID(), @vn, '2027-04-30', N'Ngày Giải phóng miền Nam', 0),
           (NEWID(), @vn, '2027-05-01', N'Quốc tế Lao động', 0),
           (NEWID(), @vn, '2027-09-02', N'Quốc khánh', 0),
           (NEWID(), @vn, '2027-09-03', N'Quốc khánh (nghỉ thêm)', 0);
END;
GO

IF NOT EXISTS (SELECT 1 FROM [dbo].[Sys_BusinessCalendars] WHERE [Code] = N'KR_SEOUL')
BEGIN
    DECLARE @kr UNIQUEIDENTIFIER = NEWID();
    INSERT INTO [dbo].[Sys_BusinessCalendars] ([Id], [Code], [Name], [TimeZoneId], [IsDefault], [IsActive], [CreatedAtUtc])
    VALUES (@kr, N'KR_SEOUL', N'Lịch làm việc Hàn Quốc (Seoul)', N'Korea Standard Time', 0, 1, SYSUTCDATETIME());
    INSERT INTO [dbo].[Sys_BusinessCalendarHours] ([Id], [CalendarId], [DayOfWeek], [StartTime], [EndTime])
    SELECT NEWID(), @kr, d.[d], '09:00', '18:00' FROM (VALUES (1), (2), (3), (4), (5)) d ([d]);
END;
GO

-- 5. Quyền + registry
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES ('system.calendar.manage', N'Quản lý lịch làm việc', 'SYSTEM', N'Giờ làm việc, ngày nghỉ, gán lịch cho pháp nhân / khối / chi nhánh (tính SLA)'))
    AS src ([Code], [Name], [Module], [Description])
ON target.[Code] = src.[Code]
WHEN MATCHED THEN UPDATE SET target.[Name] = src.[Name], target.[Module] = src.[Module], target.[Description] = src.[Description]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Module], [Description], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Name], src.[Module], src.[Description], SYSUTCDATETIME());
GO

DECLARE @AdminGroupId UNIQUEIDENTIFIER;
SELECT TOP 1 @AdminGroupId = [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ADMINISTRATORS';
IF @AdminGroupId IS NOT NULL
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT @AdminGroupId, p.[Id], SYSUTCDATETIME()
    FROM [dbo].[Identity_Permissions] p
    WHERE p.[Code] = 'system.calendar.manage'
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]);
GO

IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM [dbo].[System_Features] WHERE [Code] = 'system.calendar')
    INSERT INTO [dbo].[System_Features] ([Id], [ModuleId], [Code], [Name], [Description], [FeatureType], [RoutePath], [ApiEndpoint], [ComponentKey],
                                         [Icon], [OrderIndex], [SupportedActions], [Status], [OwnerTeam], [DataClassification], [IsEnabledGlobal], [CreatedAtUtc])
    SELECT 'F1000000-0000-0000-0000-000000000130', m.[Id], 'system.calendar', N'Lịch làm việc',
           N'Giờ làm việc, ngày nghỉ, gán theo pháp nhân / khối / chi nhánh (SCR-SYS-CAL)', 'Screen', '/admin/calendars', '/api/v1/system/calendars',
           'BusinessCalendarPage', 'CalendarClock', 60, '["view","create","edit"]', 'Active', 'Operations', 'Internal', 1, SYSUTCDATETIME()
    FROM [dbo].[System_Modules] m WHERE m.[Code] = 'SYSTEM';
GO

-- 6. Read-side
CREATE OR ALTER PROCEDURE [dbo].[sp_Sys_BusinessCalendar_GetList]
AS
BEGIN
    SET NOCOUNT ON;
    SELECT c.[Id], c.[Code], c.[Name], c.[TimeZoneId], c.[LegalEntityId], le.[Name] AS [LegalEntityName], c.[IsDefault], c.[IsActive],
           (SELECT COUNT(1) FROM [dbo].[Sys_BusinessCalendarHolidays] h WHERE h.[CalendarId] = c.[Id] AND h.[IsWorkingDay] = 0) AS [HolidayCount],
           (SELECT COUNT(1) FROM [dbo].[Sys_BusinessCalendarAssignments] a WHERE a.[CalendarId] = c.[Id]) AS [AssignmentCount],
           STUFF((SELECT N', ' + CASE hr.[DayOfWeek] WHEN 0 THEN N'CN' ELSE N'T' + CAST(hr.[DayOfWeek] + 1 AS NVARCHAR(1)) END
                         + N' ' + CONVERT(NVARCHAR(5), hr.[StartTime], 108) + N'–' + CONVERT(NVARCHAR(5), hr.[EndTime], 108)
                  FROM [dbo].[Sys_BusinessCalendarHours] hr WHERE hr.[CalendarId] = c.[Id]
                  ORDER BY CASE hr.[DayOfWeek] WHEN 0 THEN 7 ELSE hr.[DayOfWeek] END, hr.[StartTime]
                  FOR XML PATH(''), TYPE).value('.', 'NVARCHAR(MAX)'), 1, 2, N'') AS [WeeklySummary],
           c.[RowVersion] AS [RowVersionBytes]
    FROM [dbo].[Sys_BusinessCalendars] c
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = c.[LegalEntityId]
    ORDER BY c.[IsDefault] DESC, c.[Code];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Sys_BusinessCalendar_GetById]
    @Id UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SELECT c.[Id], c.[Code], c.[Name], c.[TimeZoneId], c.[LegalEntityId], le.[Name] AS [LegalEntityName], c.[IsDefault], c.[IsActive],
           c.[RowVersion] AS [RowVersionBytes]
    FROM [dbo].[Sys_BusinessCalendars] c
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = c.[LegalEntityId]
    WHERE c.[Id] = @Id;

    SELECT [DayOfWeek], [StartTime], [EndTime] FROM [dbo].[Sys_BusinessCalendarHours] WHERE [CalendarId] = @Id ORDER BY [DayOfWeek], [StartTime];

    SELECT [Id], [Date], [Name], [IsWorkingDay] FROM [dbo].[Sys_BusinessCalendarHolidays] WHERE [CalendarId] = @Id ORDER BY [Date];

    SELECT a.[Id], a.[ScopeType], a.[ScopeId],
           COALESCE(br.[Name], bu.[Name], le.[Name]) AS [ScopeName]
    FROM [dbo].[Sys_BusinessCalendarAssignments] a
    LEFT JOIN [dbo].[Org_Branches] br ON a.[ScopeType] = N'Branch' AND br.[Id] = a.[ScopeId]
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON a.[ScopeType] = N'BusinessUnit' AND bu.[Id] = a.[ScopeId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON a.[ScopeType] = N'LegalEntity' AND le.[Id] = a.[ScopeId]
    WHERE a.[CalendarId] = @Id
    ORDER BY a.[ScopeType], COALESCE(br.[Name], bu.[Name], le.[Name]);
END;
GO

PRINT '--- Migration 20261201_0090 completed ---';
GO
