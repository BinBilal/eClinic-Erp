using eClinic.AuditLogging.Domain.Entities;
using eClinic.AuditLogging.Infrastructure.Persistence;
using eClinic.FileManagement.Domain.Entities;
using eClinic.FileManagement.Infrastructure.Persistence;
using eClinic.Identity.Domain.Entities;
using eClinic.Identity.Infrastructure.Persistence;
using eClinic.NotificationManagement.Domain.Entities;
using eClinic.NotificationManagement.Infrastructure.Persistence;
using eClinic.ProductManagement.Domain.Entities;
using eClinic.ProductManagement.Infrastructure.Persistence;
using eClinic.ReportingManagement.Domain.Entities;
using eClinic.ReportingManagement.Infrastructure.Persistence;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Tenancy;
using eClinic.TenantManagement.Contracts;
using eClinic.TenantManagement.Infrastructure;
using eClinic.TenantManagement.Infrastructure.Persistence;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace eClinic.UnitTests.Tenancy;

public sealed class TenantIsolationTests
{
    private sealed class SuperAdminContext : ITenantContext
    {
        public Guid? TenantId => null;
        public string TenantType => "Platform";
        public bool IsSuperAdmin => true;
        public bool IsAuthenticated => true;
        public bool HasTenant => false;
        public Guid EnsureTenantId() => throw new UnauthorizedAccessException("SuperAdmin cannot assume a tenant context.");
    }

    [Fact]
    public async Task ValidateUserMembership_ShouldRejectUserFromDifferentTenant()
    {
        var options = new DbContextOptionsBuilder<TenantDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;

        await using var db = new TenantDbContext(options);
        var service = new TenantService(db);

        var pharmacyA = (await service.CreateAsync(new CreateTenantRequest(
            "Al-Shifa Pharmacy", TenantType.Pharmacy, "Dr. Hassan",
            "hassan@alshifa.so", "+252615001122", "Mogadishu", "Hodan", "REG-1", "LIC-1"))).Value;

        var pharmacyB = (await service.CreateAsync(new CreateTenantRequest(
            "Horseed Pharmacy", TenantType.Pharmacy, "Dr. Asha",
            "asha@horseed.so", "+252615009988", "Hargeisa", "Center", "REG-2", "LIC-2"))).Value;

        var userAId = Guid.NewGuid();
        await service.AddMembershipAsync(pharmacyA.Id, new AddTenantMemberRequest(
            userAId, "hassan@alshifa.so", "PharmacyAdmin", true));

        var validA = await service.ValidateUserMembershipAsync(pharmacyA.Id, userAId);
        validA.IsSuccess.Should().BeTrue();

        var crossTenantAttempt = await service.ValidateUserMembershipAsync(pharmacyB.Id, userAId);
        crossTenantAttempt.IsFailure.Should().BeTrue();
        crossTenantAttempt.Error.StatusCode.Should().Be(403);
    }

