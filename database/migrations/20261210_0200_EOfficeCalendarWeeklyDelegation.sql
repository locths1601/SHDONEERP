-- =========================================================================
-- MIGRATION: 20261210_0200_EOfficeCalendarWeeklyDelegation.sql
-- Module: EOFFICE — Lịch công tác: lịch tuần và ủy quyền (ticket EO-11b)
-- Thiết kế: docs/business/06.E_OFFICE/SPEC – Lịch công tác.md (LCT-13, LCT-14)
-- Mô tả:
--   1. Ủy quyền lịch (LCT-14): EOffice_CalendarDelegations; sự kiện ghi người được tạo thay (OnBehalfOfUserId);
--      nhật ký thao tác EOffice_CalendarEventLogs ("do X tạo thay Y").
--   2. Hàm quyền xem fn_EOffice_Calendar_Access: người được ủy quyền đang hiệu lực thấy đầy đủ (kể cả riêng tư) lịch của người ủy quyền;
--      thêm cột DelegatorUserId (người ủy quyền sở hữu sự kiện) để tầng ứng dụng tính quyền đổi / hủy thay.
--   3. Lịch công tác tuần (LCT-13): danh sách người đưa vào lịch tuần theo pháp nhân, bản công bố (ảnh chụp tại lúc công bố).
--   4. SP đọc: ủy quyền, lịch tuần (bản nháp tính trực tiếp, bản công bố), chi tiết sự kiện kèm nhật ký;
--      pháp nhân thêm lịch được tính theo người ủy quyền khi tạo thay.
-- Safety: Idempotent (IF OBJECT_ID / COL_LENGTH / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261210_0200: EOffice calendar weekly schedule + delegation ---';
GO

-- =========================================================================
-- PHẦN 1: ỦY QUYỀN LỊCH (LCT-14)
-- =========================================================================
IF OBJECT_ID('dbo.EOffice_CalendarDelegations', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_CalendarDelegations] (
        [Id]                UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_CalendarDelegations_Id] DEFAULT NEWSEQUENTIALID() CONSTRAINT [PK_EOffice_CalendarDelegations] PRIMARY KEY,
        [PrincipalUserId]   UNIQUEIDENTIFIER NOT NULL,
        [DelegateUserId]    UNIQUEIDENTIFIER NOT NULL,
        [RevokedAtUtc]      DATETIME2        NULL,
        [RevokedByUserId]   UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc]      DATETIME2        NOT NULL CONSTRAINT [DF_EOffice_CalendarDelegations_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]      DATETIME2        NULL,
        [RowVersion]        ROWVERSION       NOT NULL,
        CONSTRAINT [FK_EOffice_CalendarDelegations_Principal] FOREIGN KEY ([PrincipalUserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [FK_EOffice_CalendarDelegations_Delegate] FOREIGN KEY ([DelegateUserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [CK_EOffice_CalendarDelegations_NotSelf] CHECK ([PrincipalUserId] <> [DelegateUserId])
    );
    -- Một cặp (người ủy quyền, người được ủy quyền) chỉ có một ủy quyền đang hiệu lực.
    CREATE UNIQUE INDEX [UX_EOffice_CalendarDelegations_Active] ON [dbo].[EOffice_CalendarDelegations] ([PrincipalUserId], [DelegateUserId])
        WHERE [RevokedAtUtc] IS NULL;
    CREATE INDEX [IX_EOffice_CalendarDelegations_Delegate] ON [dbo].[EOffice_CalendarDelegations] ([DelegateUserId]) INCLUDE ([PrincipalUserId], [RevokedAtUtc]);
END;
GO

IF COL_LENGTH('dbo.EOffice_CalendarEvents', 'OnBehalfOfUserId') IS NULL
    ALTER TABLE [dbo].[EOffice_CalendarEvents] ADD [OnBehalfOfUserId] UNIQUEIDENTIFIER NULL
        CONSTRAINT [FK_EOffice_CalendarEvents_OnBehalfOf] REFERENCES [dbo].[Identity_Users] ([Id]);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'IX_EOffice_CalendarEvents_OnBehalfOf' AND [object_id] = OBJECT_ID('dbo.EOffice_CalendarEvents'))
    CREATE INDEX [IX_EOffice_CalendarEvents_OnBehalfOf] ON [dbo].[EOffice_CalendarEvents] ([OnBehalfOfUserId]) WHERE [OnBehalfOfUserId] IS NOT NULL;
GO

-- Nhật ký thao tác trên sự kiện: ai làm, làm thay ai (LCT-14). Chỉ thêm, không sửa.
IF OBJECT_ID('dbo.EOffice_CalendarEventLogs', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_CalendarEventLogs] (
        [Id]                UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_CalendarEventLogs_Id] DEFAULT NEWSEQUENTIALID() CONSTRAINT [PK_EOffice_CalendarEventLogs] PRIMARY KEY,
        [EventId]           UNIQUEIDENTIFIER NOT NULL,
        [Action]            NVARCHAR(20)     NOT NULL,
        [ActorUserId]       UNIQUEIDENTIFIER NOT NULL,
        [OnBehalfOfUserId]  UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc]      DATETIME2        NOT NULL CONSTRAINT [DF_EOffice_CalendarEventLogs_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]      DATETIME2        NULL,
        [RowVersion]        ROWVERSION       NOT NULL,
        CONSTRAINT [FK_EOffice_CalendarEventLogs_Event] FOREIGN KEY ([EventId]) REFERENCES [dbo].[EOffice_CalendarEvents] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [CK_EOffice_CalendarEventLogs_Action] CHECK ([Action] IN (N'Created', N'Updated', N'Cancelled'))
    );
    CREATE INDEX [IX_EOffice_CalendarEventLogs_Event] ON [dbo].[EOffice_CalendarEventLogs] ([EventId], [CreatedAtUtc]);
