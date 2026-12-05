using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Crm;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>
/// Read-side lead CRM (migration 20261130_0079). Phạm vi xem do fn_Crm_VisibleLeads bảo đảm (fail-closed khi @CurrentUserId NULL).
/// Che số điện thoại thực hiện ở ICrmLeadService (MaskListAsync / DecorateAsync).
/// </summary>
public class CrmLeadReadService : ICrmLeadReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public CrmLeadReadService(ISpExecutor spExecutor, ICurrentUser currentUser)
    {
        _sp = spExecutor;
        _currentUser = currentUser;
    }

    public Task<PagedResult<CrmLeadListItemDto>> GetPagedAsync(CrmLeadQuery q, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedurePagedAsync<CrmLeadListItemDto>(
            "sp_Crm_Lead_GetPaged",
            new
            {
                CurrentUserId = _currentUser.UserId,
                q.SearchTerm,
                q.Status,
                q.ProgramId,
                q.AssignedToUserId,
                q.Mine,
                q.Unassigned,
                q.BusinessUnitId,
                q.BranchId,
                q.PriorityTier,
                q.MyBranches,
                q.CreatedWithinDays,
                q.PossibleDuplicateOnly,
                q.OpenOnly,
                q.SlaState,
                q.ReinteractedOnly,
                q.SortBy,
                q.SortOrder,
                PageNumber = q.PageNumber < 1 ? 1 : q.PageNumber,
                PageSize = q.PageSize < 1 ? 20 : q.PageSize
            },
            cancellationToken: ct);

    public Task<CrmLeadDetailDto?> GetByIdAsync(Guid id, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureMultipleAsync<CrmLeadDetailDto?>(
            "sp_Crm_Lead_GetById",
            async reader =>
            {
                var header = await reader.ReadFirstOrDefaultAsync<CrmLeadDetailDto>();
                var touchpoints = await reader.ReadListAsync<CrmLeadTouchpointDto>();
                var logs = await reader.ReadListAsync<CrmConsultationLogDto>();
                var history = await reader.ReadListAsync<CrmLeadHistoryDto>();
                if (header is null) return null;

                header.Touchpoints = touchpoints.ToList();
                header.ConsultationLogs = logs.ToList();
                header.History = history.ToList();
                return header;
            },
            new { Id = id, CurrentUserId = _currentUser.UserId },
            ct);

    public Task<IReadOnlyList<CrmAssignableUserDto>> GetAssignableUsersAsync(Guid businessUnitId, Guid? branchId, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureListAsync<CrmAssignableUserDto>(
            "sp_Crm_Lead_GetAssignableUsers",
            new { BusinessUnitId = businessUnitId, BranchId = branchId },
            ct);

    public Task<IReadOnlyList<CrmLostReasonDto>> GetLostReasonsAsync(CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureListAsync<CrmLostReasonDto>("sp_Crm_LostReason_GetList", null, ct);
}

/// <summary>Sinh mã CRM từ SEQUENCE SQL: &lt;PREFIX&gt;-YYYYMM-NNNNN, tháng theo giờ Việt Nam.</summary>
public static class CrmSequenceCode
{
    /// <summary>Tháng trong mã theo giờ Việt Nam (UTC+7), không theo UTC.</summary>
    public static DateTime VietnamNow()
    {
        foreach (var id in new[] { "SE Asia Standard Time", "Asia/Ho_Chi_Minh" })
        {
            try { return TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, TimeZoneInfo.FindSystemTimeZoneById(id)); }
            catch (TimeZoneNotFoundException) { }
        }
        return DateTime.UtcNow.AddHours(7);
    }

    public static async Task<string> NextAsync(ShdOneErpDbContext context, string sequenceName, string prefix, CancellationToken ct)
    {
        // Không dùng SqlQueryRaw(...).FirstAsync(): EF bọc câu lệnh thành subquery,
        // mà SQL Server cấm NEXT VALUE FOR trong subquery (lỗi 11719). Gọi thẳng ADO.NET,
        // dùng chung kết nối + transaction hiện tại của DbContext.
        var connection = context.Database.GetDbConnection();
        var openedHere = connection.State != System.Data.ConnectionState.Open;
        if (openedHere)
            await connection.OpenAsync(ct);
        try
        {
            await using var command = connection.CreateCommand();
            command.CommandText = $"SELECT NEXT VALUE FOR [dbo].[{sequenceName}];";
            command.Transaction = context.Database.CurrentTransaction?.GetDbTransaction();
            var next = Convert.ToInt32(await command.ExecuteScalarAsync(ct));
            return $"{prefix}-{VietnamNow():yyyyMM}-{next:D5}";
        }
        finally
        {
            if (openedHere)
                await connection.CloseAsync();
        }
    }
}

/// <summary>Mã lead LD-YYYYMM-NNNNN từ SEQUENCE dbo.seq_Crm_LeadCode (migration 0079).</summary>
public class SqlCrmLeadCodeGenerator : ICrmLeadCodeGenerator
{
    private readonly ShdOneErpDbContext _context;
    public SqlCrmLeadCodeGenerator(ShdOneErpDbContext context) => _context = context;
    public Task<string> NextAsync(CancellationToken ct = default) => CrmSequenceCode.NextAsync(_context, "seq_Crm_LeadCode", "LD", ct);
}

/// <summary>Mã cơ hội OP-YYYYMM-NNNNN từ SEQUENCE dbo.seq_Crm_OpportunityCode (migration 0087).</summary>
public class SqlCrmOpportunityCodeGenerator : ICrmOpportunityCodeGenerator
{
    private readonly ShdOneErpDbContext _context;
    public SqlCrmOpportunityCodeGenerator(ShdOneErpDbContext context) => _context = context;
    public Task<string> NextAsync(CancellationToken ct = default) => CrmSequenceCode.NextAsync(_context, "seq_Crm_OpportunityCode", "OP", ct);
}
