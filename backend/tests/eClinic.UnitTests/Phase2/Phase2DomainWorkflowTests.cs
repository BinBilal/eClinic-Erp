using System.Text;
using eClinic.AuditLogging.Infrastructure;
using eClinic.AuditLogging.Infrastructure.Persistence;
using eClinic.FileManagement.Contracts;
using eClinic.FileManagement.Infrastructure;
using eClinic.FileManagement.Infrastructure.Persistence;
using eClinic.FinanceManagement.Contracts;
using eClinic.FinanceManagement.Infrastructure;
using eClinic.FinanceManagement.Infrastructure.Persistence;
using eClinic.InventoryManagement.Contracts;
using eClinic.InventoryManagement.Infrastructure;
using eClinic.InventoryManagement.Infrastructure.Persistence;
using eClinic.LaboratoryManagement.Application;
using eClinic.LaboratoryManagement.Contracts;
using eClinic.LaboratoryManagement.Infrastructure;
using eClinic.LaboratoryManagement.Infrastructure.Persistence;
using eClinic.PlatformAdministration.Application;
using eClinic.PlatformAdministration.Contracts;
using eClinic.PlatformAdministration.Infrastructure.Persistence;
using eClinic.PlatformAdministration.Infrastructure.Services;
using eClinic.PurchasingManagement.Application;
using eClinic.PurchasingManagement.Contracts;
using eClinic.PurchasingManagement.Infrastructure;
using eClinic.PurchasingManagement.Infrastructure.Persistence;
using eClinic.SalesManagement.Application;
using eClinic.SalesManagement.Contracts;
using eClinic.SalesManagement.Infrastructure;
using eClinic.SalesManagement.Infrastructure.Persistence;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Events;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using eClinic.SharedKernel.Tenancy;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace eClinic.UnitTests.Phase2;

public sealed class Phase2DomainWorkflowTests
{
    private sealed class RecordingAuditClient : IAuditEventClient
    {
        public List<AuditEventMessage> Events { get; } = [];
        public Task PublishAsync(AuditEventMessage message, CancellationToken ct = default)
        {
            Events.Add(message);
            return Task.CompletedTask;
        }
    }

    private sealed class RecordingNotificationClient : IInAppNotificationClient
    {
        public List<CreateInternalNotificationCommand> Sent { get; } = [];
        public Task SendAsync(CreateInternalNotificationCommand command, CancellationToken ct = default)
        {
            Sent.Add(command);
            return Task.CompletedTask;
        }
    }

    private sealed class FakeSalesInventoryClient : ISalesInventoryClient
    {
        public bool DeductCalled { get; private set; }
        public Task<Result> DeductFefoAsync(string referenceNumber, IReadOnlyList<SaleLineItemRequest> items, CancellationToken ct = default)
        {
            DeductCalled = true;
            return Task.FromResult(Result.Success());
        }
        public Task<Result> RestoreStockAsync(string referenceNumber, IReadOnlyList<SaleLineItemRequest> items, CancellationToken ct = default)
            => Task.FromResult(Result.Success());
    }

    private sealed class FakeSalesFinanceClient : ISalesFinanceClient
    {
        public decimal RecordedGrandTotal { get; private set; }
        public decimal RecordedPaymentTotal { get; private set; }
        public Task<Result> RecordSaleAsync(string invoiceNumber, string customerName, decimal grandTotal, decimal amountPaid, string paymentMethod, CancellationToken ct = default)
        {
            RecordedGrandTotal = grandTotal;
            return Task.FromResult(Result.Success());
        }
        public Task<Result> RecordCustomerPaymentAsync(string customerName, decimal amount, string paymentMethod, string referenceNumber, CancellationToken ct = default)
        {
            RecordedPaymentTotal += amount;
            return Task.FromResult(Result.Success());
        }
    }

    private sealed class FakeSalesCustomerClient : ISalesCustomerClient
    {
        public decimal RecordedCustomerPayment { get; private set; }
        public Task<Result> RecordCustomerSaleAsync(Guid customerId, string invoiceNumber, decimal grandTotal, decimal amountPaid, CancellationToken ct = default)
            => Task.FromResult(Result.Success());
        public Task<Result> RecordCustomerPaymentAsync(Guid customerId, decimal amount, string referenceNumber, string? notes, CancellationToken ct = default)
        {
            RecordedCustomerPayment += amount;
            return Task.FromResult(Result.Success());
        }
    }

