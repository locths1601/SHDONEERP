using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;
using ShdOneErp.Application.Modules.StudentDirectory.Services;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Regression test cho lỗi scope của batch Danh bạ học viên (STUDENT-DIR-01).
///
/// Lỗi gốc: `BatchCreateAsync` kiểm tra quyền theo pháp nhân của DÒNG ĐẦU TIÊN
/// (`request.Rows.First().LegalEntityId`). Client có thể gửi dòng đầu thuộc pháp nhân
/// được cấp quyền và các dòng sau thuộc pháp nhân KHÔNG được cấp quyền =&gt; ghi dữ liệu
/// vượt phạm vi (vi phạm BR09 và Rule 50 "không cho phép truy cập chéo pháp nhân").
///
/// Hành vi đúng: scope phải được kiểm tra theo TỪNG DÒNG; dòng ngoài phạm vi bị đánh dấu
/// lỗi riêng (UNAUTHORIZED_SCOPE) và không ghi dữ liệu, các dòng hợp lệ vẫn được xử lý
/// (partial success BR12/BR13).
/// </summary>
public class StudentDirectoryBatchScopeTests
{
    private static readonly Guid UserId = Guid.Parse("11111111-2222-3333-4444-555555555555");

    private static ShdOneErpDbContext CreateInMemoryDbContext()
    {
        var options = new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(databaseName: Guid.NewGuid().ToString())
            .Options;

        return new ShdOneErpDbContext(options);
    }

    private static Mock<ICurrentUser> BuildCurrentUser(Guid allowedLegalEntityId)
    {
        var mock = new Mock<ICurrentUser>();
        mock.SetupGet(c => c.UserId).Returns(UserId);
        mock.SetupGet(c => c.Username).Returns("e2e.student");
        mock.SetupGet(c => c.IsAuthenticated).Returns(true);
        mock.SetupGet(c => c.IsAdmin).Returns(false);
        mock.SetupGet(c => c.Permissions).Returns(new List<string> { "student.directory.manage" });
        mock.SetupGet(c => c.AllowedLegalEntityIds).Returns(new List<Guid> { allowedLegalEntityId });
        return mock;
    }