END;
GO

-- =========================================================================
-- PHẦN 2: LỊCH CÔNG TÁC TUẦN (LCT-13)
-- =========================================================================
-- Người đưa vào lịch tuần của một pháp nhân (Ban Giám đốc… — TBD SHD xác nhận), theo thứ tự hiển thị.
IF OBJECT_ID('dbo.EOffice_CalendarWeeklyMembers', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_CalendarWeeklyMembers] (
        [Id]                UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_CalendarWeeklyMembers_Id] DEFAULT NEWSEQUENTIALID() CONSTRAINT [PK_EOffice_CalendarWeeklyMembers] PRIMARY KEY,
        [LegalEntityId]     UNIQUEIDENTIFIER NOT NULL,
        [UserId]            UNIQUEIDENTIFIER NOT NULL,
        [DisplayTitle]      NVARCHAR(100)    NULL,
        [SortOrder]         INT              NOT NULL CONSTRAINT [DF_EOffice_CalendarWeeklyMembers_SortOrder] DEFAULT (0),
        [CreatedAtUtc]      DATETIME2        NOT NULL CONSTRAINT [DF_EOffice_CalendarWeeklyMembers_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]      DATETIME2        NULL,
        [RowVersion]        ROWVERSION       NOT NULL,
        CONSTRAINT [FK_EOffice_CalendarWeeklyMembers_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_EOffice_CalendarWeeklyMembers_User] FOREIGN KEY ([UserId]) REFERENCES [dbo].[Identity_Users] ([Id])
    );
    CREATE UNIQUE INDEX [UX_EOffice_CalendarWeeklyMembers_LegalEntity_User] ON [dbo].[EOffice_CalendarWeeklyMembers] ([LegalEntityId], [UserId]);
END;
GO

-- Một lịch tuần của một pháp nhân. Draft = chưa công bố / đã thu hồi; Published = người xem thấy bản chụp ở EOffice_CalendarWeeklyItems.
IF OBJECT_ID('dbo.EOffice_CalendarWeeklySchedules', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_CalendarWeeklySchedules] (
        [Id]                UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_CalendarWeeklySchedules_Id] DEFAULT NEWSEQUENTIALID() CONSTRAINT [PK_EOffice_CalendarWeeklySchedules] PRIMARY KEY,
        [LegalEntityId]     UNIQUEIDENTIFIER NOT NULL,
        [WeekStartDate]     DATE             NOT NULL,
        [Status]            NVARCHAR(20)     NOT NULL,
        [Note]              NVARCHAR(1000)   NULL,
        [PublishCount]      INT              NOT NULL CONSTRAINT [DF_EOffice_CalendarWeeklySchedules_PublishCount] DEFAULT (0),
        [PublishedAtUtc]    DATETIME2        NULL,
        [PublishedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId]   UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc]      DATETIME2        NOT NULL CONSTRAINT [DF_EOffice_CalendarWeeklySchedules_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]      DATETIME2        NULL,
        [RowVersion]        ROWVERSION       NOT NULL,
        CONSTRAINT [FK_EOffice_CalendarWeeklySchedules_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [CK_EOffice_CalendarWeeklySchedules_Status] CHECK ([Status] IN (N'Draft', N'Published')),
        CONSTRAINT [CK_EOffice_CalendarWeeklySchedules_Monday] CHECK (DATEDIFF(DAY, '19000101', [WeekStartDate]) % 7 = 0)
    );
    CREATE UNIQUE INDEX [UX_EOffice_CalendarWeeklySchedules_LegalEntity_Week] ON [dbo].[EOffice_CalendarWeeklySchedules] ([LegalEntityId], [WeekStartDate]);
