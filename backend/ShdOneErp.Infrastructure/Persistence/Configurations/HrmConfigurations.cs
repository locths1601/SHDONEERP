using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Hrm;
using PartyEntity = ShdOneErp.Domain.Entities.Party.Party;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public class EmployeeConfiguration : IEntityTypeConfiguration<Employee>
{
    public void Configure(EntityTypeBuilder<Employee> builder)
    {
        builder.ToTable("Hrm_Employees");

        builder.HasKey(e => e.Id);

        builder.Property(e => e.WorkEmail).HasMaxLength(100);
        builder.Property(e => e.WorkPhone).HasMaxLength(20);
        // Khóa ngoại có sẵn ở DB (FK_Hrm_Employees_User): khai báo để EF chèn Identity_Users trước khi gắn UserId
        // trong cùng một SaveChanges (tạo tài khoản + gắn hồ sơ, tạo hàng loạt).
        builder.HasOne<ShdOneErp.Domain.Entities.Identity.User>().WithMany().HasForeignKey(e => e.UserId)
            .HasConstraintName("FK_Hrm_Employees_User").OnDelete(DeleteBehavior.Restrict);
        builder.Property(e => e.EmployeeCode)
            .IsRequired()
            .HasMaxLength(50);

        builder.HasIndex(e => e.EmployeeCode)
            .IsUnique()
            .HasFilter("[IsDeleted] = 0");

        builder.Property(e => e.Department)
            .IsRequired()
            .HasMaxLength(100);

        builder.Property(e => e.PositionId);

        builder.Property(e => e.JobTitle)
            .IsRequired()
            .HasMaxLength(100);

        builder.Property(e => e.JobGradeId);

        builder.Property(e => e.EmployeeRoleType)
            .IsRequired()
            .HasMaxLength(50);

        builder.Property(e => e.EmploymentType)
            .IsRequired()
            .HasMaxLength(50);

        builder.Property(e => e.Status)
            .IsRequired()
            .HasMaxLength(30);

        builder.Property(e => e.Notes)
            .HasMaxLength(1000);

        builder.Property(e => e.TaxCode).HasMaxLength(20);
        builder.Property(e => e.SocialInsuranceNumber).HasMaxLength(20);
        builder.Property(e => e.BankName).HasMaxLength(200);
        builder.Property(e => e.BankAccountNumber).HasMaxLength(50);
        builder.Property(e => e.BankAccountHolder).HasMaxLength(200);

        builder.Property(e => e.RowVersion)
            .IsRowVersion();

        builder.HasQueryFilter(e => !e.IsDeleted);

        // Khai báo quan hệ với Party (FK_Hrm_Employees_Party) để EF chèn Party trước hồ sơ khi lưu gộp một lần
        // (tiếp nhận trọn gói). Thiếu khai báo này EF có thể sắp lệnh INSERT sai thứ tự và vi phạm khóa ngoại.
        builder.HasOne<PartyEntity>()
            .WithMany()
            .HasForeignKey(e => e.PartyId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasMany(e => e.Employments)
            .WithOne()
            .HasForeignKey(x => x.EmployeeId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasMany(e => e.Addresses)
            .WithOne()
            .HasForeignKey(x => x.EmployeeId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasMany(e => e.Events)
            .WithOne()
            .HasForeignKey(x => x.EmployeeId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}

public class EmploymentConfiguration : IEntityTypeConfiguration<Employment>
{
    public void Configure(EntityTypeBuilder<Employment> builder)
    {
        builder.ToTable("Hrm_Employments");
        builder.HasKey(e => e.Id);

        builder.Property(e => e.EmploymentCode).HasMaxLength(50);
        builder.Property(e => e.EmploymentType).IsRequired().HasMaxLength(50);
        builder.Property(e => e.Status).IsRequired().HasMaxLength(30);
        builder.Property(e => e.TerminationReason).HasMaxLength(500);
        builder.Property(e => e.RowVersion).IsRowVersion();

        builder.HasMany(e => e.Assignments)
            .WithOne()
            .HasForeignKey(a => a.EmploymentId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasMany(e => e.Contracts)
            .WithOne()
            .HasForeignKey(c => c.EmploymentId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasMany(e => e.CompensationPackages)
            .WithOne()
            .HasForeignKey(p => p.EmploymentId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasMany(e => e.KpiCommitments)
            .WithOne()
            .HasForeignKey(k => k.EmploymentId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public class WorkAssignmentConfiguration : IEntityTypeConfiguration<WorkAssignment>
{
    public void Configure(EntityTypeBuilder<WorkAssignment> builder)
    {
        builder.ToTable("Hrm_WorkAssignments");
        builder.HasKey(w => w.Id);

        builder.Property(w => w.OrgUnitId);
        builder.Property(w => w.DepartmentName).IsRequired().HasMaxLength(100);
        builder.Property(w => w.TeamName).HasMaxLength(100);
        builder.Property(w => w.PositionId);
        builder.Property(w => w.PositionTitle).IsRequired().HasMaxLength(100);
        builder.Property(w => w.JobGradeId);
        builder.Property(w => w.JobGrade).HasMaxLength(50);
        builder.Property(w => w.ChangeReason).HasMaxLength(200);
        builder.Property(w => w.RowVersion).IsRowVersion();

        // Danh mục S3 (migration 0047) — khai báo FK để EF sắp đúng thứ tự INSERT khi lưu gộp
        builder.HasOne<ShdOneErp.Domain.Entities.Hrm.Setup.OrgUnitPosition>().WithMany().HasForeignKey(w => w.OrgUnitPositionId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<ShdOneErp.Domain.Entities.Hrm.Setup.Job>().WithMany().HasForeignKey(w => w.JobId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<ShdOneErp.Domain.Entities.Hrm.Setup.Grade>().WithMany().HasForeignKey(w => w.GradeId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class EmploymentContractConfiguration : IEntityTypeConfiguration<EmploymentContract>
{
    public void Configure(EntityTypeBuilder<EmploymentContract> builder)
    {
        builder.ToTable("Hrm_EmploymentContracts");
        builder.HasKey(c => c.Id);

        builder.Property(c => c.ContractNumber).IsRequired().HasMaxLength(100);
        builder.Property(c => c.ContractType).IsRequired().HasMaxLength(50);
        builder.Property(c => c.SignerRepresentativeName).HasMaxLength(150);
        builder.Property(c => c.Status).IsRequired().HasMaxLength(30);
        builder.Property(c => c.Notes).HasMaxLength(1000);
        builder.Property(c => c.RowVersion).IsRowVersion();

        builder.HasMany(c => c.Amendments)
            .WithOne()
            .HasForeignKey(a => a.ContractId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public class ContractAmendmentConfiguration : IEntityTypeConfiguration<ContractAmendment>
{
    public void Configure(EntityTypeBuilder<ContractAmendment> builder)
    {
        builder.ToTable("Hrm_ContractAmendments");
        builder.HasKey(a => a.Id);
        // Id do domain sinh sẵn; phụ lục được thêm qua navigation của hợp đồng nên EF phải coi là bản ghi mới (Added),
        // không phải bản ghi có sẵn cần UPDATE (gây DbUpdateConcurrencyException khi thêm phụ lục).
        builder.Property(a => a.Id).ValueGeneratedNever();

        builder.Property(a => a.AmendmentNumber).IsRequired().HasMaxLength(100);
        builder.Property(a => a.ContentSummary).IsRequired().HasMaxLength(1000);
        builder.Property(a => a.Status).IsRequired().HasMaxLength(30);
        builder.Property(a => a.RowVersion).IsRowVersion();
        builder.HasOne<ShdOneErp.Domain.Entities.Hrm.Setup.ContractAmendmentType>().WithMany().HasForeignKey(a => a.AmendmentTypeId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class CompensationPackageConfiguration : IEntityTypeConfiguration<CompensationPackage>
{
    public void Configure(EntityTypeBuilder<CompensationPackage> builder)
    {
        builder.ToTable("Hrm_CompensationPackages");
        builder.HasKey(p => p.Id);

        builder.Property(p => p.PackageName).IsRequired().HasMaxLength(150);
        builder.Property(p => p.Currency).IsRequired().HasMaxLength(10);
        builder.Property(p => p.Status).IsRequired().HasMaxLength(30);
        builder.Property(p => p.ChangeReason).HasMaxLength(500);
        builder.Property(p => p.InsuranceSalary).HasPrecision(18, 2);
        builder.Property(p => p.InsuranceSalaryReason).HasMaxLength(500);
        builder.Property(p => p.RowVersion).IsRowVersion();
        // Khai báo quan hệ tới văn bản nguồn để EF chèn HĐ / phụ lục trước gói lương khi lưu cùng một lần.
        builder.HasOne<EmploymentContract>().WithMany().HasForeignKey(p => p.SourceContractId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<ContractAmendment>().WithMany().HasForeignKey(p => p.SourceAmendmentId).OnDelete(DeleteBehavior.Restrict);

        builder.HasMany(p => p.Components)
            .WithOne()
            .HasForeignKey(c => c.PackageId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public class CompensationComponentConfiguration : IEntityTypeConfiguration<CompensationComponent>
{
    public void Configure(EntityTypeBuilder<CompensationComponent> builder)
    {
        builder.ToTable("Hrm_CompensationComponents");
        builder.HasKey(c => c.Id);

        builder.Property(c => c.ComponentType).IsRequired().HasMaxLength(50);
        builder.Property(c => c.ComponentName).IsRequired().HasMaxLength(100);
        builder.Property(c => c.Amount).HasPrecision(18, 2);
        builder.Property(c => c.Frequency).IsRequired().HasMaxLength(30);
        builder.Property(c => c.Notes).HasMaxLength(500);
        builder.Property(c => c.CalculationMethod).IsRequired().HasMaxLength(20);
        builder.Property(c => c.Percent).HasPrecision(9, 4);
        builder.HasOne<ShdOneErp.Domain.Entities.Hrm.Setup.PayComponentType>().WithMany().HasForeignKey(c => c.PayComponentTypeId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class EmployeeAddressConfiguration : IEntityTypeConfiguration<EmployeeAddress>
{
    public void Configure(EntityTypeBuilder<EmployeeAddress> builder)
    {
        builder.ToTable("Hrm_EmployeeAddresses");
        builder.HasKey(a => a.Id);

        builder.Property(a => a.AddressType).IsRequired().HasMaxLength(30);
        builder.Property(a => a.AddressLine).IsRequired().HasMaxLength(300);
        builder.Property(a => a.ContactPersonName).HasMaxLength(150);
        builder.Property(a => a.ContactPhoneNumber).HasMaxLength(50);
        builder.Property(a => a.Relationship).HasMaxLength(50);
    }
}

public class EmploymentEventConfiguration : IEntityTypeConfiguration<EmploymentEvent>
{
    public void Configure(EntityTypeBuilder<EmploymentEvent> builder)
    {
        builder.ToTable("Hrm_EmploymentEvents");
        builder.HasKey(e => e.Id);

        builder.Property(e => e.EventCode).IsRequired().HasMaxLength(50);
        builder.Property(e => e.DecisionNumber).HasMaxLength(100);
        builder.Property(e => e.Reason).HasMaxLength(500);

        // FK_Hrm_EmpEvents_Employment: khai báo để EF chèn quan hệ lao động trước dòng sổ cái khi lưu gộp một lần.
        builder.HasOne<Employment>()
            .WithMany()
            .HasForeignKey(e => e.EmploymentId)
            .IsRequired(false)
            .OnDelete(DeleteBehavior.Restrict);
    }
}

public class KpiCommitmentConfiguration : IEntityTypeConfiguration<KpiCommitment>
{
    public void Configure(EntityTypeBuilder<KpiCommitment> builder)
    {
        builder.ToTable("Hrm_KpiCommitments");
        builder.HasKey(k => k.Id);

        builder.Property(k => k.Period).IsRequired().HasMaxLength(50);
        builder.Property(k => k.TargetMetric).IsRequired().HasMaxLength(100);
        builder.Property(k => k.TargetValue).HasPrecision(18, 2);
        builder.Property(k => k.ActualValue).HasPrecision(18, 2);
        builder.Property(k => k.Weight).HasPrecision(5, 2);
        builder.Property(k => k.Status).IsRequired().HasMaxLength(30);
        builder.Property(k => k.Notes).HasMaxLength(500);
        builder.Ignore(k => k.RowVersion);
    }
}
