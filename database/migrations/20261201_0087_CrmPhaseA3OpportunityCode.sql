-- =========================================================================
-- MIGRATION: 20261201_0087_CrmPhaseA3OpportunityCode.sql
-- Module: CRM — Phase A, Sprint A3 (chuyển lead → cơ hội, stage gating)
-- Thiết kế: docs/business/02_CRM/CRM_PHASE_A_SPECIFICATION.md (§6.3, §13.4)
-- Mô tả:
--   1. SEQUENCE seq_Crm_OpportunityCode cho mã cơ hội OP-YYYYMM-NNNNN.
--   2. Index tra cứu cơ hội theo lead (trang chi tiết lead liệt kê cơ hội).
-- Không đổi schema bảng: các cột pipeline/stage của Crm_Opportunities đã có từ 0071.
-- Safety: Idempotent, không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261201_0087: CRM Phase A3 opportunity code ---';
GO

IF NOT EXISTS (SELECT 1 FROM sys.sequences WHERE [name] = 'seq_Crm_OpportunityCode')
    CREATE SEQUENCE [dbo].[seq_Crm_OpportunityCode] AS INT START WITH 1 INCREMENT BY 1 NO CYCLE;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'IX_Crm_Opportunities_Lead_Active' AND [object_id] = OBJECT_ID('dbo.Crm_Opportunities'))
    CREATE INDEX [IX_Crm_Opportunities_Lead_Active] ON [dbo].[Crm_Opportunities] ([LeadId])
        INCLUDE ([PipelineId], [StageCode], [StageCategory]) WHERE [IsDeleted] = 0;
GO

PRINT '--- Migration 20261201_0087 completed ---';
GO