END;
GO

-- Bản chụp lúc công bố: mỗi dòng là một sự kiện trong một ngày, một buổi. Sự kiện riêng tư chỉ còn "Bận"/"Vắng mặt".
IF OBJECT_ID('dbo.EOffice_CalendarWeeklyItems', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_CalendarWeeklyItems] (
        [Id]                UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_CalendarWeeklyItems_Id] DEFAULT NEWSEQUENTIALID() CONSTRAINT [PK_EOffice_CalendarWeeklyItems] PRIMARY KEY,
        [ScheduleId]        UNIQUEIDENTIFIER NOT NULL,
        [MemberUserId]      UNIQUEIDENTIFIER NOT NULL,
        [MemberName]        NVARCHAR(200)    NOT NULL,
        [MemberTitle]       NVARCHAR(100)    NULL,
        [MemberSortOrder]   INT              NOT NULL,
        [EventId]           UNIQUEIDENTIFIER NULL,
        [ItemDate]          DATE             NOT NULL,
        [Session]           NVARCHAR(10)     NOT NULL,
        [StartUtc]          DATETIME2        NOT NULL,
        [EndUtc]            DATETIME2        NOT NULL,
        [IsAllDay]          BIT              NOT NULL,
        [Title]             NVARCHAR(200)    NOT NULL,
        [LocationText]      NVARCHAR(300)    NULL,
        [HostName]          NVARCHAR(200)    NULL,
        [EventTypeName]     NVARCHAR(100)    NULL,
        [EventTypeColor]    NVARCHAR(20)     NOT NULL,
        [IsMasked]          BIT              NOT NULL,
        [CreatedAtUtc]      DATETIME2        NOT NULL CONSTRAINT [DF_EOffice_CalendarWeeklyItems_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]      DATETIME2        NULL,
        [RowVersion]        ROWVERSION       NOT NULL,
        CONSTRAINT [FK_EOffice_CalendarWeeklyItems_Schedule] FOREIGN KEY ([ScheduleId]) REFERENCES [dbo].[EOffice_CalendarWeeklySchedules] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [CK_EOffice_CalendarWeeklyItems_Session] CHECK ([Session] IN (N'Morning', N'Afternoon', N'AllDay'))
    );
    CREATE INDEX [IX_EOffice_CalendarWeeklyItems_Schedule] ON [dbo].[EOffice_CalendarWeeklyItems] ([ScheduleId], [ItemDate], [MemberSortOrder]);
END;
GO

