using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Party360.Duplicates;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Tìm ứng viên trùng qua sp_Party_FindDuplicateCandidates (chuẩn hóa tên / SĐT / email / CCCD ở SQL — migration 0046).</summary>
public class PartyDuplicateCandidateFinder : IPartyDuplicateCandidateFinder
{
    private readonly ISpExecutor _spExecutor;

    public PartyDuplicateCandidateFinder(ISpExecutor spExecutor)
    {
        _spExecutor = spExecutor;
    }

    public Task<IReadOnlyList<DuplicateCandidateRow>> FindAsync(DuplicateCheckInput input, Guid? excludePartyId, CancellationToken cancellationToken = default)
        => _spExecutor.ExecuteStoredProcedureListAsync<DuplicateCandidateRow>(
            "sp_Party_FindDuplicateCandidates",
            new
            {
                IdNumber = Blank(input.IdNumber),
                FullName = Blank(input.FullName),
                DateOfBirth = input.DateOfBirth?.Date,
                Phone = Blank(input.Phone),
                Email = Blank(input.Email),
                ExcludePartyId = excludePartyId,
            },
            cancellationToken);

    private static string? Blank(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
