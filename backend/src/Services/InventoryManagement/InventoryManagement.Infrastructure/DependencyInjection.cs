using eClinic.InventoryManagement.Application;
using eClinic.InventoryManagement.Contracts;
using eClinic.InventoryManagement.Domain.Entities;
using eClinic.InventoryManagement.Infrastructure.Persistence;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Events;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.InventoryManagement.Infrastructure;

public sealed class InventoryService(
    InventoryManagementDbContext db,
    ITenantContext tenantContext,
    IAuditEventClient auditClient,
    IInAppNotificationClient notificationClient,
    ICurrentUser? currentUser = null) : IInventoryService
{
    public async Task<Result<IReadOnlyList<ProductStockSummaryDto>>> GetStockSummaryAsync(
        string? search,
        bool lowStockOnly,
        CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);

        var query = db.InventoryBatches.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(b => b.ProductName.ToLower().Contains(term) || b.BatchNumber.ToLower().Contains(term));
        }

        var batches = await query.ToListAsync(ct);

        var summaries = batches
            .GroupBy(b => new { b.ProductId, b.ProductName })
            .Select(g =>
            {
                var totalQty = g.Sum(x => x.QuantityOnHand);
                var availQty = g.Where(x => x.ExpiryDate >= today).Sum(x => x.QuantityOnHand);
                var minLevel = g.Max(x => x.MinimumStockLevel);
                var nearestExpiry = g.Where(x => x.QuantityOnHand > 0).Select(x => (DateOnly?)x.ExpiryDate).OrderBy(d => d).FirstOrDefault();
                return new ProductStockSummaryDto(
                    g.Key.ProductId,
                    g.Key.ProductName,
                    totalQty,
                    availQty,
                    minLevel,
                    availQty <= minLevel,
                    nearestExpiry);
            })
            .Where(s => !lowStockOnly || s.IsLowStock)
            .OrderBy(s => s.ProductName)
            .ToList();

        return Result.Success<IReadOnlyList<ProductStockSummaryDto>>(summaries);
    }

    public async Task<Result<PagedResponse<InventoryBatchDto>>> GetBatchesAsync(
        Guid? productId,
        int? expiringWithinDays,
        bool expiredOnly,
        int page,
        int pageSize,
        CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);
        var today = DateOnly.FromDateTime(DateTime.UtcNow);

        var query = db.InventoryBatches.AsNoTracking();
        if (productId.HasValue)
            query = query.Where(b => b.ProductId == productId.Value);
        if (expiredOnly)
            query = query.Where(b => b.ExpiryDate < today && b.QuantityOnHand > 0);
        else if (expiringWithinDays.HasValue)
        {
            var cutoff = today.AddDays(expiringWithinDays.Value);
            query = query.Where(b => b.ExpiryDate >= today && b.ExpiryDate <= cutoff && b.QuantityOnHand > 0);
        }

        var total = await query.CountAsync(ct);
        var items = await query.OrderBy(b => b.ExpiryDate).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);

        return Result.Success(new PagedResponse<InventoryBatchDto>(
            items.Select(b => MapBatch(b, today)).ToList(),
            total,
            page,
            pageSize));
    }

    public async Task<Result<InventoryBatchDto>> AddBatchAsync(AddInventoryBatchRequest request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var batchNum = request.BatchNumber.Trim().ToUpperInvariant();
        var existing = await db.InventoryBatches
            .FirstOrDefaultAsync(b => b.ProductId == request.ProductId && b.BatchNumber == batchNum, ct);

        InventoryBatch batch;
        if (existing is not null)
        {
            existing.QuantityOnHand += request.Quantity;
            existing.ExpiryDate = request.ExpiryDate;
            existing.UnitCost = request.UnitCost;
            existing.MinimumStockLevel = request.MinimumStockLevel;
            existing.UpdatedAtUtc = DateTime.UtcNow;
            batch = existing;
        }
        else
        {
            batch = new InventoryBatch
            {
                TenantId = tenantId,
                ProductId = request.ProductId,
                ProductName = request.ProductName.Trim(),
                BatchNumber = batchNum,
                ExpiryDate = request.ExpiryDate,
                QuantityOnHand = request.Quantity,
                MinimumStockLevel = request.MinimumStockLevel,
                UnitCost = request.UnitCost,
                WarehouseLocation = string.IsNullOrWhiteSpace(request.WarehouseLocation) ? "Main Store" : request.WarehouseLocation.Trim()
            };
            db.InventoryBatches.Add(batch);
        }

        db.StockMovements.Add(new StockMovement
        {
            TenantId = tenantId,
            ProductId = request.ProductId,
            BatchId = batch.Id,
            ProductName = batch.ProductName,
            BatchNumber = batch.BatchNumber,
            MovementType = StockMovementType.Purchase,
            QuantityDelta = request.Quantity,
            BalanceAfter = batch.QuantityOnHand,
            ReferenceNumber = request.ReferenceNumber ?? $"BATCH-{batch.BatchNumber}",
            Note = "Stock batch added."
        });

        await db.SaveChangesAsync(ct);

        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        if (batch.ExpiryDate <= today.AddDays(60))
        {
            await notificationClient.SendAsync(new CreateInternalNotificationCommand(
                tenantId,
                null,
                "Near-Expiry Batch Recorded",
                $"Batch {batch.BatchNumber} of {batch.ProductName} expires on {batch.ExpiryDate:yyyy-MM-dd}.",
                "warning"), ct);
        }

        return Result.Success(MapBatch(batch, today));
    }

    public async Task<Result<InventoryBatchDto>> AdjustStockAsync(AdjustStockRequest request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var batch = await db.InventoryBatches.FirstOrDefaultAsync(b => b.Id == request.BatchId, ct);
        if (batch is null)
            return Result.Failure<InventoryBatchDto>(Error.NotFound("inventory.batch_not_found", "Inventory batch not found."));

        var nextQty = batch.QuantityOnHand + request.QuantityDelta;
        if (nextQty < 0)
            return Result.Failure<InventoryBatchDto>(Error.Validation("inventory.negative_stock", "Stock adjustment would cause negative quantity."));

        batch.QuantityOnHand = nextQty;
        batch.UpdatedAtUtc = DateTime.UtcNow;

        db.StockMovements.Add(new StockMovement
        {
            TenantId = tenantId,
            ProductId = batch.ProductId,
            BatchId = batch.Id,
            ProductName = batch.ProductName,
            BatchNumber = batch.BatchNumber,
            MovementType = StockMovementType.Adjustment,
            QuantityDelta = request.QuantityDelta,
            BalanceAfter = nextQty,
            ReferenceNumber = $"ADJ-{DateTime.UtcNow:yyyyMMddHHmmss}",
            Note = request.Reason.Trim()
        });

        await db.SaveChangesAsync(ct);

        await auditClient.PublishAsync(new AuditEventMessage(
            tenantId,
            "tenant",
            currentUser?.UserId,
            currentUser?.Email ?? string.Empty,
            tenantContext.TenantType,
            "InventoryManagement",
            "StockAdjusted",
            "InventoryBatch",
            batch.Id.ToString(),
            $"Adjusted {batch.ProductName} ({batch.BatchNumber}) by {request.QuantityDelta}.",
            DateTime.UtcNow), ct);

        return Result.Success(MapBatch(batch, DateOnly.FromDateTime(DateTime.UtcNow)));
    }

    public async Task<Result> DeductStockFefoAsync(DeductStockBatchRequest request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);

        foreach (var item in request.Items)
        {
            var remainingToDeduct = item.Quantity;
            var candidateBatches = await db.InventoryBatches
                .Where(b => b.ProductId == item.ProductId && b.ExpiryDate >= today && b.QuantityOnHand > 0)
                .OrderBy(b => b.ExpiryDate)
                .ThenBy(b => b.ReceivedDate)
                .ToListAsync(ct);

            var availableTotal = candidateBatches.Sum(b => b.QuantityOnHand);
            if (availableTotal < remainingToDeduct)
            {
                return Result.Failure(Error.Validation(
                    "inventory.insufficient_stock",
                    $"Insufficient non-expired stock for '{item.ProductName}'. Available: {availableTotal}, requested: {remainingToDeduct}."));
            }

            foreach (var batch in candidateBatches)
            {
                if (remainingToDeduct <= 0) break;
                var take = Math.Min(batch.QuantityOnHand, remainingToDeduct);
                batch.QuantityOnHand -= take;
                batch.UpdatedAtUtc = DateTime.UtcNow;
                remainingToDeduct -= take;

                db.StockMovements.Add(new StockMovement
                {
                    TenantId = tenantId,
                    ProductId = batch.ProductId,
                    BatchId = batch.Id,
                    ProductName = batch.ProductName,
                    BatchNumber = batch.BatchNumber,
                    MovementType = StockMovementType.Sale,
                    QuantityDelta = -take,
                    BalanceAfter = batch.QuantityOnHand,
                    ReferenceNumber = request.ReferenceNumber,
                    Note = $"FEFO deduction for sale {request.ReferenceNumber}"
                });
            }

            var newTotal = availableTotal - item.Quantity;
            var threshold = candidateBatches.FirstOrDefault()?.MinimumStockLevel ?? 15;
            if (newTotal <= threshold)
            {
                await notificationClient.SendAsync(new CreateInternalNotificationCommand(
                    tenantId,
                    null,
                    "Low Stock Alert",
                    $"{item.ProductName} stock dropped to {newTotal} units (threshold: {threshold}).",
                    "warning"), ct);
            }
        }

        await db.SaveChangesAsync(ct);
        return Result.Success();
    }

    public async Task<Result> RestoreStockAsync(string referenceNumber, IReadOnlyList<DeductStockItemRequest> items, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        foreach (var item in items)
        {
            var latestBatch = await db.InventoryBatches
                .Where(b => b.ProductId == item.ProductId)
                .OrderByDescending(b => b.ExpiryDate)
                .FirstOrDefaultAsync(ct);

            if (latestBatch is null)
            {
                latestBatch = new InventoryBatch
                {
                    TenantId = tenantId,
                    ProductId = item.ProductId,
                    ProductName = item.ProductName,
                    BatchNumber = $"RET-{DateTime.UtcNow:yyyyMMdd}",
                    ExpiryDate = DateOnly.FromDateTime(DateTime.UtcNow.AddYears(1)),
                    QuantityOnHand = item.Quantity
                };
                db.InventoryBatches.Add(latestBatch);
            }
            else
            {
                latestBatch.QuantityOnHand += item.Quantity;
                latestBatch.UpdatedAtUtc = DateTime.UtcNow;
            }

            db.StockMovements.Add(new StockMovement
            {
                TenantId = tenantId,
                ProductId = item.ProductId,
                BatchId = latestBatch.Id,
                ProductName = item.ProductName,
                BatchNumber = latestBatch.BatchNumber,
                MovementType = StockMovementType.Return,
                QuantityDelta = item.Quantity,
                BalanceAfter = latestBatch.QuantityOnHand,
                ReferenceNumber = referenceNumber,
                Note = $"Stock restored on void/return {referenceNumber}"
            });
        }

        await db.SaveChangesAsync(ct);
        return Result.Success();
    }

    public async Task<Result<IReadOnlyList<InventoryBatchDto>>> ReceiveStockAsync(ReceiveStockRequest request, CancellationToken ct = default)
    {
        var results = new List<InventoryBatchDto>(request.Items.Count);
        foreach (var item in request.Items)
        {
            var res = await AddBatchAsync(new AddInventoryBatchRequest(
                item.ProductId,
                item.ProductName,
                item.BatchNumber,
                item.ExpiryDate,
                item.Quantity,
                15,
                item.UnitCost,
                "Receiving Dock",
                request.ReferenceNumber), ct);

            if (res.IsFailure)
                return Result.Failure<IReadOnlyList<InventoryBatchDto>>(res.Error);

            results.Add(res.Value);
        }
        return Result.Success<IReadOnlyList<InventoryBatchDto>>(results);
    }

    public async Task<Result<PagedResponse<StockMovementDto>>> GetMovementsAsync(
        Guid? productId,
        int page,
        int pageSize,
        CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var query = db.StockMovements.AsNoTracking();
        if (productId.HasValue)
            query = query.Where(m => m.ProductId == productId.Value);

        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(m => m.OccurredAtUtc).Skip((page - 1) * pageSize).Take(pageSize)
            .Select(m => new StockMovementDto(
                m.Id, m.ProductId, m.ProductName, m.BatchNumber,
                m.MovementType.ToString(), m.QuantityDelta, m.BalanceAfter,
                m.ReferenceNumber, m.Note, m.OccurredAtUtc))
            .ToListAsync(ct);

        return Result.Success(new PagedResponse<StockMovementDto>(items, total, page, pageSize));
    }

    private static InventoryBatchDto MapBatch(InventoryBatch b, DateOnly today)
    {
        var status = b.ExpiryDate < today
            ? "Expired"
            : b.ExpiryDate <= today.AddDays(60)
                ? "ExpiringSoon"
                : "Valid";

        return new InventoryBatchDto(
            b.Id, b.TenantId, b.ProductId, b.ProductName, b.BatchNumber,
            b.ExpiryDate, b.QuantityOnHand, b.MinimumStockLevel, b.UnitCost,
            b.WarehouseLocation, b.ReceivedDate, status);
    }
}

public static class DependencyInjection
{
    public static IServiceCollection AddInventoryManagementInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("InventoryManagementDb")
            ?? configuration.GetConnectionString("DefaultConnection")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        services.AddDbContext<InventoryManagementDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql =>
                npgsql.MigrationsHistoryTable("__EFMigrationsHistory", InventoryManagementDbContext.SchemaName)));

        services.AddEClinicInternalClients(configuration);
        services.AddScoped<IInventoryService, InventoryService>();
        services.AddInventoryManagementApplication();
        return services;
    }
}
