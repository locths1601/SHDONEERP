using Microsoft.EntityFrameworkCore;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public static class EOfficeModelBuilderExtensions
{
    private const string EOfficeEntityNamespace = "ShdOneErp.Domain.Entities.EOffice";

    /// <summary>
    /// Điểm vào duy nhất cho ánh xạ EF của Văn phòng số: áp mọi <see cref="IEntityTypeConfiguration{TEntity}"/> trong assembly này
    /// mà entity thuộc <c>ShdOneErp.Domain.Entities.EOffice</c>. Lane mới chỉ cần thêm file
    /// <c>Configurations/EOffice{Area}Configurations.cs</c> (lớp cấu hình phải có constructor public không tham số).
    /// </summary>
    public static ModelBuilder ApplyEOfficeConfigurations(this ModelBuilder modelBuilder)
        => modelBuilder.ApplyConfigurationsFromAssembly(typeof(EOfficeModelBuilderExtensions).Assembly, IsEOfficeConfiguration);

    private static bool IsEOfficeConfiguration(Type type)
        => type.GetInterfaces().Any(i => i.IsGenericType
            && i.GetGenericTypeDefinition() == typeof(IEntityTypeConfiguration<>)
            && IsEOfficeEntity(i.GenericTypeArguments[0]));

    private static bool IsEOfficeEntity(Type entity)
        => entity.Namespace == EOfficeEntityNamespace
           || entity.Namespace?.StartsWith(EOfficeEntityNamespace + ".", StringComparison.Ordinal) == true;
}