    private sealed class FakeLabFileStorageClient : ILabFileStorageClient
    {
        public Guid StoredFileId { get; } = Guid.NewGuid();
        public Task<Result<(Guid FileId, string FileName)>> UploadLabReportPdfAsync(
            string requestNumber, string fileName, byte[] pdfBytes, CancellationToken ct = default)
        {
            Encoding.ASCII.GetString(pdfBytes).Should().StartWith("%PDF-1.4");
            return Task.FromResult(Result.Success((StoredFileId, fileName)));
        }
    }

    private sealed class FakePurchasingInventoryClient : IPurchasingInventoryClient
    {
        public string? ReceivedPo { get; private set; }
        public Task<Result> ReceivePurchasedStockAsync(string poNumber, IReadOnlyList<PurchaseOrderItemDto> items, CancellationToken ct = default)
        {
            ReceivedPo = poNumber;
            return Task.FromResult(Result.Success());
        }
    }

    private sealed class FakePurchasingFinanceClient : IPurchasingFinanceClient
    {
        public decimal RecordedPurchaseTotal { get; private set; }
        public Task<Result> RecordPurchaseAsync(string poNumber, string supplierName, decimal totalAmount, CancellationToken ct = default)
        {
            RecordedPurchaseTotal = totalAmount;
            return Task.FromResult(Result.Success());
        }
    }

    private sealed class FakeTenantProvisioningClient : ITenantProvisioningClient
    {
        public Guid CreatedTenantId { get; } = Guid.NewGuid();
        public Task<Result<(Guid TenantId, string TenantCode)>> CreateTenantAsync(
            string businessName, TenantType businessType, string ownerName, string contactEmail, string contactPhone,
            string city, string address, string registrationNumber, string licenseNumber, CancellationToken ct = default)
            => Task.FromResult(Result.Success((CreatedTenantId, "TEN-2026-0001")));

        public Task<Result> RegisterMembershipAsync(Guid tenantId, Guid userId, string email, string roleName, CancellationToken ct = default)
            => Task.FromResult(Result.Success());

        public Task<Result<(int ActivePharmacies, int ActivePharmaceuticals, int SuspendedTenants)>> GetTenantCountsAsync(CancellationToken ct = default)
            => Task.FromResult(Result.Success((1, 0, 0)));
    }

    private sealed class FakeIdentityProvisioningClient : IIdentityProvisioningClient
    {
        public Task<Result<Guid>> CreateTenantAdminAsync(
            string email, string fullName, string temporaryPassword, Guid tenantId, TenantType tenantType,
            string roleName, bool mustChangePassword, CancellationToken ct = default)
            => Task.FromResult(Result.Success(Guid.NewGuid()));
    }

    private sealed class SuperAdminContext : ITenantContext
    {
        public Guid? TenantId => null;
        public string TenantType => "Platform";
        public bool IsSuperAdmin => true;
        public bool IsAuthenticated => true;
        public bool HasTenant => false;
        public Guid EnsureTenantId() => throw new UnauthorizedAccessException();
    }

    [Fact]
    public async Task InventoryService_ShouldDeductEarliestNonExpiredBatchFirst_AndIgnoreExpired()
    {
        var tenantId = Guid.NewGuid();
        var ctx = new ScopedTenantContext(tenantId, "Pharmacy");
        var opts = new DbContextOptionsBuilder<InventoryManagementDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new InventoryManagementDbContext(opts, ctx);
        var notif = new RecordingNotificationClient();
        var service = new InventoryService(db, ctx, new RecordingAuditClient(), notif);

        var productId = Guid.NewGuid();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);

        // Expired batch (must NOT be deducted)
        await service.AddBatchAsync(new AddInventoryBatchRequest(productId, "Paracetamol", "B-EXP", today.AddDays(-5), 50, 10, 1m, "Shelf A", null));
        // Earlier valid batch
        await service.AddBatchAsync(new AddInventoryBatchRequest(productId, "Paracetamol", "B-EARLY", today.AddDays(30), 8, 10, 1m, "Shelf B", null));
        // Later valid batch
        await service.AddBatchAsync(new AddInventoryBatchRequest(productId, "Paracetamol", "B-LATE", today.AddDays(120), 20, 10, 1m, "Shelf C", null));