-- =========================================================================
-- PHẦN 3: HÀM QUYỀN XEM (thay bản 0199) — thêm người được ủy quyền
-- =========================================================================
-- Mức xem của một người với một sự kiện. Không có dòng → không thấy gì.
--   Full    : chủ trì, người tạo, người tham gia, người có eoffice.meeting.manage tại pháp nhân của sự kiện,
--             hoặc người được ủy quyền (đang hiệu lực) của chủ trì / người tạo / người được tạo thay / một người tham gia (LCT-14).
--   Limited : có eoffice.meeting.view tại pháp nhân của sự kiện và sự kiện không riêng tư.
--   Busy    : có eoffice.meeting.view ở bất kỳ pháp nhân nào — chỉ thấy giờ và "Bận"/"Vắng mặt".
-- DelegatorUserId: người ủy quyền cho @UserId mà là chủ trì / người tạo / người được tạo thay của sự kiện — dùng để tính quyền đổi, hủy thay.
CREATE OR ALTER FUNCTION [dbo].[fn_EOffice_Calendar_Access] (@EventId UNIQUEIDENTIFIER, @UserId UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
    SELECT x.[EventId], x.[AccessLevel], x.[IsHost], x.[IsCreator], x.[IsParticipant], x.[CanManage], x.[DelegatorUserId]
    FROM (
        SELECT e.[Id] AS [EventId],
               CAST(CASE WHEN e.[HostUserId] = @UserId THEN 1 ELSE 0 END AS BIT) AS [IsHost],
               CAST(CASE WHEN e.[CreatedByUserId] = @UserId OR e.[OnBehalfOfUserId] = @UserId THEN 1 ELSE 0 END AS BIT) AS [IsCreator],
               CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[EOffice_CalendarParticipants] p WHERE p.[EventId] = e.[Id] AND p.[UserId] = @UserId)
                    THEN 1 ELSE 0 END AS BIT) AS [IsParticipant],
               CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.meeting.manage') a
                                      WHERE a.[LegalEntityId] = e.[LegalEntityId]) THEN 1 ELSE 0 END AS BIT) AS [CanManage],
               (SELECT TOP 1 d.[PrincipalUserId]
                  FROM [dbo].[EOffice_CalendarDelegations] d
                 WHERE d.[DelegateUserId] = @UserId AND d.[RevokedAtUtc] IS NULL
                   AND d.[PrincipalUserId] IN (e.[HostUserId], e.[CreatedByUserId], ISNULL(e.[OnBehalfOfUserId], e.[HostUserId]))
                 ORDER BY CASE WHEN d.[PrincipalUserId] = e.[HostUserId] THEN 0 ELSE 1 END, d.[CreatedAtUtc]) AS [DelegatorUserId],
               CASE
                   WHEN e.[HostUserId] = @UserId OR e.[CreatedByUserId] = @UserId OR e.[OnBehalfOfUserId] = @UserId
                     OR EXISTS (SELECT 1 FROM [dbo].[EOffice_CalendarParticipants] p WHERE p.[EventId] = e.[Id] AND p.[UserId] = @UserId)
                     OR EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.meeting.manage') a WHERE a.[LegalEntityId] = e.[LegalEntityId])
                     OR EXISTS (SELECT 1 FROM [dbo].[EOffice_CalendarDelegations] d
                                 WHERE d.[DelegateUserId] = @UserId AND d.[RevokedAtUtc] IS NULL
                                   AND (d.[PrincipalUserId] IN (e.[HostUserId], e.[CreatedByUserId], ISNULL(e.[OnBehalfOfUserId], e.[HostUserId]))
                                        OR EXISTS (SELECT 1 FROM [dbo].[EOffice_CalendarParticipants] p
                                                    WHERE p.[EventId] = e.[Id] AND p.[UserId] = d.[PrincipalUserId])))
                       THEN N'Full'
                   WHEN e.[IsPrivate] = 0
                     AND EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.meeting.view') a WHERE a.[LegalEntityId] = e.[LegalEntityId])
                       THEN N'Limited'
                   WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.meeting.view'))
                       THEN N'Busy'
                   ELSE NULL
               END AS [AccessLevel]
        FROM [dbo].[EOffice_CalendarEvents] e
        WHERE e.[Id] = @EventId AND @UserId IS NOT NULL
    ) x
    WHERE x.[AccessLevel] IS NOT NULL;
GO

-- Mức xem của người gọi với một sự kiện (thay bản 0199): thêm DelegatorUserId.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Calendar_Event_GetAccess]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT a.[EventId], a.[AccessLevel], a.[IsHost], a.[IsCreator], a.[IsParticipant], a.[CanManage], a.[DelegatorUserId]
    FROM [dbo].[fn_EOffice_Calendar_Access](@Id, @CurrentUserId) a;
END;
GO

-- Chi tiết một sự kiện (thay bản 0199): 4 tập kết quả (sự kiện; người tham gia; khách; nhật ký thao tác).
-- Người tham gia, khách, nhật ký chỉ trả cho mức Full.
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
END;
GO

