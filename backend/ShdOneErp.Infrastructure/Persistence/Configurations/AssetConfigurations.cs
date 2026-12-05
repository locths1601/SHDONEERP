using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Asset;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Organization;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public class AssetCategoryConfiguration : IEntityTypeConfiguration<AssetCategory>
{
    public void Configure(EntityTypeBuilder<AssetCategory> builder)
    {
        builder.ToTable("Ast_AssetCategories");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Code).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(150).IsRequired();
        builder.Property(x => x.AccountingClass).HasMaxLength(30).IsRequired();
        builder.Property(x => x.TrackingMode).HasMaxLength(30).IsRequired();
        builder.Property(x => x.CodePrefix).HasMaxLength(15).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);

        builder.HasOne<AssetCategory>().WithMany().HasForeignKey(x => x.ParentCategoryId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class AssetItemConfiguration : IEntityTypeConfiguration<AssetItem>
{
    public void Configure(EntityTypeBuilder<AssetItem> builder)
    {
        builder.ToTable("Ast_Assets");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.AssetCode).HasMaxLength(60).IsRequired();
        builder.Property(x => x.BarcodeValue).HasMaxLength(100).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(250).IsRequired();
        builder.Property(x => x.ModelName).HasMaxLength(200);
        builder.Property(x => x.Manufacturer).HasMaxLength(120);
        builder.Property(x => x.SerialNumber).HasMaxLength(120);
        builder.Property(x => x.TrackingMode).HasMaxLength(30).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(30).IsRequired();
        builder.Property(x => x.Condition).HasMaxLength(30).IsRequired();
        builder.Property(x => x.CurrentCustodianType).HasMaxLength(30);
        builder.Property(x => x.CurrentLocationText).HasMaxLength(200);
        builder.Property(x => x.PurchaseDate).HasColumnType("date");
        builder.Property(x => x.InServiceDate).HasColumnType("date");
        builder.Property(x => x.DueReturnDate).HasColumnType("date");
        builder.Property(x => x.WarrantyEndDate).HasColumnType("date");
        builder.Property(x => x.InvoiceNumber).HasMaxLength(100);
        builder.Property(x => x.OriginalCost).HasColumnType("decimal(18,2)");
        builder.Property(x => x.NetBookValue).HasColumnType("decimal(18,2)");
        builder.Property(x => x.Notes).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);

        builder.HasOne<LegalEntity>().WithMany().HasForeignKey(x => x.OwnerLegalEntityId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Branch>().WithMany().HasForeignKey(x => x.ManagingBranchId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<AssetCategory>().WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<AssetItem>().WithMany().HasForeignKey(x => x.ParentAssetId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Employee>().WithMany().HasForeignKey(x => x.CurrentCustodianEmployeeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<OrgUnit>().WithMany().HasForeignKey(x => x.CurrentOrgUnitId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class AssetAllocationConfiguration : IEntityTypeConfiguration<AssetAllocation>
{
    public void Configure(EntityTypeBuilder<AssetAllocation> builder)
    {
        builder.ToTable("Ast_AssetAllocations");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.CustodianType).HasMaxLength(30).IsRequired();
        builder.Property(x => x.LocationName).HasMaxLength(200);
        builder.Property(x => x.AllocationType).HasMaxLength(30).IsRequired();
        builder.Property(x => x.ExpectedReturnDate).HasColumnType("date");
        builder.Property(x => x.Status).HasMaxLength(30).IsRequired();
        builder.Property(x => x.ConfirmationStatus).HasMaxLength(30).IsRequired();
        builder.Property(x => x.DisputeReason).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);

        builder.HasOne<AssetItem>().WithMany().HasForeignKey(x => x.AssetId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<LegalEntity>().WithMany().HasForeignKey(x => x.LegalEntityId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Employee>().WithMany().HasForeignKey(x => x.CustodianEmployeeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<OrgUnit>().WithMany().HasForeignKey(x => x.CustodianOrgUnitId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<AssetRequest>().WithMany().HasForeignKey(x => x.RequestId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class AssetTransactionConfiguration : IEntityTypeConfiguration<AssetTransaction>
{
    public void Configure(EntityTypeBuilder<AssetTransaction> builder)
    {
        builder.ToTable("Ast_AssetTransactions");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.TransactionNo).HasMaxLength(60).IsRequired();
        builder.Property(x => x.TransactionType).HasMaxLength(30).IsRequired();
        builder.Property(x => x.FromCustodianType).HasMaxLength(30);
        builder.Property(x => x.ToCustodianType).HasMaxLength(30);
        builder.Property(x => x.ConditionBefore).HasMaxLength(30);
        builder.Property(x => x.ConditionAfter).HasMaxLength(30);
        builder.Property(x => x.ConfirmationStatus).HasMaxLength(30).IsRequired();
        builder.Property(x => x.ConfirmationNote).HasMaxLength(1000);
        builder.Property(x => x.CompensationAmount).HasColumnType("decimal(18,2)");
        builder.Property(x => x.Note).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);

        builder.HasOne<LegalEntity>().WithMany().HasForeignKey(x => x.LegalEntityId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<AssetItem>().WithMany().HasForeignKey(x => x.AssetId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<AssetAllocation>().WithMany().HasForeignKey(x => x.AllocationId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<AssetRequest>().WithMany().HasForeignKey(x => x.RequestId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class EmployeeAssetClearanceConfiguration : IEntityTypeConfiguration<EmployeeAssetClearance>
{
    public void Configure(EntityTypeBuilder<EmployeeAssetClearance> builder)
    {
        builder.ToTable("Ast_EmployeeAssetClearances");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.ClearanceStatus).HasMaxLength(30).IsRequired();
        builder.Property(x => x.ResolutionNote).HasMaxLength(1000);
        builder.Property(x => x.CompensationAmount).HasColumnType("decimal(18,2)");
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);

        builder.HasOne<LegalEntity>().WithMany().HasForeignKey(x => x.LegalEntityId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<OffboardingCase>().WithMany().HasForeignKey(x => x.OffboardingCaseId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<AssetAllocation>().WithMany().HasForeignKey(x => x.AllocationId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<AssetItem>().WithMany().HasForeignKey(x => x.AssetId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class AssetRequestConfiguration : IEntityTypeConfiguration<AssetRequest>
{
    public void Configure(EntityTypeBuilder<AssetRequest> builder)
    {
        builder.ToTable("Ast_AssetRequests");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RequestNo).HasMaxLength(60).IsRequired();
        builder.Property(x => x.RequestType).HasMaxLength(30).IsRequired();
        builder.Property(x => x.NeededByDate).HasColumnType("date");
        builder.Property(x => x.ReturnByDate).HasColumnType("date");
        builder.Property(x => x.Reason).HasMaxLength(1000).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(30).IsRequired();
        builder.Property(x => x.ApprovalNote).HasMaxLength(1000);
        builder.Property(x => x.RejectionReason).HasMaxLength(1000);
        builder.Property(x => x.CancelReason).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);

        builder.HasOne<LegalEntity>().WithMany().HasForeignKey(x => x.LegalEntityId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Branch>().WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Employee>().WithMany().HasForeignKey(x => x.RequesterEmployeeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Employee>().WithMany().HasForeignKey(x => x.TargetEmployeeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<OrgUnit>().WithMany().HasForeignKey(x => x.TargetOrgUnitId).OnDelete(DeleteBehavior.Restrict);
        builder.HasMany(x => x.Items).WithOne().HasForeignKey(i => i.RequestId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class AssetRequestItemConfiguration : IEntityTypeConfiguration<AssetRequestItem>
{
    public void Configure(EntityTypeBuilder<AssetRequestItem> builder)
    {
        builder.ToTable("Ast_AssetRequestItems");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.PreferredModelName).HasMaxLength(200);
        builder.Property(x => x.Notes).HasMaxLength(500);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);

        builder.HasOne<AssetCategory>().WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Restrict);
    }
}
