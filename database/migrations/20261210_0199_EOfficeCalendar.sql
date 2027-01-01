-- =========================================================================
-- MIGRATION: 20261210_0199_EOfficeCalendar.sql
-- Module: EOFFICE — Lịch công tác (ticket EO-09..EO-11)
-- Thiết kế: docs/business/06.E_OFFICE/SPEC – Lịch công tác.md (v0.3)
-- Mô tả:
--   1. Quyền: đổi tên hiển thị eoffice.meeting.* thành "Lịch công tác" (giữ mã), thêm eoffice.meeting.publish / .delegate.
--   2. Danh mục loại sự kiện (cấu hình, seed 5 loại §2.2).
--   3. Phòng họp / khu tiếp khách theo pháp nhân.
--   4. Sự kiện, người tham gia, khách bên ngoài; khoá giờ phòng theo ô 5 phút (UX_EOffice_CalendarRoomSlots_Room_Slot)
--      để hai người đặt cùng phòng cùng lúc chỉ một người thành công (LCT-05).
--   5. Hàm quyền xem fn_EOffice_Calendar_Access: Full / Limited / Busy — nguồn duy nhất cho mọi SP đọc và tệp đính kèm.
--   6. SP đọc: loại, phòng, khoảng thời gian, chi tiết, bận/rảnh người và phòng, tìm người, phòng ban, pháp nhân.
--   7. Màn hình (System_Features) và sự kiện thông báo NTF-EO-CAL-*.
-- Safety: Idempotent (IF OBJECT_ID / MERGE / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261210_0199: EOffice calendar ---';
GO

-- =========================================================================
-- PHẦN 1: QUYỀN
-- =========================================================================
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES
    ('eoffice.meeting.view',        N'Xem lịch công tác',                      'EOFFICE', N'Xem lịch công tác theo quy tắc riêng tư; người khác chỉ thấy bận/rảnh'),
    ('eoffice.meeting.create',      N'Thêm lịch công tác',                     'EOFFICE', N'Thêm lịch họp, tiếp khách, gặp khách hàng, công tác, việc riêng; đặt phòng'),
    ('eoffice.meeting.edit',        N'Đổi, hủy lịch công tác của mình',        'EOFFICE', N'Đổi hoặc hủy sự kiện do mình tạo hoặc chủ trì'),
    ('eoffice.meeting.manage',      N'Quản lý mọi lịch công tác',              'EOFFICE', N'Xem đầy đủ, đổi, hủy mọi sự kiện của pháp nhân, giải phóng phòng'),
    ('eoffice.meeting_room.manage', N'Thiết lập phòng họp, khu tiếp khách',    'EOFFICE', N'Thêm, sửa, ngừng phòng họp và khu tiếp khách; nhận yêu cầu chuẩn bị tiếp khách'),
    ('eoffice.meeting.publish',     N'Công bố lịch công tác tuần',             'EOFFICE', N'Soạn và công bố lịch công tác tuần của lãnh đạo, đơn vị'),
    ('eoffice.meeting.delegate',    N'Ủy quyền lịch công tác',                 'EOFFICE', N'Cho trợ lý tạo, đổi, hủy lịch thay mình')
) AS src ([Code], [Name], [Module], [Description])
ON target.[Code] = src.[Code]
WHEN MATCHED THEN
    UPDATE SET target.[Name] = src.[Name], target.[Module] = src.[Module], target.[Description] = src.[Description]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Module], [Description], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Name], src.[Module], src.[Description], SYSUTCDATETIME());
GO

DECLARE @AdminGroupId UNIQUEIDENTIFIER;
SELECT TOP 1 @AdminGroupId = [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ADMINISTRATORS';
IF @AdminGroupId IS NOT NULL
BEGIN
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT @AdminGroupId, p.[Id], SYSUTCDATETIME()
    FROM [dbo].[Identity_Permissions] p
    WHERE p.[Code] IN ('eoffice.meeting.publish', 'eoffice.meeting.delegate')
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] gp WHERE gp.[UserGroupId] = @AdminGroupId AND gp.[PermissionId] = p.[Id]);
END;
GO