-- Pháp nhân người gọi thêm lịch được (thay bản 0199): thêm @OnBehalfOfUserId — tạo thay người đã ủy quyền cho người gọi (LCT-14):
-- danh sách tính theo quyền eoffice.meeting.create của người ủy quyền; không có ủy quyền đang hiệu lực → rỗng.
-- @ForRoomManage = 1: pháp nhân người gọi thiết lập phòng được. IsHome = pháp nhân trong hồ sơ nhân sự của người được tính quyền.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Calendar_LegalEntityOption_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @ForRoomManage BIT = 0,
    @OnBehalfOfUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL RETURN;
    DECLARE @SubjectUserId UNIQUEIDENTIFIER = @CurrentUserId;
    IF @OnBehalfOfUserId IS NOT NULL AND @OnBehalfOfUserId <> @CurrentUserId
    BEGIN
        IF ISNULL(@ForRoomManage, 0) = 1
           OR NOT EXISTS (SELECT 1 FROM [dbo].[EOffice_CalendarDelegations] d
                           WHERE d.[PrincipalUserId] = @OnBehalfOfUserId AND d.[DelegateUserId] = @CurrentUserId AND d.[RevokedAtUtc] IS NULL)
            RETURN;
        SET @SubjectUserId = @OnBehalfOfUserId;
    END;
    DECLARE @HomeLegalEntityId UNIQUEIDENTIFIER =
        (SELECT TOP 1 up.[LegalEntityId] FROM [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up WHERE up.[UserId] = @SubjectUserId);

    SELECT le.[Id], le.[Name], CAST(CASE WHEN le.[Id] = @HomeLegalEntityId THEN 1 ELSE 0 END AS BIT) AS [IsHome],
           ISNULL(s.[RoomBookingStartMinutes], 420) AS [RoomBookingStartMinutes],
           ISNULL(s.[RoomBookingEndMinutes], 1200) AS [RoomBookingEndMinutes]
    FROM [dbo].[Org_LegalEntities] le
    LEFT JOIN [dbo].[EOffice_LegalEntitySettings] s ON s.[LegalEntityId] = le.[Id]
    WHERE le.[IsDeleted] = 0
      AND le.[Id] IN (SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@SubjectUserId,
            CASE WHEN ISNULL(@ForRoomManage, 0) = 1 THEN N'eoffice.meeting_room.manage' ELSE N'eoffice.meeting.create' END) a)
    ORDER BY CASE WHEN le.[Id] = @HomeLegalEntityId THEN 0 ELSE 1 END, le.[Name], le.[Id];
END;
GO

