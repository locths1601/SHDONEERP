using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.Party;
using ShdOneErp.Domain.Entities.StudentDirectory;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

/// <summary>
/// Cấu hình EF Core cho module Danh bạ Học viên (STUDENT-DIR-01).
/// Ánh xạ đúng theo schema đã apply trong migration 20261104_0020 và 20261107_0025.
/// </summary>
public class StudentDirectoryConfigurations : IEntityTypeConfiguration<StudentProfile>
{
    public void Configure(EntityTypeBuilder<StudentProfile> builder)
    {
        builder.ToTable("Std_StudentProfiles");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.PartyId).IsRequired();
        builder.Property(x => x.AdditionalCertificates).HasMaxLength(4000);
        builder.Property(x => x.EmergencyContact1Name).HasMaxLength(400);
        builder.Property(x => x.EmergencyContact1Phone).HasMaxLength(100);
        builder.Property(x => x.EmergencyContact2Name).HasMaxLength(400);
        builder.Property(x => x.EmergencyContact2Phone).HasMaxLength(100);
        builder.Property(x => x.Notes).HasMaxLength(int.MaxValue);

        // Mở rộng thông tin Extension V3
        builder.Property(x => x.StudyAbroadAspiration).HasMaxLength(int.MaxValue);
        builder.Property(x => x.ExpectedDepartureMonth);
        builder.Property(x => x.EnrollmentDate).HasColumnType("date");
        builder.Property(x => x.TrainingStatusItemId);
        builder.Property(x => x.DossierMilestoneItemId);
        builder.Property(x => x.DossierMilestoneChangedAtUtc);
        builder.Property(x => x.HighSchoolAbsentDays);
        builder.Property(x => x.IntakeTermItemId);
        builder.Property(x => x.TargetSchoolItemId);
        builder.Property(x => x.VisaResult).HasMaxLength(20);
        builder.Property(x => x.VisaResultDate).HasColumnType("date");
        builder.Property(x => x.DepartureDate).HasColumnType("date");
        builder.Property(x => x.ProcessingStaffUserId);
        builder.Property(x => x.ProcessingStaffEmployeeId);
        builder.Property(x => x.SalesOwnerUserId);
        builder.Property(x => x.SalesOwnerEmployeeId);
        builder.Property(x => x.InternalNotes).HasMaxLength(int.MaxValue);
        builder.Property(x => x.GraduationYear);
        builder.Property(x => x.HighSchoolGpaGrade10).HasPrecision(4, 2);
        builder.Property(x => x.HighSchoolGpaGrade11).HasPrecision(4, 2);
        builder.Property(x => x.HighSchoolGpaGrade12).HasPrecision(4, 2);

