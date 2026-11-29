using eClinic.ProductManagement.Application;
using eClinic.ProductManagement.Contracts;
using eClinic.ProductManagement.Domain.Entities;
using eClinic.ProductManagement.Infrastructure.Persistence;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Events;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.ProductManagement.Infrastructure;

public sealed class ProductService(
    ProductManagementDbContext db,
    ITenantContext tenantContext,
    IAuditEventClient auditClient,
    ICurrentUser? currentUser = null) : IProductService
{
    public async Task<Result<PagedResponse<ProductDto>>> GetProductsAsync(
        string? category,
        string? search,
        bool? activeOnly,
        int page,
        int pageSize,
        CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var query = db.Products.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(category))
            query = query.Where(p => p.Category.ToLower() == category.Trim().ToLower());
        if (activeOnly == true)
            query = query.Where(p => p.IsActive);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(p =>
                p.Name.ToLower().Contains(term) ||
                p.GenericName.ToLower().Contains(term) ||
                p.Sku.ToLower().Contains(term) ||
                p.Barcode.ToLower().Contains(term));
        }

        var total = await query.CountAsync(ct);
        var items = await query.OrderBy(p => p.Name).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return Result.Success(new PagedResponse<ProductDto>(items.Select(Map).ToList(), total, page, pageSize));
    }

    public async Task<Result<ProductDto>> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var item = await db.Products.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct);
        return item is null
            ? Result.Failure<ProductDto>(Error.NotFound("product.not_found", "Product not found."))
            : Result.Success(Map(item));
    }

    public async Task<Result<ProductDto>> CreateAsync(CreateProductRequest request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var sku = request.Sku.Trim().ToUpperInvariant();
        if (await db.Products.AnyAsync(p => p.Sku == sku, ct))
            return Result.Failure<ProductDto>(Error.Conflict("product.sku_exists", $"SKU '{sku}' already exists for this tenant."));

        var product = new Product
        {
            TenantId = tenantId,
            Sku = sku,
            Barcode = request.Barcode?.Trim() ?? string.Empty,
            Name = request.Name.Trim(),
            GenericName = request.GenericName.Trim(),
            CategoryId = request.CategoryId,
            Category = request.Category.Trim(),
            Manufacturer = request.Manufacturer.Trim(),
            DosageForm = request.DosageForm.Trim(),
            Unit = request.Unit.Trim(),
            CostPrice = request.CostPrice,
            SellPrice = request.SellPrice,
            MinimumStock = request.MinimumStock,
            RequiresPrescription = request.RequiresPrescription,
            IsActive = true
        };

        db.Products.Add(product);
        await db.SaveChangesAsync(ct);

        await auditClient.PublishAsync(new AuditEventMessage(
            tenantId,
            "tenant",
            currentUser?.UserId,
            currentUser?.Email ?? string.Empty,
            tenantContext.TenantType,
            "ProductManagement",
            "ProductCreated",
            "Product",
            product.Id.ToString(),
            $"Created product {product.Name} ({product.Sku}).",
            DateTime.UtcNow), ct);

        return Result.Success(Map(product));
    }

    public async Task<Result<ProductDto>> UpdateAsync(Guid id, UpdateProductRequest request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var product = await db.Products.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (product is null)
            return Result.Failure<ProductDto>(Error.NotFound("product.not_found", "Product not found."));

        product.Barcode = request.Barcode?.Trim() ?? string.Empty;
        product.Name = request.Name.Trim();
        product.GenericName = request.GenericName.Trim();
        product.CategoryId = request.CategoryId;
        product.Category = request.Category.Trim();
        product.Manufacturer = request.Manufacturer.Trim();
        product.DosageForm = request.DosageForm.Trim();
        product.Unit = request.Unit.Trim();
        product.CostPrice = request.CostPrice;
        product.SellPrice = request.SellPrice;
        product.MinimumStock = request.MinimumStock;
        product.RequiresPrescription = request.RequiresPrescription;
        product.IsActive = request.IsActive;
        product.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);

        await auditClient.PublishAsync(new AuditEventMessage(
            tenantId,
            "tenant",
            currentUser?.UserId,
            currentUser?.Email ?? string.Empty,
            tenantContext.TenantType,
            "ProductManagement",
            "ProductUpdated",
            "Product",
            product.Id.ToString(),
            $"Updated product {product.Name} ({product.Sku}).",
            DateTime.UtcNow), ct);

        return Result.Success(Map(product));
    }

    public async Task<Result> DeleteAsync(Guid id, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var product = await db.Products.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (product is null)
            return Result.Failure(Error.NotFound("product.not_found", "Product not found."));

        product.IsDeleted = true;
        product.DeletedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);

        await auditClient.PublishAsync(new AuditEventMessage(
            tenantId,
            "tenant",
            currentUser?.UserId,
            currentUser?.Email ?? string.Empty,
            tenantContext.TenantType,
            "ProductManagement",
            "ProductDeleted",
            "Product",
            product.Id.ToString(),
            $"Archived product {product.Name} ({product.Sku}).",
            DateTime.UtcNow), ct);

        return Result.Success();
    }

    public async Task<Result<IReadOnlyList<ProductCategoryDto>>> GetCategoriesAsync(CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var items = await db.ProductCategories.AsNoTracking()
            .OrderBy(c => c.Name)
            .Select(c => new ProductCategoryDto(c.Id, c.Name, c.Description))
            .ToListAsync(ct);

        return Result.Success<IReadOnlyList<ProductCategoryDto>>(items);
    }

    public async Task<Result<ProductCategoryDto>> CreateCategoryAsync(CreateCategoryRequest request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var name = request.Name.Trim();
        if (await db.ProductCategories.AnyAsync(c => c.Name.ToLower() == name.ToLower(), ct))
            return Result.Failure<ProductCategoryDto>(Error.Conflict("product.category_exists", "Category already exists."));

        var cat = new ProductCategory
        {
            TenantId = tenantId,
            Name = name,
            Description = request.Description.Trim()
        };
        db.ProductCategories.Add(cat);
        await db.SaveChangesAsync(ct);
        return Result.Success(new ProductCategoryDto(cat.Id, cat.Name, cat.Description));
    }

    private static ProductDto Map(Product p) => new(
        p.Id, p.TenantId, p.Sku, p.Barcode, p.Name, p.GenericName, p.CategoryId,
        p.Category, p.Manufacturer, p.DosageForm, p.Unit, p.CostPrice, p.SellPrice,
        p.MinimumStock, p.RequiresPrescription, p.IsActive, p.CreatedAtUtc);
}

public static class DependencyInjection
{
    public static IServiceCollection AddProductManagementInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("ProductManagementDb")
            ?? configuration.GetConnectionString("DefaultConnection")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        services.AddDbContext<ProductManagementDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql =>
                npgsql.MigrationsHistoryTable("__EFMigrationsHistory", ProductManagementDbContext.SchemaName)));

        services.AddEClinicInternalClients(configuration);
        services.AddScoped<IProductService, ProductService>();
        services.AddProductManagementApplication();
        return services;
    }
}