        var deduct = await service.DeductStockFefoAsync(new DeductStockBatchRequest(
            "INV-TEST-1",
            [new DeductStockItemRequest(productId, "Paracetamol", 19)]));

        deduct.IsSuccess.Should().BeTrue();
        var batches = await db.InventoryBatches.OrderBy(b => b.ExpiryDate).ToListAsync();
        batches.First(b => b.BatchNumber == "B-EXP").QuantityOnHand.Should().Be(50);
        batches.First(b => b.BatchNumber == "B-EARLY").QuantityOnHand.Should().Be(0);
        batches.First(b => b.BatchNumber == "B-LATE").QuantityOnHand.Should().Be(9);
        notif.Sent.Should().Contain(n => n.Title == "Low Stock Alert");
    }

    [Fact]
    public async Task SalesService_ShouldCalculateTotalsServerSide_AndTriggerFefoAndFinanceSync()
    {
        var tenantId = Guid.NewGuid();
        var ctx = new ScopedTenantContext(tenantId, "Pharmacy");
        var opts = new DbContextOptionsBuilder<SalesManagementDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new SalesManagementDbContext(opts, ctx);

        var invClient = new FakeSalesInventoryClient();
        var finClient = new FakeSalesFinanceClient();
        var custClient = new FakeSalesCustomerClient();
        var service = new SalesService(db, ctx, invClient, finClient, custClient, new RecordingAuditClient());

        var res = await service.CreateSaleAsync(new CreateSaleRequest(
            Guid.NewGuid(),
            "Fadumo Ali",
            "MobileMoney",
            15m,
            0m,
            "POS Sale",
            [new SaleLineItemRequest(Guid.NewGuid(), "Azithromycin 250mg", 3, 10m, 2m)]));

        res.IsSuccess.Should().BeTrue();
        res.Value.Subtotal.Should().Be(30m);
        res.Value.DiscountTotal.Should().Be(2m);
        res.Value.GrandTotal.Should().Be(28m);
        res.Value.AmountPaid.Should().Be(15m);
        res.Value.BalanceDue.Should().Be(13m);
        res.Value.PaymentStatus.Should().Be("Partial");
        invClient.DeductCalled.Should().BeTrue();
        finClient.RecordedGrandTotal.Should().Be(28m);

        var pay = await service.RecordPaymentAsync(res.Value.Id, new RecordSalePaymentRequest(13m, "Cash"));
        pay.IsSuccess.Should().BeTrue();
        pay.Value.PaymentStatus.Should().Be("Paid");
        pay.Value.BalanceDue.Should().Be(0m);
        finClient.RecordedPaymentTotal.Should().Be(13m);
        custClient.RecordedCustomerPayment.Should().Be(13m);
    }

    [Fact]
    public async Task FinanceService_ShouldComputeWeeklyMonthlyYearlyOverviewMetrics()
    {
        var tenantId = Guid.NewGuid();
        var ctx = new ScopedTenantContext(tenantId, "Pharmaceutical");
        var opts = new DbContextOptionsBuilder<FinanceManagementDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new FinanceManagementDbContext(opts, ctx);
        var service = new FinanceService(db, ctx);

        await service.RecordSaleAsync(new InternalSaleFinanceRequest("INV-1", "Al-Shifa", 500m, 400m, "BankTransfer"));
        await service.CreateExpenseAsync(new CreateExpenseRequest("Logistics", "Cold-chain transport", 120m, "Cash", DateOnly.FromDateTime(DateTime.UtcNow)));

        var weekly = await service.GetOverviewAsync("weekly");
        var monthly = await service.GetOverviewAsync("monthly");
        var yearly = await service.GetOverviewAsync("yearly");

        weekly.IsSuccess.Should().BeTrue();
        weekly.Value.TotalRevenue.Should().Be(500m);
        weekly.Value.TotalExpenses.Should().Be(120m);
        weekly.Value.NetProfit.Should().Be(380m);
        weekly.Value.Series.Should().HaveCount(7);
        monthly.Value.Series.Should().HaveCount(6);
        yearly.Value.Series.Should().HaveCount(12);
    }

    [Fact]
    public async Task LaboratoryService_ShouldCompleteWorkflowFromPatientToFileArchiveAndWhatsAppShare()
    {
        var tenantId = Guid.NewGuid();
        var ctx = new ScopedTenantContext(tenantId, "Pharmacy");
        var opts = new DbContextOptionsBuilder<LaboratoryManagementDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new LaboratoryManagementDbContext(opts, ctx);
        var fileClient = new FakeLabFileStorageClient();
        var service = new LaboratoryService(db, ctx, fileClient, new RecordingAuditClient());

        var patient = await service.CreatePatientAsync(new CreateLabPatientRequest("Mohamed Warsame", 34, "Male", "+252615112233", null));
        patient.IsSuccess.Should().BeTrue();

        var test = await service.RegisterTestAsync(new CreateLabTestRequest(patient.Value.Id, "Complete Blood Count", "Hematology", "Dr. Hassan"));
        test.IsSuccess.Should().BeTrue();
        test.Value.Status.Should().Be("Pending");

        var answered = await service.RecordResultsAsync(test.Value.Id, new RecordLabResultsRequest("Normal CBC", "WBC 6.4, Hb 14.1", "WBC 4.0-11.0", "Stable"));
        answered.IsSuccess.Should().BeTrue();
        answered.Value.Status.Should().Be("Answered");

        var report = await service.GenerateAndPreviewReportAsync(test.Value.Id);
        report.IsSuccess.Should().BeTrue();
        report.Value.PatientName.Should().Be("Mohamed Warsame");
        report.Value.ReportFileId.Should().Be(fileClient.StoredFileId);
        report.Value.ReportFileName.Should().EndWith(".pdf");

        var shared = await service.ShareViaWhatsAppAsync(test.Value.Id, new ShareLabReportWhatsAppRequest(null));
        shared.IsSuccess.Should().BeTrue();
        shared.Value.ReportFileId.Should().Be(fileClient.StoredFileId);
        shared.Value.WhatsAppDeliveryStatus.Should().Contain("Simulated");
    }

    [Fact]
    public async Task PurchasingService_ShouldCreateAndReceiveOrder_UpdatingPayableAndInventory()
    {
        var tenantId = Guid.NewGuid();
        var ctx = new ScopedTenantContext(tenantId, "Pharmacy");
        var opts = new DbContextOptionsBuilder<PurchasingManagementDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new PurchasingManagementDbContext(opts, ctx);

        var inv = new FakePurchasingInventoryClient();
        var fin = new FakePurchasingFinanceClient();
        var service = new PurchasingService(db, ctx, inv, fin, new RecordingAuditClient());

        var supplier = await service.CreateSupplierAsync(new CreateSupplierRequest("Benaadir Pharma", "Ahmed", "+252615445566", "sales@benaadir.so", "Mogadishu"));
        supplier.IsSuccess.Should().BeTrue();

        var po = await service.CreateOrderAsync(new CreatePurchaseOrderRequest(
            supplier.Value.Id,
            "Restock",
            [new PurchaseOrderItemRequest(Guid.NewGuid(), "Insulin", "INS-10", DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(12)), 10, 25m)]));
        po.IsSuccess.Should().BeTrue();

        var received = await service.ReceiveOrderAsync(po.Value.Id, new ReceiveGoodsRequest("Checked seal"));
        received.IsSuccess.Should().BeTrue();
        received.Value.GoodsReceived.Should().BeTrue();
        inv.ReceivedPo.Should().Be(po.Value.PoNumber);
        fin.RecordedPurchaseTotal.Should().Be(250m);
    }

    [Fact]
    public async Task PlatformApplicationService_ShouldSubmitApproveProvisionAndTrackStatus()
    {
        var opts = new DbContextOptionsBuilder<PlatformAdministrationDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new PlatformAdministrationDbContext(opts);
        var service = new PlatformApplicationService(
            db,
            new FakeTenantProvisioningClient(),
            new FakeIdentityProvisioningClient(),
            new RecordingAuditClient(),
            new RecordingNotificationClient());

        var submitted = await service.SubmitAsync(new SubmitBusinessApplicationRequest(
            "Hargeisa Central Pharmacy", TenantType.Pharmacy, "Asha Jama",
            "asha@hargeisa.so", "+252634112233", "Hargeisa", "26 June", "REG-99", "LIC-88"));
        submitted.IsSuccess.Should().BeTrue();

        var status = await service.GetPublicStatusAsync(submitted.Value.ReferenceNumber);
        status.IsSuccess.Should().BeTrue();
        status.Value.Status.Should().Be("Submitted");

        var approved = await service.ApproveAndProvisionAsync(submitted.Value.Id, Guid.NewGuid());
        approved.IsSuccess.Should().BeTrue();
        approved.Value.TenantCode.Should().Be("TEN-2026-0001");
        approved.Value.MustChangePasswordOnFirstLogin.Should().BeTrue();
        approved.Value.WhatsAppDispatchStatus.Should().Contain("Simulated");
    }

    [Fact]
    public async Task AuditService_ShouldRedactSecretsAndIsolateScope()
    {
        var tenantId = Guid.NewGuid();
        var ctx = new ScopedTenantContext(tenantId, "Pharmacy");
        var opts = new DbContextOptionsBuilder<AuditLoggingDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new AuditLoggingDbContext(opts, ctx);
        var service = new AuditService(db, ctx);

        var rec = await service.RecordInternalAsync(new AuditEventMessage(
            tenantId,
            "pharmacy",
            Guid.NewGuid(),
            "admin@alshifa.so",
            "PharmacyAdmin",
            "Identity",
            "PasswordReset",
            "User",
            "u-1",
            "Reset password=SuperSecret123 using Bearer eyJhbGciOiJIUzI1NiJ9.abc.def",
            DateTime.UtcNow));

        rec.IsSuccess.Should().BeTrue();
        rec.Value.Description.Should().NotContain("SuperSecret123");
        rec.Value.Description.Should().NotContain("eyJhbGciOiJIUzI1NiJ9");
        rec.Value.Description.Should().Contain("[REDACTED]");

        var recent = await service.GetRecentActionsAsync(5);
        recent.IsSuccess.Should().BeTrue();
        recent.Value.Should().ContainSingle();
    }

    [Fact]
    public async Task FileStorageService_ShouldEnforceAllowlistChecksumAndPathConfinement()
    {
        var tenantId = Guid.NewGuid();
        var ctx = new ScopedTenantContext(tenantId, "Pharmacy");
        var tempRoot = Path.Combine(Path.GetTempPath(), $"eclinic-file-test-{Guid.NewGuid():N}");
        Directory.CreateDirectory(tempRoot);

        try
        {
            var opts = new DbContextOptionsBuilder<FileManagementDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
            await using var db = new FileManagementDbContext(opts, ctx);
            var service = new FileStorageService(db, ctx, new FileStorageOptions { RootPath = tempRoot }, new RecordingAuditClient());

            // Reject executable upload
            await using var exeStream = new MemoryStream(Encoding.UTF8.GetBytes("MZ"));
            var badUpload = await service.UploadAsync(new FileUploadInput("malware.exe", "application/octet-stream", 2, exeStream, "general"));
            badUpload.IsFailure.Should().BeTrue();
            badUpload.Error.Code.Should().Be("files.unsupported_extension");

            // Block path traversal key resolution
            var traversalAct = () => service.ResolveConfinedPath("../../etc/passwd");
            traversalAct.Should().Throw<UnauthorizedAccessException>();

            // Valid PDF upload + download + delete
            var pdfBytes = Encoding.UTF8.GetBytes("%PDF-1.4 sample lab report");
            await using var pdfStream = new MemoryStream(pdfBytes);
            var uploaded = await service.UploadAsync(new FileUploadInput("../lab-report.pdf", "application/pdf", pdfBytes.Length, pdfStream, "lab_reports"));
            uploaded.IsSuccess.Should().BeTrue();
            uploaded.Value.OriginalFileName.Should().Be("lab-report.pdf");
            uploaded.Value.Sha256Checksum.Should().HaveLength(64);

            var downloaded = await service.DownloadAsync(uploaded.Value.Id);
            downloaded.IsSuccess.Should().BeTrue();
            await downloaded.Value.Content.DisposeAsync();

            var deleted = await service.DeleteAsync(uploaded.Value.Id);
            deleted.IsSuccess.Should().BeTrue();
            (await service.ListAsync(null, 1, 10)).Value.TotalCount.Should().Be(0);
        }
        finally
        {
            if (Directory.Exists(tempRoot))
                Directory.Delete(tempRoot, recursive: true);
        }
    }
}