    [Fact]
    public async Task ProductManagementDbContext_ShouldBeFailClosed_ForNullContextAndSuperAdmin_AndIsolateTenants()
    {
        var dbName = Guid.NewGuid().ToString();
        var options = new DbContextOptionsBuilder<ProductManagementDbContext>()
            .UseInMemoryDatabase(dbName)
            .Options;

        var tenantA = Guid.NewGuid();
        var tenantB = Guid.NewGuid();

        await using (var dbA = new ProductManagementDbContext(options, new ScopedTenantContext(tenantA, "Pharmacy")))
        {
            dbA.Products.Add(new Product
            {
                TenantId = tenantB, // Attempting cross-tenant stamp should be overwritten by SaveChangesAsync
                Sku = "SKU-A-1",
                Name = "Amoxicillin 500mg",
                Category = "Antibiotics",
                Unit = "Box",
                CostPrice = 5m,
                SellingPrice = 8m
            });
            await dbA.SaveChangesAsync();
        }

        // Tenant A sees its stamped product
        await using (var dbARead = new ProductManagementDbContext(options, new ScopedTenantContext(tenantA, "Pharmacy")))
        {
            var products = await dbARead.Products.ToListAsync();
            products.Should().ContainSingle();
            products[0].TenantId.Should().Be(tenantA);
        }

        // Tenant B sees 0 products
        await using (var dbBRead = new ProductManagementDbContext(options, new ScopedTenantContext(tenantB, "Pharmaceutical")))
        {
            var products = await dbBRead.Products.ToListAsync();
            products.Should().BeEmpty();
        }

        // SuperAdmin sees 0 private tenant products and cannot save into private product tables
        await using (var dbSuper = new ProductManagementDbContext(options, new SuperAdminContext()))
        {
            (await dbSuper.Products.ToListAsync()).Should().BeEmpty();
            dbSuper.Products.Add(new Product { TenantId = tenantA, Sku = "BAD", Name = "Bad", Category = "X", Unit = "Box" });
            var act = () => dbSuper.SaveChangesAsync();
            await act.Should().ThrowAsync<UnauthorizedAccessException>();
        }

        // Missing/null ITenantContext sees 0 rows and fails closed on SaveChangesAsync
        await using (var dbNull = new ProductManagementDbContext(options, null))
        {
            (await dbNull.Products.ToListAsync()).Should().BeEmpty();
            dbNull.Products.Add(new Product { TenantId = tenantA, Sku = "BAD2", Name = "Bad2", Category = "X", Unit = "Box" });
            var act = () => dbNull.SaveChangesAsync();
            await act.Should().ThrowAsync<UnauthorizedAccessException>();
        }
    }