    /// <summary>
    /// Chỉ pháp nhân được truyền vào <c>allowedLegalEntityId</c> nằm trong phạm vi quyền.
    /// Mọi pháp nhân khác (kể cả null) bị từ chối => fail-closed.
    /// </summary>
    private static Mock<IPermissionResolver> BuildPermissionResolver(Guid allowedLegalEntityId)
    {
        var mock = new Mock<IPermissionResolver>();

        mock.Setup(r => r.HasGlobalPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(false);

        // Chỉ pháp nhân được cấp quyền mới trả true; MỌI pháp nhân khác (kể cả null) trả false.
        mock.Setup(r => r.HasPermissionAsync(
                It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(),
                It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .Returns((Guid _, string _, Guid? legalEntityId, Guid? _, Guid? _, CancellationToken _) =>
                Task.FromResult(legalEntityId.HasValue && legalEntityId.Value == allowedLegalEntityId));

        return mock;
    }

    private static StudentDirectoryWriteService BuildService(
        ShdOneErpDbContext context,
        Mock<IPermissionResolver> permissionMock,
        Guid allowedLegalEntityId)
    {
        return new StudentDirectoryWriteService(
            context,
            BuildCurrentUser(allowedLegalEntityId).Object,
            permissionMock.Object,
            new Mock<IDocumentStorageService>().Object,
            new Mock<IStudentDirectoryUploadOptions>().Object);
    }

    private static StudentBatchRowRequest Row(int rowIndex, Guid legalEntityId, string phone) => new()
    {
        RowIndex = rowIndex,
        FirstName = "Nguyen",
        LastName = "Van A",
        DateOfBirth = "2000-01-15",
        Gender = "Male",
        Nationality = "Việt Nam",
        PhoneNumber = phone,
        Email = $"{phone}@example.vn",
        IdentificationType = "CitizenId",
        IdentificationNumber = $"079095{rowIndex:D8}",
        LegalEntityId = legalEntityId,
        Notes = $"scope test row {rowIndex}"
    };

    private static async Task<Guid> SeedAllowedLegalEntityAsync(ShdOneErpDbContext context)
    {
        var legalEntity = new LegalEntity("SHD_CORP", "Cong ty SHD Corp");
        context.LegalEntities.Add(legalEntity);
        await context.SaveChangesAsync();
        return legalEntity.Id;
    }

    [Fact]
    public async Task BatchCreate_RowOutsideScope_IsRejectedWhileRowInsideScopeSucceeds()
    {
        using var context = CreateInMemoryDbContext();
        var allowedLegalEntityId = await SeedAllowedLegalEntityAsync(context);
        var deniedLegalEntityId = Guid.NewGuid();

        var service = BuildService(context, BuildPermissionResolver(allowedLegalEntityId), allowedLegalEntityId);

        // Dòng 0 hợp lệ (trong phạm vi), dòng 1 nằm ngoài phạm vi.
        var request = new StudentBatchRequest
        {
            IdempotencyKey = $"scope-{Guid.NewGuid()}",
            Rows = new List<StudentBatchRowRequest>
            {
                Row(0, allowedLegalEntityId, "0900000001"),
                Row(1, deniedLegalEntityId, "0900000002")
            }
        };

        var result = await service.BatchCreateAsync(request, CancellationToken.None);

        result.Success.Should().BeTrue(because: "lỗi scope ở tầng dòng không được làm hỏng cả batch");

        var data = result.Data!;
        data.Total.Should().Be(2);
        data.Succeeded.Should().Be(1,
            $"rows={string.Join(" | ", data.Results.Select(r => $"[{r.RowIndex}] {r.ErrorCode}:{r.Message}"))}");
        data.Failed.Should().Be(1);

        data.Results.Should().HaveCount(2);

        var allowedRow = data.Results.Single(r => r.RowIndex == 0);
        allowedRow.Success.Should().BeTrue(
            $"dòng trong phạm vi phải tạo được. errorCode={allowedRow.ErrorCode} message={allowedRow.Message}");
        allowedRow.PartyId.Should().NotBeNull();

        var deniedRow = data.Results.Single(r => r.RowIndex == 1);
        deniedRow.Success.Should().BeFalse();
        deniedRow.PartyId.Should().BeNull();
        deniedRow.ErrorCode.Should().Be("UNAUTHORIZED_SCOPE");
    }

    [Fact]
    public async Task BatchCreate_AllRowsOutsideScope_FailsEveryRowAndCreatesNothing()
    {
        using var context = CreateInMemoryDbContext();
        var allowedLegalEntityId = await SeedAllowedLegalEntityAsync(context);
        var deniedLegalEntityId = Guid.NewGuid();

        var service = BuildService(context, BuildPermissionResolver(allowedLegalEntityId), allowedLegalEntityId);

        var request = new StudentBatchRequest
        {
            IdempotencyKey = $"scope-{Guid.NewGuid()}",
            Rows = new List<StudentBatchRowRequest>
            {
                Row(0, deniedLegalEntityId, "0900000011"),
                Row(1, deniedLegalEntityId, "0900000012")
            }
        };

        var result = await service.BatchCreateAsync(request, CancellationToken.None);

        result.Success.Should().BeTrue();
        result.Data!.Succeeded.Should().Be(0);
        result.Data!.Failed.Should().Be(2);
        result.Data!.Results.Should().OnlyContain(r => r.ErrorCode == "UNAUTHORIZED_SCOPE");

        // Không được ghi bất kỳ hồ sơ nào vào DB.
        (await context.StudentProfiles.ToListAsync()).Should().BeEmpty();
    }

    [Fact]
    public async Task BatchCreate_OneRowWithInvalidReference_OnlyFailsThatRow()
    {
        using var context = CreateInMemoryDbContext();
        var allowedLegalEntityId = await SeedAllowedLegalEntityAsync(context);

        var service = BuildService(context, BuildPermissionResolver(allowedLegalEntityId), allowedLegalEntityId);

        // Dòng 1 dùng businessUnitId không tồn tại => phải báo lỗi tham chiếu ở tầng dòng,
        // không được làm hỏng dòng 0 và không được trả 500.
        var invalidRow = Row(1, allowedLegalEntityId, "0900000022");
        invalidRow.BusinessUnitId = Guid.NewGuid();

        var request = new StudentBatchRequest
        {
            IdempotencyKey = $"scope-{Guid.NewGuid()}",
            Rows = new List<StudentBatchRowRequest>
            {
                Row(0, allowedLegalEntityId, "0900000021"),
                invalidRow
            }
        };

        var result = await service.BatchCreateAsync(request, CancellationToken.None);

        result.Success.Should().BeTrue();
        result.Data!.Succeeded.Should().Be(1,
            $"rows={string.Join(" | ", result.Data!.Results.Select(r => $"[{r.RowIndex}] {r.ErrorCode}:{r.Message}"))}");
        result.Data!.Failed.Should().Be(1);

        var failedRow = result.Data!.Results.Single(r => r.RowIndex == 1);
        failedRow.Success.Should().BeFalse();
        failedRow.ErrorCode.Should().Be("INVALID_REFERENCE_DATA");
        failedRow.FieldErrors.Should().Contain(f => f.Field == "businessUnitId");
    }
}
