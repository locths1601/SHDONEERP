-- =========================================================================
-- MIGRATION: 20261201_0097_CrmPhaseB6Timeline.sql
-- Module: CRM — Phase B, Sprint B6 (FEAT-27: dòng thời gian hợp nhất + thao tác nhanh)
-- Thiết kế: docs/business/02_CRM/CRM_PHASE_B_SPECIFICATION.md (§6.7)
-- Mô tả:
--   1. sp_Crm_Timeline_Get: hợp nhất nhật ký (Call / Meeting / Zalo / Note), điểm chạm, trạng thái (Wf_History lead + cơ hội),
--      tin nhắn (Comm_Messages), đồng ý (Prv_ConsentEvents của người trong gia đình), SLA (vi phạm / thu hồi), hợp nhất, gia đình.
--      Phạm vi: lead xem được hoặc có cơ hội xem được (như A5). Phân trang theo con trỏ thời gian (@Before). Che PII ở service.
--   2. Feature crm.timeline (registry FND-04).
--   Kênh nhật ký "Note" (ghi chú / hẹn gọi lại) không cần đổi schema (cột Channel NVARCHAR, không có CHECK).
-- Safety: Idempotent (CREATE OR ALTER / IF NOT EXISTS), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261201_0097: CRM Phase B6 timeline ---';
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Crm_Timeline_Get]
    @CurrentUserId UNIQUEIDENTIFIER,
    @LeadId UNIQUEIDENTIFIER = NULL,
    @OpportunityId UNIQUEIDENTIFIER = NULL,
    @Types NVARCHAR(400) = NULL,
    @Before DATETIME2(7) = NULL,
    @PageSize INT = 31
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageSize < 1 SET @PageSize = 31;
    IF @PageSize > 101 SET @PageSize = 101;
    SET @Types = NULLIF(LTRIM(RTRIM(@Types)), N'');

    -- Phạm vi: cơ hội xem được → lead của nó; lead xem được, hoặc có cơ hội của lead xem được
    IF @OpportunityId IS NOT NULL
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM [dbo].[fn_Crm_VisibleOpportunities](@CurrentUserId) v WHERE v.[Id] = @OpportunityId) RETURN;
        SELECT @LeadId = o.[LeadId] FROM [dbo].[Crm_Opportunities] o WHERE o.[Id] = @OpportunityId;
    END
    ELSE IF @LeadId IS NULL
        OR (NOT EXISTS (SELECT 1 FROM [dbo].[fn_Crm_VisibleLeads](@CurrentUserId) v WHERE v.[Id] = @LeadId)
            AND NOT EXISTS (SELECT 1 FROM [dbo].[fn_Crm_VisibleOpportunities](@CurrentUserId) vo
                            JOIN [dbo].[Crm_Opportunities] o ON o.[Id] = vo.[Id] WHERE o.[LeadId] = @LeadId))
        RETURN;

    IF NOT EXISTS (SELECT 1 FROM [dbo].[Crm_Leads] WHERE [Id] = @LeadId) RETURN;

    -- 1) Phạm vi (để service quyết định che PII)
    SELECT l.[Id] AS [LeadId], l.[AssignedToUserId], l.[ScopeLegalEntityId] AS [LegalEntityId], l.[ScopeBusinessUnitId] AS [BusinessUnitId],
           l.[ScopeBranchId] AS [BranchId]
    FROM [dbo].[Crm_Leads] l WHERE l.[Id] = @LeadId;

    DECLARE @LeadCreatedAtUtc DATETIME2(7) = (SELECT [CreatedAtUtc] FROM [dbo].[Crm_Leads] WHERE [Id] = @LeadId);

    SELECT o.[Id], o.[OpportunityCode] INTO #Opps FROM [dbo].[Crm_Opportunities] o WHERE o.[LeadId] = @LeadId AND o.[IsDeleted] = 0;
    SELECT p.[Id], p.[FullName], p.[IsDeleted], p.[CreatedAtUtc], p.[UpdatedAtUtc], p.[CreatedByUserId], p.[UpdatedByUserId]
    INTO #Parts FROM [dbo].[Crm_LeadParticipants] p WHERE p.[LeadId] = @LeadId;

    CREATE TABLE #T (
        [Type] NVARCHAR(20) NOT NULL, [OccurredAtUtc] DATETIME2(7) NOT NULL, [Title] NVARCHAR(400) NOT NULL, [Detail] NVARCHAR(1000) NULL,
        [SubType] NVARCHAR(60) NULL, [Status] NVARCHAR(60) NULL, [ActorUserId] UNIQUEIDENTIFIER NULL, [RefType] NVARCHAR(40) NULL,
        [RefId] UNIQUEIDENTIFIER NULL, [OpportunityCode] NVARCHAR(40) NULL, [Address] NVARCHAR(320) NULL, [FollowUpAtUtc] DATETIME2(7) NULL);

    -- Nhật ký tư vấn / ghi chú
    INSERT INTO #T
    SELECT CASE c.[Channel] WHEN N'PhoneCall' THEN N'Call' WHEN N'Zalo' THEN N'Zalo' WHEN N'Note' THEN N'Note' ELSE N'Meeting' END,
           c.[CreatedAtUtc],
           CASE c.[Channel] WHEN N'PhoneCall' THEN N'Gọi điện' WHEN N'Zalo' THEN N'Trao đổi Zalo' WHEN N'Meeting' THEN N'Gặp trực tiếp'
                            WHEN N'Zoom' THEN N'Họp online' WHEN N'OfficeVisit' THEN N'Khách đến văn phòng' WHEN N'Note' THEN N'Ghi chú' ELSE c.[Channel] END,
           LEFT(c.[Notes], 1000), c.[Channel], c.[CallOutcome], c.[CounselorUserId], N'CrmConsultationLog', c.[Id], op.[OpportunityCode], NULL, c.[FollowUpDateUtc]
    FROM [dbo].[Crm_ConsultationLogs] c
    LEFT JOIN #Opps op ON op.[Id] = c.[OpportunityId]
    WHERE c.[IsDeleted] = 0 AND (c.[LeadId] = @LeadId OR c.[OpportunityId] IN (SELECT [Id] FROM #Opps));

    -- Điểm chạm (form / quảng cáo)
    INSERT INTO #T
    SELECT N'Touchpoint', t.[IngestedAtUtc], N'Điểm chạm: ' + ISNULL(NULLIF(t.[UtmSource], N''), N'trực tiếp'),
           LEFT(CONCAT_WS(N' · ', NULLIF(t.[UtmMedium], N''), NULLIF(t.[UtmCampaign], N''), NULLIF(t.[LandingPageUrl], N'')), 1000),
           t.[UtmSource], NULL, t.[CreatedByUserId], N'CrmLeadTouchpoint', t.[Id], NULL, NULL, NULL
    FROM [dbo].[Crm_LeadTouchpoints] t
    WHERE t.[LeadId] = @LeadId AND t.[IsDeleted] = 0;

    -- Trạng thái: lịch sử workflow của lead + các cơ hội (gồm MIGRATE_VERSION)
    INSERT INTO #T
    SELECT N'Status', h.[OccurredAtUtc],
           CASE WHEN i.[EntityType] = N'CrmOpportunity' THEN N'Cơ hội ' + op.[OpportunityCode] + N': ' ELSE N'Lead: ' END
               + ISNULL(NULLIF(h.[FromState], N''), N'—') + N' → ' + h.[ToState],
           LEFT(h.[Comments], 1000), h.[Action], h.[ToState], h.[ActorUserId],
           CASE WHEN i.[EntityType] = N'CrmOpportunity' THEN N'CrmOpportunity' ELSE N'CrmLead' END, i.[EntityId], op.[OpportunityCode], NULL, NULL
    FROM [dbo].[Wf_History] h
    JOIN [dbo].[Wf_Instances] i ON i.[Id] = h.[InstanceId]
    LEFT JOIN #Opps op ON op.[Id] = i.[EntityId]
    WHERE (i.[EntityType] = N'CrmLead' AND i.[EntityId] = @LeadId)
       OR (i.[EntityType] = N'CrmOpportunity' AND i.[EntityId] IN (SELECT [Id] FROM #Opps));

    -- Tin nhắn (Communication Hub)
    INSERT INTO #T
    SELECT CASE WHEN m.[Direction] = N'In' THEN N'MessageIn' ELSE N'MessageOut' END, m.[CreatedAtUtc],
           CASE WHEN m.[Direction] = N'In' THEN N'Khách nhắn qua ' ELSE N'Gửi ' END
               + CASE m.[Channel] WHEN N'Zns' THEN N'Zalo ZNS' WHEN N'ZaloOa' THEN N'Zalo OA' WHEN N'Sms' THEN N'SMS' ELSE m.[Channel] END
               + ISNULL(N' · ' + tp.[Code], N''),
           LEFT(ISNULL(m.[RenderedSubject] + N' — ', N'') + m.[RenderedBody], 1000), m.[Channel],
           CASE WHEN m.[Status] = N'Blocked' THEN N'Blocked:' + ISNULL(m.[BlockReason], N'') ELSE m.[Status] END,
           m.[SenderUserId], N'CommMessage', m.[Id], NULL, m.[ToAddress], NULL
    FROM [dbo].[Comm_Messages] m
    LEFT JOIN [dbo].[Comm_Templates] tp ON tp.[Id] = m.[TemplateId]
    WHERE m.[LeadId] = @LeadId;

    -- Đồng ý (sổ đồng ý, người trong gia đình)
    INSERT INTO #T
    SELECT N'Consent', e.[OccurredAtUtc],
           CASE e.[Action] WHEN N'Grant' THEN N'Đồng ý: ' WHEN N'Withdraw' THEN N'Rút đồng ý: ' WHEN N'Deny' THEN N'Từ chối: ' ELSE e.[Action] + N': ' END
               + ISNULL(pp.[Name], e.[PurposeCode]),
           CONCAT_WS(N' · ', p.[FullName], ISNULL(e.[Channel], N'mọi kênh'), ISNULL(e.[BrandCode], N'mọi thương hiệu'), e.[CaptureMethod]),
           e.[Action], e.[PurposeCode], e.[CapturedByUserId], N'PrvConsentEvent', e.[Id], NULL, NULL, NULL
    FROM [dbo].[Prv_ConsentEvents] e
    JOIN #Parts p ON p.[Id] = e.[SubjectId]
    LEFT JOIN [dbo].[Prv_ConsentPurposes] pp ON pp.[Code] = e.[PurposeCode]
    WHERE e.[SubjectType] = N'CrmLeadParticipant';

    -- SLA: vi phạm + thu hồi
    INSERT INTO #T
    SELECT N'Sla', v.[BreachedAtUtc], N'Quá hạn phản hồi SLA (' + v.[PriorityTier] + N')',
           N'Hạn ' + FORMAT(DATEADD(HOUR, 7, v.[SlaDeadlineUtc]), 'HH:mm dd/MM/yyyy'), N'Breached', NULL, v.[AssignedToUserId],
           N'CrmSlaViolation', v.[Id], NULL, NULL, NULL
    FROM [dbo].[Crm_SlaViolations] v WHERE v.[LeadId] = @LeadId;
    INSERT INTO #T
    SELECT N'Sla', v.[ReclaimedAtUtc], N'Thu hồi lead do quá hạn SLA', N'Quá hạn ' + CAST(v.[MinutesOverdue] AS NVARCHAR(10)) + N' phút làm việc',
           N'Reclaimed', NULL, v.[AssignedToUserId], N'CrmSlaViolation', v.[Id], NULL, NULL, NULL
    FROM [dbo].[Crm_SlaViolations] v WHERE v.[LeadId] = @LeadId AND v.[ReclaimedAtUtc] IS NOT NULL;

    -- Hợp nhất lead
    INSERT INTO #T
    SELECT N'Merge', mg.[MergedAtUtc], N'Hợp nhất lead ' + ISNULL(ml.[LeadCode], N'') + N' vào lead này', LEFT(mg.[Reason], 1000), NULL, NULL,
           mg.[ActorUserId], N'CrmLeadMerge', mg.[Id], NULL, NULL, NULL
    FROM [dbo].[Crm_LeadMerges] mg
    LEFT JOIN [dbo].[Crm_Leads] ml ON ml.[Id] = mg.[MergedLeadId]
    WHERE mg.[SurvivorLeadId] = @LeadId;

    -- Gia đình: thêm (sau khi tạo lead) / bỏ người
    INSERT INTO #T
    SELECT N'Household', p.[CreatedAtUtc], N'Thêm người vào gia đình: ' + ISNULL(p.[FullName], N'(chưa có tên)'), NULL, N'Added', NULL,
           p.[CreatedByUserId], N'CrmLeadParticipant', p.[Id], NULL, NULL, NULL
    FROM #Parts p WHERE p.[CreatedAtUtc] > DATEADD(MINUTE, 1, @LeadCreatedAtUtc);
    INSERT INTO #T
    SELECT N'Household', p.[UpdatedAtUtc], N'Bỏ khỏi gia đình: ' + ISNULL(p.[FullName], N'(chưa có tên)'), NULL, N'Removed', NULL,
           p.[UpdatedByUserId], N'CrmLeadParticipant', p.[Id], NULL, NULL, NULL
    FROM #Parts p WHERE p.[IsDeleted] = 1 AND p.[UpdatedAtUtc] IS NOT NULL;

    -- 2) Mục dòng thời gian (mới nhất trước), lọc loại + con trỏ
    SELECT TOP (@PageSize) t.[Type], t.[OccurredAtUtc], t.[Title], t.[Detail], t.[SubType], t.[Status], t.[ActorUserId], u.[FullName] AS [ActorName],
           t.[RefType], t.[RefId], t.[OpportunityCode], t.[Address], t.[FollowUpAtUtc]
    FROM #T t
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = t.[ActorUserId]
    WHERE (@Before IS NULL OR t.[OccurredAtUtc] < @Before)
      AND (@Types IS NULL OR t.[Type] IN (SELECT LTRIM(RTRIM(s.[value])) FROM STRING_SPLIT(@Types, N',') s))
    ORDER BY t.[OccurredAtUtc] DESC, t.[RefId];

    DROP TABLE #T;
    DROP TABLE #Opps;
    DROP TABLE #Parts;
END;
GO

IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM [dbo].[System_Features] WHERE [Code] = 'crm.timeline')
    INSERT INTO [dbo].[System_Features] ([Id], [ModuleId], [Code], [Name], [Description], [FeatureType], [RoutePath], [ApiEndpoint], [ComponentKey],
                                         [Icon], [OrderIndex], [SupportedActions], [Status], [OwnerTeam], [DataClassification], [IsEnabledGlobal], [CreatedAtUtc])
    SELECT 'F1000000-0000-0000-0000-000000000144', m.[Id], 'crm.timeline', N'Dòng thời gian khách hàng',
           N'Dòng thời gian hợp nhất trên lead / cơ hội + thao tác nhanh (FEAT-27)', 'Widget', NULL, '/api/v1/crm/timeline',
           'CrmTimelineCard', 'History', 90, '["view"]', 'Active', 'Sales', 'Confidential', 1, SYSUTCDATETIME()
    FROM [dbo].[System_Modules] m WHERE m.[Code] = 'CRM';
GO

PRINT '--- Migration 20261201_0097 completed ---';
GO
