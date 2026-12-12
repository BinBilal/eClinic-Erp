using System.Reflection;
using eClinic.AuditLogging.Domain.Entities;
using eClinic.CustomerManagement.Domain.Entities;
using eClinic.FileManagement.Domain.Entities;
using eClinic.FinanceManagement.Domain.Entities;
using eClinic.Identity.Domain.Entities;
using eClinic.InventoryManagement.Domain.Entities;
using eClinic.LaboratoryManagement.Domain.Entities;
using eClinic.NotificationManagement.Domain.Entities;
using eClinic.PharmaceuticalManagement.Domain.Entities;
using eClinic.PharmacyManagement.Domain.Entities;
using eClinic.PlatformAdministration.Domain.Entities;
using eClinic.ProductManagement.Domain.Entities;
using eClinic.PurchasingManagement.Domain.Entities;
using eClinic.ReportingManagement.Domain.Entities;
using eClinic.SalesManagement.Domain.Entities;
using eClinic.TenantManagement.Domain.Entities;
using FluentAssertions;
using NetArchTest.Rules;
using Xunit;

namespace eClinic.ArchitectureTests;

public sealed class CleanArchitectureBoundaryTests
{
    public static IEnumerable<object[]> ServiceDomains()
    {
        yield return [typeof(ApplicationUser).Assembly, "eClinic.Identity"];
        yield return [typeof(Tenant).Assembly, "eClinic.TenantManagement"];
        yield return [typeof(BusinessApplication).Assembly, "eClinic.PlatformAdministration"];
        yield return [typeof(PharmacyProfile).Assembly, "eClinic.PharmacyManagement"];
        yield return [typeof(PharmaceuticalProfile).Assembly, "eClinic.PharmaceuticalManagement"];
        yield return [typeof(Product).Assembly, "eClinic.ProductManagement"];
        yield return [typeof(InventoryBatch).Assembly, "eClinic.InventoryManagement"];
        yield return [typeof(SaleInvoice).Assembly, "eClinic.SalesManagement"];
        yield return [typeof(PurchaseOrder).Assembly, "eClinic.PurchasingManagement"];
        yield return [typeof(ExpenseRecord).Assembly, "eClinic.FinanceManagement"];
        yield return [typeof(Customer).Assembly, "eClinic.CustomerManagement"];
        yield return [typeof(LabPatient).Assembly, "eClinic.LaboratoryManagement"];
        yield return [typeof(InAppNotification).Assembly, "eClinic.NotificationManagement"];
        yield return [typeof(ReportExecutionLog).Assembly, "eClinic.ReportingManagement"];
        yield return [typeof(AuditTrailEntry).Assembly, "eClinic.AuditLogging"];
        yield return [typeof(StoredFileMetadata).Assembly, "eClinic.FileManagement"];
    }

    [Theory]
    [MemberData(nameof(ServiceDomains))]
    public void AllServiceDomains_ShouldNotDependOnInfrastructureApplicationOrApi(Assembly domainAssembly, string servicePrefix)
    {
        var result = Types.InAssembly(domainAssembly)
            .ShouldNot()
            .HaveDependencyOnAny(
                $"{servicePrefix}.Infrastructure",
                $"{servicePrefix}.Application",
                $"{servicePrefix}.Api",
                "Microsoft.EntityFrameworkCore")
            .GetResult();

        result.IsSuccessful.Should().BeTrue();
    }

    [Fact]
    public void IdentityService_ShouldNotDependOnTenantManagementDomain()
    {
        var result = Types.InAssembly(typeof(ApplicationUser).Assembly)
            .ShouldNot()
            .HaveDependencyOn("eClinic.TenantManagement.Domain")
            .GetResult();

        result.IsSuccessful.Should().BeTrue();
    }

    [Fact]
    public void PurchasingManagement_ShouldOwnSupplier_AndCustomerManagementShouldNotDuplicateIt()
    {
        typeof(Supplier).Assembly.Should().BeSameAs(typeof(PurchaseOrder).Assembly);
        typeof(Customer).Assembly.GetTypes().Select(t => t.Name).Should().NotContain("Supplier");
    }
}