-- =========================================================================
-- PHẦN 2: DANH MỤC LOẠI SỰ KIỆN (SPEC §2)
-- =========================================================================
IF OBJECT_ID(N'[dbo].[EOffice_CalendarEventTypes]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_CalendarEventTypes] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_CalendarEventTypes_Id] DEFAULT NEWSEQUENTIALID(),
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(100) NOT NULL,
        [Color] NVARCHAR(20) NOT NULL CONSTRAINT [DF_EOffice_CalendarEventTypes_Color] DEFAULT (N'info'),
        [SortOrder] INT NOT NULL CONSTRAINT [DF_EOffice_CalendarEventTypes_SortOrder] DEFAULT (0),
        [LocationMode] NVARCHAR(20) NOT NULL,            -- Room | RoomOrOnline | External | None
        [GuestMode] NVARCHAR(20) NOT NULL,               -- None | Optional | Required
        [RequirePreparation] BIT NOT NULL CONSTRAINT [DF_EOffice_CalendarEventTypes_Prep] DEFAULT (0),
        [AllowVehicleBooking] BIT NOT NULL CONSTRAINT [DF_EOffice_CalendarEventTypes_Vehicle] DEFAULT (0),
        [AllowMultiDay] BIT NOT NULL CONSTRAINT [DF_EOffice_CalendarEventTypes_MultiDay] DEFAULT (0),
        [ShowAs] NVARCHAR(10) NOT NULL CONSTRAINT [DF_EOffice_CalendarEventTypes_ShowAs] DEFAULT (N'Busy'),   -- Busy | Away
        [DefaultPrivate] BIT NOT NULL CONSTRAINT [DF_EOffice_CalendarEventTypes_Private] DEFAULT (0),
        [EnableAttendance] BIT NOT NULL CONSTRAINT [DF_EOffice_CalendarEventTypes_Attendance] DEFAULT (0),
        [ShowInWeeklySchedule] BIT NOT NULL CONSTRAINT [DF_EOffice_CalendarEventTypes_Weekly] DEFAULT (1),
        [IsActive] BIT NOT NULL CONSTRAINT [DF_EOffice_CalendarEventTypes_IsActive] DEFAULT (1),
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_CalendarEventTypes_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_CalendarEventTypes] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [CK_EOffice_CalendarEventTypes_Color] CHECK ([Color] IN (N'info', N'success', N'warning', N'danger', N'purple', N'neutral')),
        CONSTRAINT [CK_EOffice_CalendarEventTypes_Location] CHECK ([LocationMode] IN (N'Room', N'RoomOrOnline', N'External', N'None')),
        CONSTRAINT [CK_EOffice_CalendarEventTypes_Guest] CHECK ([GuestMode] IN (N'None', N'Optional', N'Required')),
        CONSTRAINT [CK_EOffice_CalendarEventTypes_ShowAs] CHECK ([ShowAs] IN (N'Busy', N'Away'))
    );
    CREATE UNIQUE INDEX [UX_EOffice_CalendarEventTypes_Code] ON [dbo].[EOffice_CalendarEventTypes] ([Code]);
END;
GO

MERGE [dbo].[EOffice_CalendarEventTypes] AS target
USING (VALUES
    (N'MEETING',       N'Họp nội bộ',               N'info',    10, N'RoomOrOnline', N'Optional', 0, 0, 0, N'Busy', 0, 1, 1),
    (N'RECEPTION',     N'Tiếp khách',               N'success', 20, N'Room',         N'Required', 1, 0, 0, N'Busy', 0, 1, 1),
    (N'CLIENT_VISIT',  N'Gặp khách hàng / đối tác', N'purple',  30, N'External',     N'Optional', 0, 1, 0, N'Away', 0, 0, 1),
    (N'BUSINESS_TRIP', N'Đi công tác',              N'warning', 40, N'External',     N'None',     0, 1, 1, N'Away', 0, 0, 1),
    (N'PERSONAL',      N'Việc riêng',               N'neutral', 50, N'None',         N'None',     0, 0, 0, N'Busy', 1, 0, 0)
) AS src ([Code], [Name], [Color], [SortOrder], [LocationMode], [GuestMode], [RequirePreparation], [AllowVehicleBooking], [AllowMultiDay],
          [ShowAs], [DefaultPrivate], [EnableAttendance], [ShowInWeeklySchedule])
ON target.[Code] = src.[Code]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Color], [SortOrder], [LocationMode], [GuestMode], [RequirePreparation], [AllowVehicleBooking], [AllowMultiDay],
            [ShowAs], [DefaultPrivate], [EnableAttendance], [ShowInWeeklySchedule], [IsActive], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Name], src.[Color], src.[SortOrder], src.[LocationMode], src.[GuestMode], src.[RequirePreparation],
            src.[AllowVehicleBooking], src.[AllowMultiDay], src.[ShowAs], src.[DefaultPrivate], src.[EnableAttendance], src.[ShowInWeeklySchedule],
            1, SYSUTCDATETIME());
GO

-- =========================================================================
-- PHẦN 3: PHÒNG HỌP / KHU TIẾP KHÁCH (LCT-01)
-- =========================================================================
IF OBJECT_ID(N'[dbo].[EOffice_MeetingRooms]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_MeetingRooms] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_MeetingRooms_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [Name] NVARCHAR(100) NOT NULL,
        [Kind] NVARCHAR(20) NOT NULL CONSTRAINT [DF_EOffice_MeetingRooms_Kind] DEFAULT (N'MeetingRoom'),   -- MeetingRoom | ReceptionArea
        [Capacity] INT NOT NULL,
        [Equipment] NVARCHAR(200) NULL,          -- danh sách mã cách nhau bằng dấu phẩy: Projector, TV, VideoConference, Whiteboard
        [Location] NVARCHAR(200) NULL,           -- tầng / toà nhà / chi nhánh
        [SortOrder] INT NOT NULL CONSTRAINT [DF_EOffice_MeetingRooms_SortOrder] DEFAULT (0),
        [IsActive] BIT NOT NULL CONSTRAINT [DF_EOffice_MeetingRooms_IsActive] DEFAULT (1),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_MeetingRooms_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_MeetingRooms] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_MeetingRooms_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [CK_EOffice_MeetingRooms_Kind] CHECK ([Kind] IN (N'MeetingRoom', N'ReceptionArea')),
        CONSTRAINT [CK_EOffice_MeetingRooms_Capacity] CHECK ([Capacity] BETWEEN 1 AND 2000)
    );
    CREATE UNIQUE INDEX [UX_EOffice_MeetingRooms_LegalEntity_Name] ON [dbo].[EOffice_MeetingRooms] ([LegalEntityId], [Name]);
END;
GO