        builder.Property(x => x.IsDeleted).IsRequired().HasDefaultValue(false);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.CreatedAtUtc).IsRequired();
        builder.Property(x => x.UpdatedAtUtc);
        builder.Property(x => x.CreatedByUserId);
        builder.Property(x => x.UpdatedByUserId);

        builder.HasIndex(x => x.PartyId).IsUnique().HasDatabaseName("UQ_Std_StudentProfiles_PartyId");
        builder.HasIndex(x => x.LegalEntityId).HasDatabaseName("IX_Std_StudentProfiles_LegalEntityId");
        builder.HasIndex(x => x.LastContactDate).HasDatabaseName("IX_Std_StudentProfiles_LastContactDate");
        builder.HasIndex(x => x.ProcessingStaffUserId).HasDatabaseName("IX_Std_StudentProfiles_ProcessingStaffUserId");
        builder.HasIndex(x => x.ProcessingStaffEmployeeId).HasDatabaseName("IX_Std_StudentProfiles_ProcessingStaffEmployeeId");
        builder.HasIndex(x => x.SalesOwnerUserId).HasDatabaseName("IX_Std_StudentProfiles_SalesOwnerUserId");
        builder.HasIndex(x => x.SalesOwnerEmployeeId).HasDatabaseName("IX_Std_StudentProfiles_SalesOwnerEmployeeId");

        builder.HasOne<Party>()
            .WithMany()
            .HasForeignKey(x => x.PartyId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<MasterDataItem>()
            .WithMany()
            .HasForeignKey(x => x.EducationLevelItemId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<MasterDataItem>()
            .WithMany()
            .HasForeignKey(x => x.DegreeItemId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<MasterDataItem>()
            .WithMany()
            .HasForeignKey(x => x.SchoolItemId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<MasterDataItem>()
            .WithMany()
            .HasForeignKey(x => x.EthnicityItemId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<MasterDataItem>()
            .WithMany()
            .HasForeignKey(x => x.MaritalStatusItemId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<LegalEntity>()
            .WithMany()
            .HasForeignKey(x => x.LegalEntityId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<BusinessUnit>()
            .WithMany()
            .HasForeignKey(x => x.BusinessUnitId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<Branch>()
            .WithMany()
            .HasForeignKey(x => x.BranchId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(x => x.ProcessingStaffUserId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<Employee>()
            .WithMany()
            .HasForeignKey(x => x.ProcessingStaffEmployeeId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(x => x.SalesOwnerUserId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<Employee>()
            .WithMany()
            .HasForeignKey(x => x.SalesOwnerEmployeeId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}

/// <summary>Cấu hình bảng địa chỉ học viên (thường trú / tạm trú).</summary>
public class StudentAddressConfiguration : IEntityTypeConfiguration<StudentAddress>
{
    public void Configure(EntityTypeBuilder<StudentAddress> builder)
    {
        builder.ToTable("Std_StudentAddresses");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.PartyId).IsRequired();
        builder.Property(x => x.AddressType)
            .HasConversion<string>()
            .HasMaxLength(40)
            .IsRequired();
        builder.Property(x => x.Detail).HasMaxLength(1000);
        builder.Property(x => x.IsDeleted).IsRequired().HasDefaultValue(false);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.CreatedAtUtc).IsRequired();
        builder.Property(x => x.UpdatedAtUtc);

        builder.HasIndex(x => new { x.PartyId, x.AddressType })
            .IsUnique()
            .HasDatabaseName("UQ_Std_StudentAddresses_Party_Type");
        builder.HasIndex(x => x.ProvinceUnitId).HasDatabaseName("IX_Std_StudentAddresses_ProvinceUnitId");
        builder.HasIndex(x => x.WardUnitId).HasDatabaseName("IX_Std_StudentAddresses_WardUnitId");

        builder.HasOne<Party>()
            .WithMany()
            .HasForeignKey(x => x.PartyId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<GeographyUnit>()
            .WithMany()
            .HasForeignKey(x => x.ProvinceUnitId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<GeographyUnitVersion>()
            .WithMany()
            .HasForeignKey(x => x.ProvinceUnitVersionId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<GeographyUnit>()
            .WithMany()
            .HasForeignKey(x => x.WardUnitId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<GeographyUnitVersion>()
            .WithMany()
            .HasForeignKey(x => x.WardUnitVersionId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}

/// <summary>Cấu hình bảng liên kết tài liệu với hồ sơ học viên.</summary>
public class StudentDocumentLinkConfiguration : IEntityTypeConfiguration<StudentDocumentLink>
{
    public void Configure(EntityTypeBuilder<StudentDocumentLink> builder)
    {
        builder.ToTable("Std_StudentDocuments");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.PartyId).IsRequired();
        builder.Property(x => x.DocumentId).IsRequired();
        builder.Property(x => x.DocumentCategory).HasMaxLength(100).IsRequired();
        builder.Property(x => x.LinkedByUserId).IsRequired();
        builder.Property(x => x.LinkedAtUtc).IsRequired();
        builder.Property(x => x.IsActive).IsRequired().HasDefaultValue(true);

        builder.HasIndex(x => new { x.PartyId, x.DocumentId })
            .IsUnique()
            .HasDatabaseName("UQ_Std_StudentDocuments_Party_Document");
        builder.HasIndex(x => x.DocumentId).HasDatabaseName("IX_Std_StudentDocuments_DocumentId");

        builder.HasOne<Party>()
            .WithMany()
            .HasForeignKey(x => x.PartyId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<Document>()
            .WithMany()
            .HasForeignKey(x => x.DocumentId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}

/// <summary>Cấu hình bảng kết quả học tập Đại học / Cao đẳng theo năm.</summary>
public class StudentAcademicResultConfiguration : IEntityTypeConfiguration<StudentAcademicResult>
{
    public void Configure(EntityTypeBuilder<StudentAcademicResult> builder)
    {
        builder.ToTable("Std_StudentAcademicResults");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.PartyId).IsRequired();
        builder.Property(x => x.EducationLevel).HasMaxLength(50).IsRequired();
        builder.Property(x => x.AcademicYear).IsRequired();
        builder.Property(x => x.Gpa).HasPrecision(4, 2).IsRequired();
        builder.Property(x => x.GradingScale).HasPrecision(4, 2).IsRequired().HasDefaultValue(10.0m);
        builder.Property(x => x.SchoolName).HasMaxLength(200);
        builder.Property(x => x.MajorName).HasMaxLength(200);
        builder.Property(x => x.IsDeleted).IsRequired().HasDefaultValue(false);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.CreatedAtUtc).IsRequired();
        builder.Property(x => x.UpdatedAtUtc);

        builder.HasIndex(x => x.PartyId).HasDatabaseName("IX_Std_StudentAcademicResults_PartyId");

        builder.HasOne<Party>()
            .WithMany()
            .HasForeignKey(x => x.PartyId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}

/// <summary>Cấu hình bảng thành viên gia đình học viên.</summary>
public class StudentFamilyMemberConfiguration : IEntityTypeConfiguration<StudentFamilyMember>
{
    public void Configure(EntityTypeBuilder<StudentFamilyMember> builder)
    {
        builder.ToTable("Std_StudentFamilyMembers");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.PartyId).IsRequired();
        builder.Property(x => x.FullName).HasMaxLength(200).IsRequired();
        builder.Property(x => x.RelationshipItemId).IsRequired();
        builder.Property(x => x.DateOfBirth);
        builder.Property(x => x.Occupation).HasMaxLength(200);
        builder.Property(x => x.PhoneNumber).HasMaxLength(50);
        builder.Property(x => x.Notes).HasMaxLength(500);
        builder.Property(x => x.IsDeleted).IsRequired().HasDefaultValue(false);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.CreatedAtUtc).IsRequired();
        builder.Property(x => x.UpdatedAtUtc);

        builder.HasIndex(x => x.PartyId).HasDatabaseName("IX_Std_StudentFamilyMembers_PartyId");
        builder.HasIndex(x => x.RelationshipItemId).HasDatabaseName("IX_Std_StudentFamilyMembers_RelationshipItemId");

        builder.HasOne<Party>()
            .WithMany()
            .HasForeignKey(x => x.PartyId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<MasterDataItem>()
            .WithMany()
            .HasForeignKey(x => x.RelationshipItemId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}

/// <summary>Cấu hình bảng thu nhập gia đình theo giai đoạn.</summary>
public class StudentFamilyIncomePeriodConfiguration : IEntityTypeConfiguration<StudentFamilyIncomePeriod>
{
    public void Configure(EntityTypeBuilder<StudentFamilyIncomePeriod> builder)
    {
        builder.ToTable("Std_StudentFamilyIncomePeriods");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.PartyId).IsRequired();
        builder.Property(x => x.IncomeYear).IsRequired();
        builder.Property(x => x.PeriodFromMonth).IsRequired();
        builder.Property(x => x.PeriodToMonth).IsRequired();
        builder.Property(x => x.TotalIncome).HasPrecision(18, 2).IsRequired();
        builder.Property(x => x.CurrencyCode).HasMaxLength(10).IsRequired().HasDefaultValue("VND");
        builder.Property(x => x.IsDeleted).IsRequired().HasDefaultValue(false);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.CreatedAtUtc).IsRequired();
        builder.Property(x => x.UpdatedAtUtc);

        builder.HasIndex(x => x.PartyId).HasDatabaseName("IX_Std_StudentFamilyIncomePeriods_PartyId");

        builder.HasOne<Party>()
            .WithMany()
            .HasForeignKey(x => x.PartyId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}

/// <summary>Cấu hình bảng Saved Views cá nhân của không gian làm việc.</summary>
public class UserWorkspaceViewConfiguration : IEntityTypeConfiguration<UserWorkspaceView>
{
    public void Configure(EntityTypeBuilder<UserWorkspaceView> builder)
    {
        builder.ToTable("Std_UserWorkspaceViews");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.UserId).IsRequired();
        builder.Property(x => x.WorkspaceKey).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(150).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.Icon).HasMaxLength(50);
        builder.Property(x => x.IsDefault).IsRequired().HasDefaultValue(false);
        builder.Property(x => x.IsPinned).IsRequired().HasDefaultValue(true);
        builder.Property(x => x.ConfigJson).HasMaxLength(int.MaxValue).IsRequired();
        builder.Property(x => x.DisplayOrder).IsRequired().HasDefaultValue(0);
        builder.Property(x => x.IsDeleted).IsRequired().HasDefaultValue(false);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.CreatedAtUtc).IsRequired();
        builder.Property(x => x.UpdatedAtUtc);

        builder.HasIndex(x => new { x.UserId, x.WorkspaceKey, x.IsDeleted })
            .HasDatabaseName("IX_Std_UserWorkspaceViews_UserWorkspace");

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}

public class StudentDossierMilestoneHistoryConfiguration : IEntityTypeConfiguration<StudentDossierMilestoneHistory>
{
    public void Configure(EntityTypeBuilder<StudentDossierMilestoneHistory> builder)
    {
        builder.ToTable("Std_StudentDossierMilestoneHistory");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Note).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
    }
}