-- =========================================================================
-- PHẦN 4: SP ĐỌC — ỦY QUYỀN
-- =========================================================================
-- Ủy quyền đang hiệu lực liên quan tới người gọi: tập 1 = người tôi đã ủy quyền; tập 2 = người đã ủy quyền cho tôi.
-- CanDelegate: người gọi có eoffice.meeting.delegate ở ít nhất một pháp nhân.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Calendar_Delegation_GetMine]
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL RETURN;

    SELECT CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.meeting.delegate')) THEN 1 ELSE 0 END AS BIT)
           AS [CanDelegate];

    SELECT d.[Id], d.[PrincipalUserId], d.[DelegateUserId] AS [UserId], u.[FullName], up.[EmployeeCode], up.[OrgUnitName], up.[JobTitle],
           u.[IsActive], d.[CreatedAtUtc], d.[RowVersion]
    FROM [dbo].[EOffice_CalendarDelegations] d
    JOIN [dbo].[Identity_Users] u ON u.[Id] = d.[DelegateUserId]
    LEFT JOIN [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up ON up.[UserId] = d.[DelegateUserId]
    WHERE d.[PrincipalUserId] = @CurrentUserId AND d.[RevokedAtUtc] IS NULL
    ORDER BY u.[FullName], d.[Id];

    SELECT d.[Id], d.[PrincipalUserId], d.[PrincipalUserId] AS [UserId], u.[FullName], up.[EmployeeCode], up.[OrgUnitName], up.[JobTitle],
           u.[IsActive], d.[CreatedAtUtc], d.[RowVersion]
    FROM [dbo].[EOffice_CalendarDelegations] d
    JOIN [dbo].[Identity_Users] u ON u.[Id] = d.[PrincipalUserId]
    LEFT JOIN [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up ON up.[UserId] = d.[PrincipalUserId]
    WHERE d.[DelegateUserId] = @CurrentUserId AND d.[RevokedAtUtc] IS NULL AND u.[IsActive] = 1
    ORDER BY u.[FullName], d.[Id];
END;
GO

-- =========================================================================
-- PHẦN 5: SP ĐỌC — LỊCH TUẦN
-- =========================================================================
-- Pháp nhân người gọi xem lịch tuần được (eoffice.meeting.view); CanPublish = có eoffice.meeting.publish tại đó; nhà trước.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Calendar_WeeklyLegalEntity_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL RETURN;
    DECLARE @HomeLegalEntityId UNIQUEIDENTIFIER =
        (SELECT TOP 1 up.[LegalEntityId] FROM [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up WHERE up.[UserId] = @CurrentUserId);

    SELECT le.[Id], le.[Name], CAST(CASE WHEN le.[Id] = @HomeLegalEntityId THEN 1 ELSE 0 END AS BIT) AS [IsHome],
           CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.meeting.publish') p
                                  WHERE p.[LegalEntityId] = le.[Id]) THEN 1 ELSE 0 END AS BIT) AS [CanPublish]
    FROM [dbo].[Org_LegalEntities] le
    WHERE le.[IsDeleted] = 0
      AND le.[Id] IN (SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.meeting.view') a)
    ORDER BY CASE WHEN le.[Id] = @HomeLegalEntityId THEN 0 ELSE 1 END, le.[Name], le.[Id];
END;
GO

-- Danh sách người đưa vào lịch tuần của pháp nhân (người gọi cần eoffice.meeting.view tại pháp nhân đó).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Calendar_WeeklyMember_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL OR @LegalEntityId IS NULL
       OR NOT EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.meeting.view') a WHERE a.[LegalEntityId] = @LegalEntityId)
        RETURN;

    SELECT m.[UserId], u.[FullName], up.[EmployeeCode], up.[JobTitle], m.[DisplayTitle], m.[SortOrder], u.[IsActive]
    FROM [dbo].[EOffice_CalendarWeeklyMembers] m
    JOIN [dbo].[Identity_Users] u ON u.[Id] = m.[UserId]
    LEFT JOIN [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up ON up.[UserId] = m.[UserId]
    WHERE m.[LegalEntityId] = @LegalEntityId
    ORDER BY m.[SortOrder], u.[FullName], m.[UserId];
END;
GO

-- Bản nháp lịch tuần — tính trực tiếp từ lịch: sự kiện đang hiệu lực (loại có "Đưa vào lịch tuần") mà người trong danh sách chủ trì hoặc
-- tham gia (không từ chối), giao với [@FromUtc, @ToUtc). Chỉ người có eoffice.meeting.publish tại pháp nhân đọc được.
-- Sự kiện riêng tư: chỉ còn "Bận"/"Vắng mặt", không địa điểm, không chủ trì, không loại (LCT-08, LCT-13).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Calendar_WeeklyDraft_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromUtc DATETIME2,
    @ToUtc DATETIME2
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL OR @LegalEntityId IS NULL OR @FromUtc IS NULL OR @ToUtc IS NULL OR @ToUtc <= @FromUtc OR DATEDIFF(DAY, @FromUtc, @ToUtc) > 8
       OR NOT EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.meeting.publish') a WHERE a.[LegalEntityId] = @LegalEntityId)
        RETURN;

    SELECT m.[UserId] AS [MemberUserId], u.[FullName] AS [MemberName], ISNULL(m.[DisplayTitle], up.[JobTitle]) AS [MemberTitle], m.[SortOrder] AS [MemberSortOrder],
           e.[Id] AS [EventId], e.[StartUtc], e.[EndUtc], e.[IsAllDay],
           CAST(e.[IsPrivate] AS BIT) AS [IsMasked],
           CASE WHEN e.[IsPrivate] = 1 THEN CASE e.[ShowAs] WHEN N'Away' THEN N'Vắng mặt' ELSE N'Bận' END ELSE e.[Title] END AS [Title],
           CASE WHEN e.[IsPrivate] = 1 THEN NULL
                WHEN e.[LocationKind] = N'Room' THEN r.[Name]
                WHEN e.[LocationKind] = N'Online' THEN N'Trực tuyến'
                WHEN e.[LocationKind] = N'External' THEN e.[Address]
                ELSE NULL END AS [LocationText],
           CASE WHEN e.[IsPrivate] = 1 THEN NULL ELSE hu.[FullName] END AS [HostName],
           CASE WHEN e.[IsPrivate] = 1 THEN NULL ELSE t.[Name] END AS [EventTypeName],
           CASE WHEN e.[IsPrivate] = 1 THEN N'neutral' ELSE t.[Color] END AS [EventTypeColor]
    FROM [dbo].[EOffice_CalendarWeeklyMembers] m
    JOIN [dbo].[Identity_Users] u ON u.[Id] = m.[UserId]
    LEFT JOIN [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up ON up.[UserId] = m.[UserId]
    JOIN [dbo].[EOffice_CalendarEvents] e
      ON e.[Status] = N'Scheduled' AND e.[StartUtc] < @ToUtc AND e.[EndUtc] > @FromUtc
     AND (e.[HostUserId] = m.[UserId]
          OR EXISTS (SELECT 1 FROM [dbo].[EOffice_CalendarParticipants] p WHERE p.[EventId] = e.[Id] AND p.[UserId] = m.[UserId] AND p.[Response] <> N'Declined'))
    JOIN [dbo].[EOffice_CalendarEventTypes] t ON t.[Id] = e.[EventTypeId] AND t.[ShowInWeeklySchedule] = 1
    LEFT JOIN [dbo].[EOffice_MeetingRooms] r ON r.[Id] = e.[RoomId]
    LEFT JOIN [dbo].[Identity_Users] hu ON hu.[Id] = e.[HostUserId]
    WHERE m.[LegalEntityId] = @LegalEntityId
    ORDER BY e.[StartUtc], m.[SortOrder], u.[FullName], e.[Id];
END;
GO

-- Lịch tuần đã lưu: tập 1 = đầu lịch (rỗng nếu chưa từng công bố); tập 2 = bản chụp lúc công bố.
-- Người gọi cần eoffice.meeting.view tại pháp nhân. Bản chụp chỉ trả khi đang Published, hoặc người gọi có eoffice.meeting.publish (xem lại bản đã thu hồi).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Calendar_Weekly_Get]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER,
    @WeekStartDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL OR @LegalEntityId IS NULL OR @WeekStartDate IS NULL
       OR NOT EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.meeting.view') a WHERE a.[LegalEntityId] = @LegalEntityId)
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        RETURN;
    END;

    DECLARE @CanPublish BIT = CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.meeting.publish') a
                                                WHERE a.[LegalEntityId] = @LegalEntityId) THEN 1 ELSE 0 END;
    DECLARE @ScheduleId UNIQUEIDENTIFIER, @Status NVARCHAR(20);
    SELECT @ScheduleId = s.[Id], @Status = s.[Status]
    FROM [dbo].[EOffice_CalendarWeeklySchedules] s
    WHERE s.[LegalEntityId] = @LegalEntityId AND s.[WeekStartDate] = @WeekStartDate;

    SELECT s.[Id], s.[LegalEntityId], s.[WeekStartDate], s.[Status], s.[Note], s.[PublishCount], s.[PublishedAtUtc],
           pu.[FullName] AS [PublishedByName], s.[UpdatedAtUtc], s.[RowVersion]
    FROM [dbo].[EOffice_CalendarWeeklySchedules] s
    LEFT JOIN [dbo].[Identity_Users] pu ON pu.[Id] = s.[PublishedByUserId]
    WHERE s.[Id] = @ScheduleId;

    SELECT i.[MemberUserId], i.[MemberName], i.[MemberTitle], i.[MemberSortOrder], i.[EventId], i.[ItemDate], i.[Session], i.[StartUtc], i.[EndUtc],
           i.[IsAllDay], i.[Title], i.[LocationText], i.[HostName], i.[EventTypeName], i.[EventTypeColor], i.[IsMasked]
    FROM [dbo].[EOffice_CalendarWeeklyItems] i
    WHERE i.[ScheduleId] = @ScheduleId AND (@Status = N'Published' OR @CanPublish = 1)
    ORDER BY i.[ItemDate], CASE i.[Session] WHEN N'AllDay' THEN 0 WHEN N'Morning' THEN 1 ELSE 2 END, i.[StartUtc], i.[MemberSortOrder], i.[MemberName];
END;
GO

PRINT '--- Migration 20261210_0200 completed ---';
GO