-- =========================================================================
-- PHẦN 4: SỰ KIỆN, NGƯỜI THAM GIA, KHÁCH, KHOÁ GIỜ PHÒNG
-- =========================================================================
IF OBJECT_ID(N'[dbo].[EOffice_CalendarEvents]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_CalendarEvents] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_CalendarEvents_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [EventTypeId] UNIQUEIDENTIFIER NOT NULL,
        [Title] NVARCHAR(200) NOT NULL,
        [StartUtc] DATETIME2 NOT NULL,
        [EndUtc] DATETIME2 NOT NULL,
        [IsAllDay] BIT NOT NULL CONSTRAINT [DF_EOffice_CalendarEvents_IsAllDay] DEFAULT (0),
        [LocationKind] NVARCHAR(20) NOT NULL,     -- Room | Online | External | None
        [RoomId] UNIQUEIDENTIFIER NULL,
        [OnlineUrl] NVARCHAR(500) NULL,
        [Address] NVARCHAR(300) NULL,
        [HostUserId] UNIQUEIDENTIFIER NOT NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NOT NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [Agenda] NVARCHAR(4000) NULL,
        [IsPrivate] BIT NOT NULL CONSTRAINT [DF_EOffice_CalendarEvents_IsPrivate] DEFAULT (0),
        [ShowAs] NVARCHAR(10) NOT NULL CONSTRAINT [DF_EOffice_CalendarEvents_ShowAs] DEFAULT (N'Busy'),    -- chụp từ loại lúc lưu
        [AttendanceEnabled] BIT NOT NULL CONSTRAINT [DF_EOffice_CalendarEvents_Attendance] DEFAULT (0),    -- chụp từ loại lúc lưu
        [PreparationItems] NVARCHAR(200) NULL,    -- Water, Greeting, Parking, Documents (dấu phẩy)
        [PreparationNote] NVARCHAR(1000) NULL,
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_EOffice_CalendarEvents_Status] DEFAULT (N'Scheduled'),   -- Scheduled | Cancelled
        [CancelReason] NVARCHAR(500) NULL,
        [CancelledAtUtc] DATETIME2 NULL,
        [CancelledByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_CalendarEvents_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_CalendarEvents] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_CalendarEvents_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_EOffice_CalendarEvents_Type] FOREIGN KEY ([EventTypeId]) REFERENCES [dbo].[EOffice_CalendarEventTypes] ([Id]),
        CONSTRAINT [FK_EOffice_CalendarEvents_Room] FOREIGN KEY ([RoomId]) REFERENCES [dbo].[EOffice_MeetingRooms] ([Id]),
        CONSTRAINT [CK_EOffice_CalendarEvents_Time] CHECK ([EndUtc] > [StartUtc]),
        CONSTRAINT [CK_EOffice_CalendarEvents_Location] CHECK ([LocationKind] IN (N'Room', N'Online', N'External', N'None')),
        CONSTRAINT [CK_EOffice_CalendarEvents_RoomKind] CHECK (([LocationKind] = N'Room' AND [RoomId] IS NOT NULL) OR ([LocationKind] <> N'Room' AND [RoomId] IS NULL)),
        CONSTRAINT [CK_EOffice_CalendarEvents_ShowAs] CHECK ([ShowAs] IN (N'Busy', N'Away')),
        CONSTRAINT [CK_EOffice_CalendarEvents_Status] CHECK ([Status] IN (N'Scheduled', N'Cancelled'))
    );
    CREATE INDEX [IX_EOffice_CalendarEvents_Time] ON [dbo].[EOffice_CalendarEvents] ([StartUtc], [EndUtc]) INCLUDE ([Status], [LegalEntityId], [RoomId], [HostUserId]);
    CREATE INDEX [IX_EOffice_CalendarEvents_Host] ON [dbo].[EOffice_CalendarEvents] ([HostUserId], [StartUtc]);
    CREATE INDEX [IX_EOffice_CalendarEvents_Room] ON [dbo].[EOffice_CalendarEvents] ([RoomId], [StartUtc]) WHERE [RoomId] IS NOT NULL;
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_CalendarParticipants]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_CalendarParticipants] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_CalendarParticipants_Id] DEFAULT NEWSEQUENTIALID(),
        [EventId] UNIQUEIDENTIFIER NOT NULL,
        [UserId] UNIQUEIDENTIFIER NOT NULL,
        [Response] NVARCHAR(20) NOT NULL CONSTRAINT [DF_EOffice_CalendarParticipants_Response] DEFAULT (N'Pending'),  -- Pending | Accepted | Declined | Tentative
        [RespondedAtUtc] DATETIME2 NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_CalendarParticipants_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_CalendarParticipants] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_CalendarParticipants_Event] FOREIGN KEY ([EventId]) REFERENCES [dbo].[EOffice_CalendarEvents] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [CK_EOffice_CalendarParticipants_Response] CHECK ([Response] IN (N'Pending', N'Accepted', N'Declined', N'Tentative'))
    );
    CREATE UNIQUE INDEX [UX_EOffice_CalendarParticipants_Event_User] ON [dbo].[EOffice_CalendarParticipants] ([EventId], [UserId]);
    CREATE INDEX [IX_EOffice_CalendarParticipants_User] ON [dbo].[EOffice_CalendarParticipants] ([UserId]) INCLUDE ([EventId], [Response]);
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_CalendarGuests]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_CalendarGuests] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_CalendarGuests_Id] DEFAULT NEWSEQUENTIALID(),
        [EventId] UNIQUEIDENTIFIER NOT NULL,
        [FullName] NVARCHAR(150) NOT NULL,
        [Organization] NVARCHAR(200) NULL,
        [JobTitle] NVARCHAR(150) NULL,
        [Companions] INT NOT NULL CONSTRAINT [DF_EOffice_CalendarGuests_Companions] DEFAULT (0),
        [SortOrder] INT NOT NULL CONSTRAINT [DF_EOffice_CalendarGuests_SortOrder] DEFAULT (0),
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_CalendarGuests_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_CalendarGuests] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_CalendarGuests_Event] FOREIGN KEY ([EventId]) REFERENCES [dbo].[EOffice_CalendarEvents] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [CK_EOffice_CalendarGuests_Companions] CHECK ([Companions] BETWEEN 0 AND 500)
    );
    CREATE INDEX [IX_EOffice_CalendarGuests_Event] ON [dbo].[EOffice_CalendarGuests] ([EventId], [SortOrder]);
