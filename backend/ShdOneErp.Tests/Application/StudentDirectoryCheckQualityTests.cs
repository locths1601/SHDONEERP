using FluentAssertions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Regression: CheckQualityAsync với danh sách PartyIds tường minh từng duyệt toàn bộ phạm vi theo
/// CompletenessScore, tối đa 10 trang x 100 dòng -> các ID nằm ngoài 1.000 dòng đầu bị bỏ qua im lặng.
/// Sửa: truyền ID qua @PartyIdsCsv (chia lô) để SP chỉ trả đúng các hồ sơ được chọn.
/// </summary>
public class StudentDirectoryCheckQualityTests
{
    /// <summary>Giả lập sp_Student_Directory_GetPagedList: phạm vi 3.000 học viên, sort theo CompletenessScore ASC.</summary>
    private sealed class FakeDirectorySp : ISpExecutor
    {
        private readonly List<StudentDirectoryListItemDto> _universe;
        public List<IDictionary<string, object?>> Calls { get; } = new();

        public FakeDirectorySp(List<StudentDirectoryListItemDto> universe) => _universe = universe;

        public Task<PagedResult<T>> ExecuteStoredProcedurePagedAsync<T>(string procedureName, object? parameters = null, string totalCountParamName = "TotalCount", CancellationToken cancellationToken = default)
        {
            procedureName.Should().Be("sp_Student_Directory_GetPagedList");
            var args = parameters!.GetType().GetProperties().ToDictionary(p => p.Name, p => p.GetValue(parameters));
            Calls.Add(args);

            IEnumerable<StudentDirectoryListItemDto> rows = _universe.OrderBy(x => x.CompletenessScore).ThenBy(x => x.FullName);
            var csv = args.TryGetValue("PartyIdsCsv", out var v) ? v as string : null;
            if (!string.IsNullOrWhiteSpace(csv))
            {
                var ids = csv.Split(',').Select(Guid.Parse).ToHashSet();
                rows = rows.Where(x => ids.Contains(x.PartyId));
            }

            var list = rows.ToList();
            var pageNumber = Math.Max(1, (int)args["PageNumber"]!);
            var pageSize = (int)args["PageSize"]!;
            // Giới hạn đúng như SP: 100 dòng / trang; khi lọc theo @PartyIdsCsv cho phép tới 1.000.
            pageSize = Math.Min(pageSize, string.IsNullOrWhiteSpace(csv) ? 100 : 1000);
            var page = list.Skip((pageNumber - 1) * pageSize).Take(pageSize).Cast<T>().ToList();
            return Task.FromResult(new PagedResult<T>(page, pageNumber, pageSize, list.Count));
        }

        public Task<T?> ExecuteStoredProcedureSingleAsync<T>(string procedureName, object? parameters = null, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<T>> ExecuteStoredProcedureListAsync<T>(string procedureName, object? parameters = null, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task<TResult> ExecuteStoredProcedureMultipleAsync<TResult>(string procedureName, Func<IMultipleResultReader, Task<TResult>> mapFunc, object? parameters = null, CancellationToken cancellationToken = default) => throw new NotSupportedException();
    }

    private static List<StudentDirectoryListItemDto> Universe(int count) =>
        Enumerable.Range(0, count).Select(i => new StudentDirectoryListItemDto
        {
            PartyId = Guid.NewGuid(),
            Code = $"S{i:D5}",
            FullName = $"Học viên {i:D5}",
            CompletenessScore = i * 100 / count,
            CompletenessLevel = i % 2 == 0 ? "Complete" : "Incomplete"
        }).ToList();

    private static StudentDirectoryReadService Service(ISpExecutor sp)
    {
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(Guid.NewGuid());
        return new StudentDirectoryReadService(sp, user.Object);
    }

    [Fact]
    public async Task CheckQuality_ExplicitIds_IncludesIdsBeyondFirstThousandRows()
    {
        var universe = Universe(3000);
        // Chọn 1.500 hồ sơ có CompletenessScore CAO nhất -> nằm ngoài 1.000 dòng đầu khi sort ASC.
        var selected = universe.OrderByDescending(x => x.CompletenessScore).Take(1500).Select(x => x.PartyId).ToList();
        var sp = new FakeDirectorySp(universe);

        var result = await Service(sp).CheckQualityAsync(new BulkQualityCheckRequest { PartyIds = selected });

        result.TotalChecked.Should().Be(1500);
        result.Items.Select(i => i.PartyId).ToHashSet().SetEquals(selected).Should().BeTrue();
        sp.Calls.Should().OnlyContain(c => c.ContainsKey("PartyIdsCsv") && c["PartyIdsCsv"] != null,
            "danh sách chọn tường minh phải được lọc tại SQL qua @PartyIdsCsv");
        sp.Calls.Count.Should().Be(2, "1.500 ID chia 2 lô x 1.000, mỗi lô một lần gọi SP");
    }

    [Fact]
    public async Task CheckQuality_ExplicitIds_DeduplicatesAndIgnoresEmpty()
    {
        var universe = Universe(50);
        var id = universe[10].PartyId;
        var sp = new FakeDirectorySp(universe);

        var result = await Service(sp).CheckQualityAsync(new BulkQualityCheckRequest { PartyIds = new() { id, id, Guid.Empty } });

        result.TotalChecked.Should().Be(1);
        result.Items.Single().PartyId.Should().Be(id);
        sp.Calls.Should().ContainSingle();
    }

    [Fact]
    public async Task CheckQuality_NoIdsAndNotFiltered_DoesNotCallSp()
    {
        var sp = new FakeDirectorySp(Universe(10));
        var result = await Service(sp).CheckQualityAsync(new BulkQualityCheckRequest());
        result.TotalChecked.Should().Be(0);
        sp.Calls.Should().BeEmpty();
    }
}