    [Fact]
    public async Task DualScopeDbContexts_ShouldIsolatePlatformAndTenantRecords_FailClosed()
    {
        var dbName = Guid.NewGuid().ToString();
        var tenantA = Guid.NewGuid();
        var tenantB = Guid.NewGuid();

        // NotificationManagement
        var notifOpts = new DbContextOptionsBuilder<NotificationManagementDbContext>().UseInMemoryDatabase($"{dbName}-notif").Options;
        await using (var seedNotif = new NotificationManagementDbContext(notifOpts, null))
        {
            seedNotif.InAppNotifications.AddRange(
                new InAppNotification { TenantId = null, Title = "Platform Alert", Message = "New application" },
                new InAppNotification { TenantId = tenantA, Title = "Tenant A Alert", Message = "Low stock A" },
                new InAppNotification { TenantId = tenantB, Title = "Tenant B Alert", Message = "Low stock B" });
            await seedNotif.SaveChangesAsync();
        }

        await using (var nullNotif = new NotificationManagementDbContext(notifOpts, null))
            (await nullNotif.InAppNotifications.ToListAsync()).Should().BeEmpty();
        await using (var superNotif = new NotificationManagementDbContext(notifOpts, new SuperAdminContext()))
            (await superNotif.InAppNotifications.Select(x => x.Title).ToListAsync()).Should().Equal("Platform Alert");
        await using (var aNotif = new NotificationManagementDbContext(notifOpts, new ScopedTenantContext(tenantA, "Pharmacy")))
            (await aNotif.InAppNotifications.Select(x => x.Title).ToListAsync()).Should().Equal("Tenant A Alert");

        // AuditLogging
        var auditOpts = new DbContextOptionsBuilder<AuditLoggingDbContext>().UseInMemoryDatabase($"{dbName}-audit").Options;
        await using (var seedAudit = new AuditLoggingDbContext(auditOpts, null))
        {
            seedAudit.AuditTrailEntries.AddRange(
                new AuditTrailEntry { TenantId = null, Scope = "super_admin", Module = "Platform", Action = "Approve", Resource = "App" },
                new AuditTrailEntry { TenantId = tenantA, Scope = "pharmacy", Module = "Sales", Action = "SaleCreated", Resource = "Invoice" },
                new AuditTrailEntry { TenantId = tenantB, Scope = "pharmaceutical", Module = "Purchasing", Action = "OrderReceived", Resource = "PO" });
            await seedAudit.SaveChangesAsync();
        }

        await using (var nullAudit = new AuditLoggingDbContext(auditOpts, null))
            (await nullAudit.AuditTrailEntries.ToListAsync()).Should().BeEmpty();
        await using (var superAudit = new AuditLoggingDbContext(auditOpts, new SuperAdminContext()))
            (await superAudit.AuditTrailEntries.Select(x => x.Module).ToListAsync()).Should().Equal("Platform");
        await using (var aAudit = new AuditLoggingDbContext(auditOpts, new ScopedTenantContext(tenantA, "Pharmacy")))
            (await aAudit.AuditTrailEntries.Select(x => x.Module).ToListAsync()).Should().Equal("Sales");

        // ReportingManagement & FileManagement
        var reportOpts = new DbContextOptionsBuilder<ReportingManagementDbContext>().UseInMemoryDatabase($"{dbName}-rep").Options;
        await using (var repSuper = new ReportingManagementDbContext(reportOpts, new SuperAdminContext()))
        {
            repSuper.ReportExecutionLogs.Add(new ReportExecutionLog { Scope = "super_admin", ReportCode = "PLATFORM_TENANTS", ReportTitle = "Tenants" });
            await repSuper.SaveChangesAsync();
        }
        await using (var repTenantA = new ReportingManagementDbContext(reportOpts, new ScopedTenantContext(tenantA, "Pharmacy")))
        {
            repTenantA.ReportExecutionLogs.Add(new ReportExecutionLog { Scope = "pharmacy", ReportCode = "PHARMACY_SALES", ReportTitle = "Sales" });
            await repTenantA.SaveChangesAsync();
            (await repTenantA.ReportExecutionLogs.Select(x => x.ReportCode).ToListAsync()).Should().Equal("PHARMACY_SALES");
        }
        await using (var repNull = new ReportingManagementDbContext(reportOpts, null))
            (await repNull.ReportExecutionLogs.ToListAsync()).Should().BeEmpty();

        var fileOpts = new DbContextOptionsBuilder<FileManagementDbContext>().UseInMemoryDatabase($"{dbName}-file").Options;
        await using (var fileTenantA = new FileManagementDbContext(fileOpts, new ScopedTenantContext(tenantA, "Pharmacy")))
        {
            fileTenantA.StoredFiles.Add(new StoredFileMetadata
            {
                Scope = "pharmacy",
                OriginalFileName = "lab.pdf",
                StorageKey = "a/1.pdf",
                Sha256Checksum = new string('a', 64),
                SizeBytes = 128
            });
            await fileTenantA.SaveChangesAsync();
        }
        await using (var fileSuper = new FileManagementDbContext(fileOpts, new SuperAdminContext()))
            (await fileSuper.StoredFiles.ToListAsync()).Should().BeEmpty();
    }

    [Fact]
    public async Task IdentityDbContext_ShouldIsolateAuthenticatedTenantUsersAndSessions()
    {
        var dbName = Guid.NewGuid().ToString();
        var opts = new DbContextOptionsBuilder<IdentityDbContext>().UseInMemoryDatabase(dbName).Options;
        var tenantA = Guid.NewGuid();
        var tenantB = Guid.NewGuid();

        await using (var seed = new IdentityDbContext(opts, null))
        {
            seed.Users.AddRange(
                new ApplicationUser { Id = Guid.NewGuid(), Email = "a@alshifa.so", UserName = "a@alshifa.so", TenantId = tenantA, TenantType = TenantType.Pharmacy },
                new ApplicationUser { Id = Guid.NewGuid(), Email = "b@horseed.so", UserName = "b@horseed.so", TenantId = tenantB, TenantType = TenantType.Pharmacy });
            await seed.SaveChangesAsync();
        }

        await using (var tenantADb = new IdentityDbContext(opts, new ScopedTenantContext(tenantA, "Pharmacy")))
        {
            var users = await tenantADb.Users.Select(u => u.Email).ToListAsync();
            users.Should().Equal("a@alshifa.so");
        }
    }
}