END;
GO

-- Khoá giờ phòng: mỗi sự kiện đang hiệu lực giữ các ô 5 phút của phòng; trùng ô → vi phạm unique → 409 (LCT-05).
IF OBJECT_ID(N'[dbo].[EOffice_CalendarRoomSlots]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_CalendarRoomSlots] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_CalendarRoomSlots_Id] DEFAULT NEWSEQUENTIALID(),
        [EventId] UNIQUEIDENTIFIER NOT NULL,
        [RoomId] UNIQUEIDENTIFIER NOT NULL,
        [SlotStartUtc] DATETIME2 NOT NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_CalendarRoomSlots_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_CalendarRoomSlots] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_CalendarRoomSlots_Event] FOREIGN KEY ([EventId]) REFERENCES [dbo].[EOffice_CalendarEvents] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_EOffice_CalendarRoomSlots_Room] FOREIGN KEY ([RoomId]) REFERENCES [dbo].[EOffice_MeetingRooms] ([Id])
    );
    CREATE UNIQUE INDEX [UX_EOffice_CalendarRoomSlots_Room_Slot] ON [dbo].[EOffice_CalendarRoomSlots] ([RoomId], [SlotStartUtc]);
    CREATE INDEX [IX_EOffice_CalendarRoomSlots_Event] ON [dbo].[EOffice_CalendarRoomSlots] ([EventId]);
END;
GO

-- =========================================================================
-- PHẦN 5: HÀM QUYỀN XEM — nguồn duy nhất
-- =========================================================================
-- Mức xem của một người với một sự kiện. Không có dòng → không thấy gì.
--   Full    : người chủ trì, người tạo, người tham gia, hoặc có eoffice.meeting.manage tại pháp nhân của sự kiện.
--   Limited : có eoffice.meeting.view tại pháp nhân của sự kiện và sự kiện không riêng tư — thấy tiêu đề, loại, giờ, phòng, người chủ trì.
--   Busy    : có eoffice.meeting.view ở bất kỳ pháp nhân nào — chỉ thấy giờ và chữ "Bận"/"Vắng mặt" (LCT-08).
CREATE OR ALTER FUNCTION [dbo].[fn_EOffice_Calendar_Access] (@EventId UNIQUEIDENTIFIER, @UserId UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
    SELECT x.[EventId], x.[AccessLevel], x.[IsHost], x.[IsCreator], x.[IsParticipant], x.[CanManage]
    FROM (
        SELECT e.[Id] AS [EventId],
               CAST(CASE WHEN e.[HostUserId] = @UserId THEN 1 ELSE 0 END AS BIT) AS [IsHost],
               CAST(CASE WHEN e.[CreatedByUserId] = @UserId THEN 1 ELSE 0 END AS BIT) AS [IsCreator],
               CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[EOffice_CalendarParticipants] p WHERE p.[EventId] = e.[Id] AND p.[UserId] = @UserId)
                    THEN 1 ELSE 0 END AS BIT) AS [IsParticipant],
               CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.meeting.manage') a
                                      WHERE a.[LegalEntityId] = e.[LegalEntityId]) THEN 1 ELSE 0 END AS BIT) AS [CanManage],
               CASE
                   WHEN e.[HostUserId] = @UserId OR e.[CreatedByUserId] = @UserId
                     OR EXISTS (SELECT 1 FROM [dbo].[EOffice_CalendarParticipants] p WHERE p.[EventId] = e.[Id] AND p.[UserId] = @UserId)
                     OR EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.meeting.manage') a WHERE a.[LegalEntityId] = e.[LegalEntityId])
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

-- =========================================================================
-- PHẦN 6: STORED PROCEDURES ĐỌC
-- =========================================================================

-- Loại sự kiện (mọi người có quyền xem lịch đọc được; @IncludeInactive chỉ dùng cho màn thiết lập).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Calendar_EventType_GetList]
    @IncludeInactive BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    SELECT t.[Id], t.[Code], t.[Name], t.[Color], t.[SortOrder], t.[LocationMode], t.[GuestMode], t.[RequirePreparation], t.[AllowVehicleBooking],
           t.[AllowMultiDay], t.[ShowAs], t.[DefaultPrivate], t.[EnableAttendance], t.[ShowInWeeklySchedule], t.[IsActive], t.[RowVersion],
           (SELECT COUNT(*) FROM [dbo].[EOffice_CalendarEvents] e WHERE e.[EventTypeId] = t.[Id]) AS [EventCount]
    FROM [dbo].[EOffice_CalendarEventTypes] t
    WHERE ISNULL(@IncludeInactive, 0) = 1 OR t.[IsActive] = 1
    ORDER BY t.[SortOrder], t.[Name], t.[Id];
END;
GO

-- Phòng họp / khu tiếp khách. @ManageOnly = 1: phòng thuộc pháp nhân người gọi có eoffice.meeting_room.manage (màn thiết lập);
-- ngược lại: phòng thuộc pháp nhân người gọi có eoffice.meeting.view (ô chọn phòng, lịch phòng).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Calendar_Room_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @ManageOnly BIT = 0,
    @IncludeInactive BIT = 0,
    @LegalEntityId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL RETURN;

    SELECT r.[Id], r.[LegalEntityId], le.[Name] AS [LegalEntityName], r.[Name], r.[Kind], r.[Capacity], r.[Equipment], r.[Location],
           r.[SortOrder], r.[IsActive], r.[UpdatedAtUtc], r.[RowVersion],
           (SELECT COUNT(*) FROM [dbo].[EOffice_CalendarEvents] e WHERE e.[RoomId] = r.[Id] AND e.[Status] = N'Scheduled'
                AND e.[EndUtc] > SYSUTCDATETIME()) AS [UpcomingCount]
    FROM [dbo].[EOffice_MeetingRooms] r
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = r.[LegalEntityId]
    WHERE (ISNULL(@IncludeInactive, 0) = 1 OR r.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR r.[LegalEntityId] = @LegalEntityId)
      AND r.[LegalEntityId] IN (
            SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId,
                CASE WHEN ISNULL(@ManageOnly, 0) = 1 THEN N'eoffice.meeting_room.manage' ELSE N'eoffice.meeting.view' END) a)
    ORDER BY le.[Name], r.[SortOrder], r.[Name], r.[Id];
END;
GO

-- Pháp nhân người gọi thêm lịch được (eoffice.meeting.create) — ô "Đơn vị" của form; @ForRoomManage = 1: pháp nhân người gọi thiết lập phòng được; IsHome = pháp nhân trong hồ sơ nhân sự.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Calendar_LegalEntityOption_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @ForRoomManage BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL RETURN;
    DECLARE @HomeLegalEntityId UNIQUEIDENTIFIER =
        (SELECT TOP 1 up.[LegalEntityId] FROM [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up WHERE up.[UserId] = @CurrentUserId);

    SELECT le.[Id], le.[Name], CAST(CASE WHEN le.[Id] = @HomeLegalEntityId THEN 1 ELSE 0 END AS BIT) AS [IsHome],
           ISNULL(s.[RoomBookingStartMinutes], 420) AS [RoomBookingStartMinutes],
           ISNULL(s.[RoomBookingEndMinutes], 1200) AS [RoomBookingEndMinutes]
    FROM [dbo].[Org_LegalEntities] le
    LEFT JOIN [dbo].[EOffice_LegalEntitySettings] s ON s.[LegalEntityId] = le.[Id]
    WHERE le.[IsDeleted] = 0
      AND le.[Id] IN (SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId,
            CASE WHEN ISNULL(@ForRoomManage, 0) = 1 THEN N'eoffice.meeting_room.manage' ELSE N'eoffice.meeting.create' END) a)
    ORDER BY CASE WHEN le.[Id] = @HomeLegalEntityId THEN 0 ELSE 1 END, le.[Name], le.[Id];
END;
GO

-- Sự kiện trong một khoảng thời gian (LCT-12). @View:
--   Mine : sự kiện người gọi chủ trì, tạo hoặc tham gia.
--   Room : sự kiện đang giữ phòng @RoomId.
--   User : sự kiện của người @UserId — người gọi chỉ thấy bận/rảnh trừ khi cũng có mức Full (cùng tham gia / quản lý).
-- Trường bị che theo mức xem: Busy chỉ còn giờ và chữ "Bận"/"Vắng mặt"; Limited không có nội dung, người tham gia, khách.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Calendar_Event_GetRange]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @FromUtc DATETIME2,
    @ToUtc DATETIME2,
    @View NVARCHAR(10) = N'Mine',
    @RoomId UNIQUEIDENTIFIER = NULL,
    @UserId UNIQUEIDENTIFIER = NULL,
    @EventTypeId UNIQUEIDENTIFIER = NULL,
    @IncludeCancelled BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL OR @FromUtc IS NULL OR @ToUtc IS NULL OR @ToUtc <= @FromUtc OR DATEDIFF(DAY, @FromUtc, @ToUtc) > 62 RETURN;
    IF @View NOT IN (N'Mine', N'Room', N'User') RETURN;
    IF @View = N'Room' AND @RoomId IS NULL RETURN;
    IF @View = N'User' AND @UserId IS NULL RETURN;

    ;WITH [candidates] AS (
        SELECT e.[Id]
        FROM [dbo].[EOffice_CalendarEvents] e
        WHERE e.[StartUtc] < @ToUtc AND e.[EndUtc] > @FromUtc
          AND (ISNULL(@IncludeCancelled, 0) = 1 OR e.[Status] = N'Scheduled')
          AND (
                (@View = N'Mine' AND (e.[HostUserId] = @CurrentUserId OR e.[CreatedByUserId] = @CurrentUserId
                    OR EXISTS (SELECT 1 FROM [dbo].[EOffice_CalendarParticipants] p WHERE p.[EventId] = e.[Id] AND p.[UserId] = @CurrentUserId)))
             OR (@View = N'Room' AND e.[RoomId] = @RoomId AND e.[Status] = N'Scheduled')
             OR (@View = N'User' AND (e.[HostUserId] = @UserId
                    OR EXISTS (SELECT 1 FROM [dbo].[EOffice_CalendarParticipants] p WHERE p.[EventId] = e.[Id] AND p.[UserId] = @UserId
                               AND p.[Response] <> N'Declined')))
          )
    ),
    [visible] AS (
        SELECT e.*,
               CASE WHEN @View = N'User' AND acc.[AccessLevel] <> N'Full' THEN N'Busy' ELSE acc.[AccessLevel] END AS [AccessLevel]
        FROM [candidates] c
        JOIN [dbo].[EOffice_CalendarEvents] e ON e.[Id] = c.[Id]
        CROSS APPLY [dbo].[fn_EOffice_Calendar_Access](e.[Id], @CurrentUserId) acc
    )
    SELECT v.[Id], v.[StartUtc], v.[EndUtc], v.[IsAllDay], v.[Status], v.[AccessLevel], v.[ShowAs], v.[IsPrivate],
           CASE WHEN v.[AccessLevel] = N'Busy' THEN CASE v.[ShowAs] WHEN N'Away' THEN N'Vắng mặt' ELSE N'Bận' END ELSE v.[Title] END AS [Title],
           CASE WHEN v.[AccessLevel] = N'Busy' THEN NULL ELSE v.[EventTypeId] END AS [EventTypeId],
           CASE WHEN v.[AccessLevel] = N'Busy' THEN NULL ELSE t.[Name] END AS [EventTypeName],
           CASE WHEN v.[AccessLevel] = N'Busy' THEN N'neutral' ELSE t.[Color] END AS [EventTypeColor],
           CASE WHEN v.[AccessLevel] = N'Busy' THEN NULL ELSE v.[LocationKind] END AS [LocationKind],
           CASE WHEN v.[AccessLevel] = N'Busy' THEN NULL ELSE v.[RoomId] END AS [RoomId],
           CASE WHEN v.[AccessLevel] = N'Busy' THEN NULL ELSE r.[Name] END AS [RoomName],
           CASE WHEN v.[AccessLevel] = N'Full' THEN v.[Address] END AS [Address],
           CASE WHEN v.[AccessLevel] = N'Busy' THEN NULL ELSE v.[HostUserId] END AS [HostUserId],
           CASE WHEN v.[AccessLevel] = N'Busy' THEN NULL ELSE hu.[FullName] END AS [HostName],
           CASE WHEN v.[AccessLevel] = N'Busy' THEN NULL ELSE v.[LegalEntityId] END AS [LegalEntityId],
           mp.[Response] AS [MyResponse],
           CAST(CASE WHEN v.[HostUserId] = @CurrentUserId THEN 1 ELSE 0 END AS BIT) AS [IsHost],
           CASE WHEN v.[AccessLevel] = N'Full' THEN (SELECT COUNT(*) FROM [dbo].[EOffice_CalendarParticipants] p WHERE p.[EventId] = v.[Id]) END AS [ParticipantCount]
    FROM [visible] v
    JOIN [dbo].[EOffice_CalendarEventTypes] t ON t.[Id] = v.[EventTypeId]
    LEFT JOIN [dbo].[EOffice_MeetingRooms] r ON r.[Id] = v.[RoomId]
    LEFT JOIN [dbo].[Identity_Users] hu ON hu.[Id] = v.[HostUserId]
    LEFT JOIN [dbo].[EOffice_CalendarParticipants] mp ON mp.[EventId] = v.[Id] AND mp.[UserId] = @CurrentUserId
    WHERE @EventTypeId IS NULL OR (v.[AccessLevel] <> N'Busy' AND v.[EventTypeId] = @EventTypeId)
    ORDER BY v.[StartUtc], v.[EndUtc], v.[Id];
END;
GO

-- Chi tiết một sự kiện: 3 tập kết quả (sự kiện; người tham gia; khách). Không có quyền → tập đầu rỗng.
-- Người tham gia và khách chỉ trả cho mức Full.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Calendar_Event_GetById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Level NVARCHAR(10), @IsHost BIT, @IsCreator BIT, @IsParticipant BIT, @CanManage BIT;
    SELECT @Level = a.[AccessLevel], @IsHost = a.[IsHost], @IsCreator = a.[IsCreator], @IsParticipant = a.[IsParticipant], @CanManage = a.[CanManage]
    FROM [dbo].[fn_EOffice_Calendar_Access](@Id, @CurrentUserId) a;

    SELECT e.[Id], e.[LegalEntityId], le.[Name] AS [LegalEntityName], @Level AS [AccessLevel],
           @IsHost AS [IsHost], @IsCreator AS [IsCreator], @IsParticipant AS [IsParticipant], @CanManage AS [CanManage],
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
END;
GO

-- Mức xem của người gọi với một sự kiện (kiểm quyền tệp đính kèm, kiểm trước khi sửa). Không có dòng → không thấy.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Calendar_Event_GetAccess]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT a.[EventId], a.[AccessLevel], a.[IsHost], a.[IsCreator], a.[IsParticipant], a.[CanManage]
    FROM [dbo].[fn_EOffice_Calendar_Access](@Id, @CurrentUserId) a;
END;
GO

-- Bận/rảnh của nhiều người trong khoảng (LCT-04/06): chỉ giờ và Bận/Vắng mặt, không bao giờ trả tiêu đề.
-- Người gọi cần eoffice.meeting.view ở ít nhất một pháp nhân. @UserIds: danh sách GUID cách nhau bằng dấu phẩy (tối đa 200).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Calendar_Busy_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @UserIds NVARCHAR(MAX) = NULL,
    @FromUtc DATETIME2,
    @ToUtc DATETIME2,
    @ExcludeEventId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL OR @FromUtc IS NULL OR @ToUtc IS NULL OR @ToUtc <= @FromUtc OR DATEDIFF(DAY, @FromUtc, @ToUtc) > 62 RETURN;
    IF NOT EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.meeting.view')) RETURN;

    DECLARE @Users TABLE ([UserId] UNIQUEIDENTIFIER PRIMARY KEY);
    INSERT INTO @Users ([UserId])
    SELECT DISTINCT TOP 200 TRY_CAST(LTRIM(RTRIM(s.[value])) AS UNIQUEIDENTIFIER)
    FROM STRING_SPLIT(ISNULL(@UserIds, N''), N',') s
    WHERE TRY_CAST(LTRIM(RTRIM(s.[value])) AS UNIQUEIDENTIFIER) IS NOT NULL;

    SELECT x.[UserId], u.[FullName], e.[Id] AS [EventId], e.[StartUtc], e.[EndUtc], e.[ShowAs], e.[IsAllDay]
    FROM (
        SELECT e.[Id] AS [EventId], e.[HostUserId] AS [UserId]
        FROM [dbo].[EOffice_CalendarEvents] e
        WHERE e.[HostUserId] IN (SELECT u.[UserId] FROM @Users u)
        UNION
        SELECT p.[EventId], p.[UserId]
        FROM [dbo].[EOffice_CalendarParticipants] p
        WHERE p.[UserId] IN (SELECT u.[UserId] FROM @Users u) AND p.[Response] <> N'Declined'
    ) x
    JOIN [dbo].[EOffice_CalendarEvents] e ON e.[Id] = x.[EventId]
    JOIN [dbo].[Identity_Users] u ON u.[Id] = x.[UserId]
    WHERE e.[Status] = N'Scheduled' AND e.[StartUtc] < @ToUtc AND e.[EndUtc] > @FromUtc
      AND (@ExcludeEventId IS NULL OR e.[Id] <> @ExcludeEventId)
    ORDER BY x.[UserId], e.[StartUtc];
END;
GO

-- Giờ đã giữ của một phòng trong khoảng (LCT-05): tiêu đề che theo mức xem của người gọi.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Calendar_RoomBusy_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @RoomId UNIQUEIDENTIFIER,
    @FromUtc DATETIME2,
    @ToUtc DATETIME2,
    @ExcludeEventId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL OR @FromUtc IS NULL OR @ToUtc IS NULL OR @ToUtc <= @FromUtc OR DATEDIFF(DAY, @FromUtc, @ToUtc) > 62 RETURN;

    SELECT e.[Id] AS [EventId], e.[StartUtc], e.[EndUtc],
           CASE WHEN acc.[AccessLevel] = N'Busy' THEN N'Bận' ELSE e.[Title] END AS [Title],
           CASE WHEN acc.[AccessLevel] = N'Busy' THEN NULL ELSE hu.[FullName] END AS [HostName]
    FROM [dbo].[EOffice_CalendarEvents] e
    CROSS APPLY [dbo].[fn_EOffice_Calendar_Access](e.[Id], @CurrentUserId) acc
    LEFT JOIN [dbo].[Identity_Users] hu ON hu.[Id] = e.[HostUserId]
    WHERE e.[RoomId] = @RoomId AND e.[Status] = N'Scheduled'
      AND e.[StartUtc] < @ToUtc AND e.[EndUtc] > @FromUtc
      AND (@ExcludeEventId IS NULL OR e.[Id] <> @ExcludeEventId)
    ORDER BY e.[StartUtc];
END;
GO

-- Tìm người tham gia (LCT-03): tài khoản đang hoạt động. @OrgUnitId: mọi thành viên đang làm của phòng ban (thêm cả phòng ban, tối đa 200).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Calendar_UserCandidate_Search]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @SearchTerm NVARCHAR(100) = NULL,
    @OrgUnitId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.meeting.view'))
        RETURN;

    IF @OrgUnitId IS NOT NULL
    BEGIN
        SELECT TOP 200 u.[Id] AS [UserId], u.[FullName], up.[EmployeeCode], up.[OrgUnitName], up.[JobTitle]
        FROM [dbo].[Identity_Users] u
        JOIN [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up ON up.[UserId] = u.[Id]
        WHERE u.[IsActive] = 1 AND up.[OrgUnitId] = @OrgUnitId
        ORDER BY u.[FullName], u.[Id];
        RETURN;
    END;

    SELECT TOP 30 u.[Id] AS [UserId], u.[FullName], up.[EmployeeCode], up.[OrgUnitName], up.[JobTitle]
    FROM [dbo].[Identity_Users] u
    LEFT JOIN [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up ON up.[UserId] = u.[Id]
    WHERE u.[IsActive] = 1
      AND (@SearchTerm IS NULL OR u.[FullName] LIKE N'%' + @SearchTerm + N'%' OR up.[EmployeeCode] LIKE @SearchTerm + N'%')
    ORDER BY u.[FullName], u.[Id];
END;
GO

-- Phòng ban đang hoạt động để "thêm cả phòng ban" (LCT-03), kèm số người đang làm.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Calendar_OrgUnit_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.meeting.create'))
        RETURN;

    SELECT ou.[Id], ou.[Name], ou.[LegalEntityId], le.[Name] AS [LegalEntityName], ou.[ParentOrgUnitId],
           (SELECT COUNT(*) FROM [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up
              JOIN [dbo].[Identity_Users] u ON u.[Id] = up.[UserId]
             WHERE up.[OrgUnitId] = ou.[Id] AND u.[IsActive] = 1) AS [MemberCount]
    FROM [dbo].[Org_Units] ou
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = ou.[LegalEntityId]
    WHERE ou.[Status] = N'Active' AND (ou.[EffectiveTo] IS NULL OR ou.[EffectiveTo] >= CAST(SYSUTCDATETIME() AS DATE))
    ORDER BY le.[Name], ou.[Name], ou.[Id];
END;
GO

-- Người nhận yêu cầu chuẩn bị tiếp khách được tính ở tầng ứng dụng (quyền eoffice.meeting_room.manage tại pháp nhân).

-- =========================================================================
-- PHẦN 7: MÀN HÌNH VÀ SỰ KIỆN THÔNG BÁO
-- =========================================================================
IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL
BEGIN
    DECLARE @Features TABLE ([Id] UNIQUEIDENTIFIER, [Code] NVARCHAR(100), [Name] NVARCHAR(200), [Description] NVARCHAR(500),
                             [RoutePath] NVARCHAR(200), [ApiEndpoint] NVARCHAR(250), [ComponentKey] NVARCHAR(100), [Icon] NVARCHAR(100),
                             [OrderIndex] INT, [SupportedActions] NVARCHAR(500));
    INSERT INTO @Features VALUES
    ('E1000000-0000-0000-0000-000000007020', 'eoffice.calendar', N'Lịch công tác', N'Họp, tiếp khách, gặp khách hàng, công tác, việc riêng trên một lịch; đặt phòng không trùng',
     '/eoffice/calendar', '/api/v1/eoffice/calendar/events', 'CalendarPage', 'CalendarDays', 20, '["view","create","edit","manage"]');

    MERGE [dbo].[System_Features] AS target
    USING (SELECT f.*, m.[Id] AS [ModuleId] FROM @Features f JOIN [dbo].[System_Modules] m ON m.[Code] = 'EOFFICE') AS src
    ON (target.[Code] = src.[Code])
    WHEN MATCHED THEN
        UPDATE SET target.[Name] = src.[Name], target.[Description] = src.[Description], target.[RoutePath] = src.[RoutePath],
                   target.[ApiEndpoint] = src.[ApiEndpoint], target.[ComponentKey] = src.[ComponentKey], target.[Icon] = src.[Icon],
                   target.[OrderIndex] = src.[OrderIndex], target.[SupportedActions] = src.[SupportedActions], target.[ModuleId] = src.[ModuleId]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [ModuleId], [Code], [Name], [Description], [FeatureType], [RoutePath], [ApiEndpoint], [ComponentKey], [Icon], [OrderIndex],
                [SupportedActions], [Status], [OwnerTeam], [DataClassification], [IsEnabledGlobal], [CreatedAtUtc])
        VALUES (src.[Id], src.[ModuleId], src.[Code], src.[Name], src.[Description], 'Screen', src.[RoutePath], src.[ApiEndpoint], src.[ComponentKey],
                src.[Icon], src.[OrderIndex], src.[SupportedActions], 'Active', 'Administration', 'Internal', 1, SYSUTCDATETIME());
END;
GO

-- Sự kiện thông báo Lịch công tác — chỉ kênh trong ứng dụng (rule 50). Không ghi đè nội dung admin đã sửa.
IF OBJECT_ID('dbo.Ntf_EventDefinitions', 'U') IS NOT NULL
BEGIN
    MERGE [dbo].[Ntf_EventDefinitions] AS target
    USING (VALUES
        (N'NTF-EO-CAL-01', N'EOFFICE', N'Lịch công tác: được mời', N'Info', 0, N'InApp',
            N'{{actorName}} mời bạn: {{eventTitle}}', N'{{eventTypeName}} · {{timeText}} · {{locationText}}', N'/eoffice/calendar?event={{eventId}}'),
        (N'NTF-EO-CAL-02', N'EOFFICE', N'Lịch công tác: lịch thay đổi', N'Warning', 0, N'InApp',
            N'Lịch thay đổi: {{eventTitle}}', N'{{actorName}} đã đổi lịch. Mới: {{timeText}} · {{locationText}}', N'/eoffice/calendar?event={{eventId}}'),
        (N'NTF-EO-CAL-03', N'EOFFICE', N'Lịch công tác: lịch bị hủy', N'Warning', 1, N'InApp',
            N'Đã hủy: {{eventTitle}}', N'{{actorName}} đã hủy lịch {{timeText}}. Lý do: {{reason}}', N'/eoffice/calendar?event={{eventId}}'),
        (N'NTF-EO-CAL-04', N'EOFFICE', N'Lịch công tác: chuẩn bị tiếp khách', N'Info', 0, N'InApp',
            N'Chuẩn bị tiếp khách: {{eventTitle}}', N'{{timeText}} tại {{locationText}}. Khách: {{guestText}}. Chuẩn bị: {{preparationText}}', N'/eoffice/calendar?event={{eventId}}'),
        (N'NTF-EO-CAL-05', N'EOFFICE', N'Lịch công tác: người tham gia trả lời', N'Info', 0, N'InApp',
            N'{{actorName}} {{responseText}}', N'{{actorName}} {{responseText}} lịch "{{eventTitle}}" ({{timeText}}).', N'/eoffice/calendar?event={{eventId}}')
    ) AS src ([Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate])
    ON target.[Code] = src.[Code]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate],
                [EscalateAfterMinutes], [IsActive], [CreatedAtUtc])
        VALUES (NEWID(), src.[Code], src.[Module], src.[Name], src.[Severity], src.[IsMandatory], src.[DefaultChannels], src.[TitleTemplate],
                src.[BodyTemplate], src.[DeepLinkTemplate], NULL, 1, SYSUTCDATETIME());
END;
GO

PRINT '--- Migration 20261210_0199 completed ---';
GO
