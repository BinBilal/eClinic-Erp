import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Plus, SlidersHorizontal, Trash2, Edit3 } from 'lucide-react';
import { ApiError } from '../../core/api/apiClient';
import { inventoryService, productsService } from '../../core/api/services';
import type {
  InventoryBatchDto,
  ProductDto,
  ProductStockSummaryDto,
  StockMovementDto,
} from '../../core/api/services/types';
import { useAuth } from '../../core/auth/AuthContext';
import { PERMISSIONS } from '../../core/permissions/permissions';
import { TenantScope } from '../../types/erp';
import { ErrorRetryPanel, LoadingPanel } from '../ui/AsyncState';
import { ColumnDef, DataTable } from '../ui/DataTable';
import { DeleteConfirmModal } from '../ui/DeleteConfirmModal';
import { Modal } from '../ui/Modal';
import { StatusLabel } from '../ui/StatusLabel';

interface ScopeProps {
  tenantScope: TenantScope;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

function normalizeExpiryStatusLabel(raw: string): string {
  const s = raw.trim().toLowerCase();
  if (s === 'nearexpiry' || s === 'near expiry' || s === 'expiringsoon') return 'Near Expiry';
  if (s === 'expired') return 'Expired';
  if (s === 'valid' || s === 'ok' || s === 'active') return 'Valid';
  return raw;
}

export const ProductsView: React.FC<ScopeProps> = ({ tenantScope, onToast }) => {
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.PRODUCTS_MANAGE);

  const [products, setProducts] = useState<ProductDto[]>([]);
  const [stockMap, setStockMap] = useState<Record<string, ProductStockSummaryDto>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [categoryFilter, setCategoryFilter] = useState('All');
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductDto | null>(null);
  const [viewProduct, setViewProduct] = useState<ProductDto | null>(null);
  const [viewBatches, setViewBatches] = useState<InventoryBatchDto[]>([]);
  const [viewBatchesLoading, setViewBatchesLoading] = useState(false);
  const [deletingProduct, setDeletingProduct] = useState<ProductDto | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [prodPage, stockList] = await Promise.all([
        productsService.list({ page: 1, pageSize: 200 }),
        inventoryService.getStockSummary().catch(() => [] as ProductStockSummaryDto[]),
      ]);
      setProducts(prodPage.items);
      const map: Record<string, ProductStockSummaryDto> = {};
      stockList.forEach((s) => {
        map[s.productId] = s;
      });
      setStockMap(map);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load product catalog.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(products.map((p) => p.category).filter(Boolean)))],
    [products]
  );

  const filtered = useMemo(
    () => products.filter((p) => categoryFilter === 'All' || p.category === categoryFilter),
    [products, categoryFilter]
  );

  const [form, setForm] = useState({
    sku: '',
    barcode: '',
    name: '',
    genericName: '',
    category: tenantScope === 'pharmacy' ? 'Antibiotics' : 'IV Fluids',
    manufacturer: '',
    dosageForm: tenantScope === 'pharmacy' ? 'Tablet' : 'Solution',
    unit: tenantScope === 'pharmacy' ? 'Box' : 'Carton',
    costPrice: '',
    sellPrice: '',
    minimumStock: '20',
    requiresPrescription: false,
    isActive: true,
    openingBatchNumber: '',
    openingExpiryDate: '',
    openingQty: '',
  });

  const openAdd = () => {
    setEditingProduct(null);
    setForm({
      sku: '',
      barcode: '',
      name: '',
      genericName: '',
      category: tenantScope === 'pharmacy' ? 'Antibiotics' : 'IV Fluids',
      manufacturer: '',
      dosageForm: tenantScope === 'pharmacy' ? 'Tablet' : 'Solution',
      unit: tenantScope === 'pharmacy' ? 'Box' : 'Carton',
      costPrice: '',
      sellPrice: '',
      minimumStock: '20',
      requiresPrescription: false,
      isActive: true,
      openingBatchNumber: '',
      openingExpiryDate: '',
      openingQty: '',
    });
    setFormModalOpen(true);
  };

  const openEdit = (p: ProductDto) => {
    setEditingProduct(p);
    setForm({
      sku: p.sku,
      barcode: p.barcode || '',
      name: p.name,
      genericName: p.genericName,
      category: p.category,
      manufacturer: p.manufacturer,
      dosageForm: p.dosageForm,
      unit: p.unit,
      costPrice: String(p.costPrice),
      sellPrice: String(p.sellPrice),
      minimumStock: String(p.minimumStock),
      requiresPrescription: p.requiresPrescription,
      isActive: p.isActive,
      openingBatchNumber: '',
      openingExpiryDate: '',
      openingQty: '',
    });
    setFormModalOpen(true);
  };

  const openView = async (p: ProductDto) => {
    setViewProduct(p);
    setViewBatches([]);
    setViewBatchesLoading(true);
    try {
      const batchesPage = await inventoryService.getBatches({ productId: p.id, pageSize: 50 });
      setViewBatches(batchesPage.items);
    } catch {
      setViewBatches([]);
    } finally {
      setViewBatchesLoading(false);
    }
  };

  const handleSave = async () => {
    if (!form.name.trim() || !form.sku.trim()) return;
    setSaving(true);
    try {
      if (editingProduct) {
        await productsService.update(editingProduct.id, {
          barcode: form.barcode.trim() || null,
          name: form.name.trim(),
          genericName: form.genericName.trim() || form.name.trim(),
          category: form.category.trim() || 'General',
          manufacturer: form.manufacturer.trim() || 'Standard Pharma',
          dosageForm: form.dosageForm.trim() || 'Unit',
          unit: form.unit.trim() || 'Unit',
          costPrice: Number(form.costPrice) || 0,
          sellPrice: Number(form.sellPrice) || 0,
          minimumStock: Number(form.minimumStock) || 0,
          requiresPrescription: form.requiresPrescription,
          isActive: form.isActive,
        });
        onToast(`Updated product ${form.name.trim()}.`);
      } else {
        const created = await productsService.create({
          sku: form.sku.trim(),
          barcode: form.barcode.trim() || null,
          name: form.name.trim(),
          genericName: form.genericName.trim() || form.name.trim(),
          category: form.category.trim() || 'General',
          manufacturer: form.manufacturer.trim() || 'Standard Pharma',
          dosageForm: form.dosageForm.trim() || 'Unit',
          unit: form.unit.trim() || 'Unit',
          costPrice: Number(form.costPrice) || 0,
          sellPrice: Number(form.sellPrice) || 0,
          minimumStock: Number(form.minimumStock) || 0,
          requiresPrescription: form.requiresPrescription,
        });

        const openingQty = Number(form.openingQty) || 0;
        if (openingQty > 0 && form.openingBatchNumber.trim() && form.openingExpiryDate) {
          await inventoryService.addBatch({
            productId: created.id,
            productName: created.name,
            batchNumber: form.openingBatchNumber.trim(),
            expiryDate: form.openingExpiryDate,
            quantity: openingQty,
            minimumStockLevel: created.minimumStock,
            unitCost: created.costPrice,
            warehouseLocation: tenantScope === 'pharmacy' ? 'Main Shelf' : 'Main Warehouse',
            referenceNumber: `OPEN-${created.sku}`,
          });
        }
        onToast(`Created product ${created.name}.`);
      }
      setFormModalOpen(false);
      await loadProducts();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Failed to save product.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnDef<ProductDto>[] = [
    {
      key: 'sku',
      header: 'SKU',
      render: (p) => (
        <span className="font-mono text-xs font-semibold text-[#1E396A] dark:text-sky-300">
          {p.sku}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'Product / Medicine Name',
      render: (p) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">{p.name}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {p.genericName} · {p.manufacturer}
          </p>
        </div>
      ),
    },
    {
      key: 'cat',
      header: 'Category',
      render: (p) => (
        <span className="text-xs text-slate-700 dark:text-slate-300">{p.category}</span>
      ),
    },
    {
      key: 'cost',
      header: 'Cost',
      align: 'right',
      render: (p) => (
        <span className="text-xs tabular-nums text-slate-600 dark:text-slate-300">
          ${p.costPrice.toFixed(2)}
        </span>
      ),
    },
    {
      key: 'price',
      header: tenantScope === 'pharmacy' ? 'Retail Price' : 'Wholesale Price',
      align: 'right',
      render: (p) => (
        <span className="text-xs font-semibold tabular-nums text-[#1E396A] dark:text-sky-300">
          ${p.sellPrice.toFixed(2)}
        </span>
      ),
    },
    {
      key: 'stock',
      header: 'Available Stock',
      align: 'right',
      render: (p) => {
        const stock = stockMap[p.id]?.availableNonExpiredQuantity ?? 0;
        const low = stockMap[p.id]?.isLowStock ?? stock <= p.minimumStock;
        return (
          <span
            className={`text-xs font-semibold tabular-nums ${
              low
                ? 'text-[#D97706] dark:text-amber-400'
                : 'text-slate-800 dark:text-slate-200'
            }`}
          >
            {stock} {p.unit}
          </span>
        );
      },
    },
    {
      key: 'status',
      header: 'Availability',
      render: (p) => {
        if (!p.isActive) return <StatusLabel label="Deactivated" />;
        const stock = stockMap[p.id]?.availableNonExpiredQuantity ?? 0;
        const low = stockMap[p.id]?.isLowStock ?? stock <= p.minimumStock;
        return <StatusLabel label={stock === 0 ? 'Out of Stock' : low ? 'Low Stock' : 'Active'} />;
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (p) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => void openView(p)}
            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            title="View details"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          {canManage && (
            <>
              <button
                type="button"
                onClick={() => openEdit(p)}
                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-[#396BA4] dark:text-sky-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                title="Edit product"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDeletingProduct(p)}
                className="p-1.5 rounded-md border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#0D1628] text-[#DC2626] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                title="Archive product"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  if (loading) return <LoadingPanel message="Loading product catalog from database..." />;
  if (error) return <ErrorRetryPanel message={error} onRetry={() => void loadProducts()} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tenantScope === 'pharmacy'
            ? 'Manage pharmacy medicine catalog, categories, retail pricing, and minimum reorder levels.'
            : 'Manage wholesale pharmaceutical catalog, carton/tray pricing, and bulk reorder levels.'}
        </p>
        {canManage && (
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold"
          >
            <Plus className="h-4 w-4" />
            Add Product
          </button>
        )}
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        keyExtractor={(p) => p.id}
        searchPlaceholder="Search SKU, product, generic name, manufacturer..."
        searchFilter={(p, q) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.genericName.toLowerCase().includes(q) ||
          p.manufacturer.toLowerCase().includes(q)
        }
        emptyMessage="No products have been added yet."
        toolbarExtra={
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] text-slate-700 dark:text-slate-200"
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c === 'All' ? 'All Categories' : c}
              </option>
            ))}
          </select>
        }
      />

      {/* Add / Edit Modal */}
      <Modal
        open={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        title={editingProduct ? 'Edit Product' : 'Add New Product'}
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || !form.name.trim() || !form.sku.trim()}
              onClick={() => void handleSave()}
              className="px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold disabled:opacity-40"
            >
              {saving ? 'Saving...' : editingProduct ? 'Save Changes' : 'Create Product'}
            </button>
          </>
        }
      >
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              SKU *
            </label>
            <input
              type="text"
              disabled={Boolean(editingProduct)}
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
              placeholder="e.g. MED-1001"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg font-mono disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Category *
            </label>
            <input
              type="text"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Product / Medicine Name *
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Ciprofloxacin 500mg Tablets (Box 100)"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Generic Name
            </label>
            <input
              type="text"
              value={form.genericName}
              onChange={(e) => setForm({ ...form, genericName: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Manufacturer
            </label>
            <input
              type="text"
              value={form.manufacturer}
              onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Dosage Form
            </label>
            <input
              type="text"
              value={form.dosageForm}
              onChange={(e) => setForm({ ...form, dosageForm: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Unit
            </label>
            <input
              type="text"
              value={form.unit}
              onChange={(e) => setForm({ ...form, unit: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Cost Price ($)
            </label>
            <input
              type="number"
              step="0.01"
              value={form.costPrice}
              onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {tenantScope === 'pharmacy' ? 'Retail Price ($)' : 'Wholesale Price ($)'}
            </label>
            <input
              type="number"
              step="0.01"
              value={form.sellPrice}
              onChange={(e) => setForm({ ...form, sellPrice: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Min Stock Alert
            </label>
            <input
              type="number"
              value={form.minimumStock}
              onChange={(e) => setForm({ ...form, minimumStock: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Barcode
            </label>
            <input
              type="text"
              value={form.barcode}
              onChange={(e) => setForm({ ...form, barcode: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg font-mono"
            />
          </div>
          <div className="sm:col-span-2 flex flex-wrap gap-5 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={form.requiresPrescription}
                onChange={(e) => setForm({ ...form, requiresPrescription: e.target.checked })}
              />
              Requires Prescription
            </label>
            {editingProduct && (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                />
                Product Active
              </label>
            )}
          </div>

          {!editingProduct && (
            <div className="sm:col-span-2 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <p className="text-xs font-semibold text-[#1E396A] dark:text-sky-300">
                Optional Opening Stock Batch
              </p>
              <div className="grid sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={form.openingBatchNumber}
                  onChange={(e) => setForm({ ...form, openingBatchNumber: e.target.value })}
                  placeholder="Batch #"
                  className="px-3 py-2 text-xs bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg font-mono"
                />
                <input
                  type="date"
                  value={form.openingExpiryDate}
                  onChange={(e) => setForm({ ...form, openingExpiryDate: e.target.value })}
                  className="px-3 py-2 text-xs bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <input
                  type="number"
                  value={form.openingQty}
                  onChange={(e) => setForm({ ...form, openingQty: e.target.value })}
                  placeholder="Opening Qty"
                  className="px-3 py-2 text-xs bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg tabular-nums"
                />
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* View Product Details Modal */}
      <Modal
        open={viewProduct !== null}
        onClose={() => setViewProduct(null)}
        title={viewProduct?.name || 'Product Details'}
        subtitle={viewProduct ? `${viewProduct.sku} · ${viewProduct.category}` : ''}
      >
        {viewProduct && (
          <div className="space-y-4 text-xs">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <p className="text-slate-500 dark:text-slate-400">Generic Name</p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {viewProduct.genericName}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Manufacturer / Dosage Form</p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {viewProduct.manufacturer} · {viewProduct.dosageForm}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Cost / Selling Price</p>
                <p className="font-semibold text-[#1E396A] dark:text-sky-300 tabular-nums mt-0.5">
                  ${viewProduct.costPrice.toFixed(2)} / ${viewProduct.sellPrice.toFixed(2)} per{' '}
                  {viewProduct.unit}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Available Stock / Min Level</p>
                <p className="font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {stockMap[viewProduct.id]?.availableNonExpiredQuantity ?? 0} {viewProduct.unit} (Min:{' '}
                  {viewProduct.minimumStock})
                </p>
              </div>
            </div>

            <div>
              <p className="text-slate-500 dark:text-slate-400 mb-2">Inventory Batches</p>
              {viewBatchesLoading ? (
                <p className="text-slate-400 py-2">Loading batches...</p>
              ) : viewBatches.length === 0 ? (
                <p className="text-slate-400 py-2">No inventory batches recorded yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {viewBatches.map((b) => (
                    <div
                      key={b.id}
                      className="p-2.5 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-transparent dark:border-slate-800 flex items-center justify-between gap-2"
                    >
                      <span className="font-mono font-semibold text-[#1E396A] dark:text-sky-300">
                        {b.batchNumber}
                      </span>
                      <span className="tabular-nums dark:text-slate-200">
                        Qty: {b.quantityOnHand}
                      </span>
                      <span className="tabular-nums dark:text-slate-300">Exp: {b.expiryDate}</span>
                      <StatusLabel label={normalizeExpiryStatusLabel(b.expiryStatus)} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <DeleteConfirmModal
        open={deletingProduct !== null}
        onClose={() => setDeletingProduct(null)}
        onConfirm={async () => {
          if (!deletingProduct) return;
          try {
            await productsService.archive(deletingProduct.id);
            onToast(`Archived product ${deletingProduct.name}.`);
            await loadProducts();
          } catch (err) {
            onToast(
              err instanceof ApiError ? err.message : 'Unable to archive product.',
              'error'
            );
          }
        }}
        isSoftDelete
        recordType="product"
        recordLabel={deletingProduct ? `${deletingProduct.sku} — ${deletingProduct.name}` : ''}
        warningMessage="Archiving this product marks it inactive in the catalog while preserving historical sales and inventory records."
      />
    </div>
  );
};

export const InventoryView: React.FC<ScopeProps> = ({ tenantScope, onToast }) => {
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.INVENTORY_MANAGE);

  const [tab, setTab] = useState<'stock' | 'low' | 'movements'>('stock');
  const [products, setProducts] = useState<ProductDto[]>([]);
  const [stockList, setStockList] = useState<ProductStockSummaryDto[]>([]);
  const [batches, setBatches] = useState<InventoryBatchDto[]>([]);
  const [movements, setMovements] = useState<StockMovementDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Adjust stock modal
  const [adjustProduct, setAdjustProduct] = useState<ProductStockSummaryDto | null>(null);
  const [adjustBatchId, setAdjustBatchId] = useState('');
  const [qtyDelta, setQtyDelta] = useState('0');
  const [adjustNote, setAdjustNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Add batch modal
  const [addBatchOpen, setAddBatchOpen] = useState(false);
  const [batchForm, setBatchForm] = useState({
    productId: '',
    batchNumber: '',
    expiryDate: '',
    quantity: '',
    unitCost: '',
    warehouseLocation: tenantScope === 'pharmacy' ? 'Main Shelf' : 'Zone A',
  });

  // Detail modals
  const [viewStockProd, setViewStockProd] = useState<ProductStockSummaryDto | null>(null);
  const [viewMovement, setViewMovement] = useState<StockMovementDto | null>(null);

  const loadInventory = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [prodPage, summary, batchPage, movPage] = await Promise.all([
        productsService.list({ page: 1, pageSize: 200 }),
        inventoryService.getStockSummary(),
        inventoryService.getBatches({ page: 1, pageSize: 200 }),
        inventoryService.getMovements({ page: 1, pageSize: 100 }),
      ]);
      setProducts(prodPage.items);
      setStockList(summary);
      setBatches(batchPage.items);
      setMovements(movPage.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load inventory records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInventory();
  }, [loadInventory]);

  const productById = useMemo(() => {
    const map: Record<string, ProductDto> = {};
    products.forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [products]);

  const lowStockList = useMemo(
    () => stockList.filter((s) => s.isLowStock || s.availableNonExpiredQuantity <= s.minimumStockLevel),
    [stockList]
  );

  const openAdjustFor = (s: ProductStockSummaryDto) => {
    const prodBatches = batches.filter((b) => b.productId === s.productId);
    setAdjustProduct(s);
    setAdjustBatchId(prodBatches[0]?.id || '');
    setQtyDelta('0');
    setAdjustNote('');
  };

  const handleAdjust = async () => {
    if (!adjustBatchId || !Number(qtyDelta) || !adjustNote.trim()) return;
    setSubmitting(true);
    try {
      await inventoryService.adjustStock({
        batchId: adjustBatchId,
        quantityDelta: Number(qtyDelta),
        reason: adjustNote.trim(),
      });
      onToast(`Adjusted batch stock by ${qtyDelta}.`);
      setAdjustProduct(null);
      await loadInventory();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Stock adjustment failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddBatch = async () => {
    const prod = productById[batchForm.productId];
    if (!prod || !batchForm.batchNumber.trim() || !batchForm.expiryDate || !(Number(batchForm.quantity) > 0)) {
      return;
    }
    setSubmitting(true);
    try {
      await inventoryService.addBatch({
        productId: prod.id,
        productName: prod.name,
        batchNumber: batchForm.batchNumber.trim(),
        expiryDate: batchForm.expiryDate,
        quantity: Number(batchForm.quantity),
        minimumStockLevel: prod.minimumStock,
        unitCost: Number(batchForm.unitCost) || prod.costPrice,
        warehouseLocation: batchForm.warehouseLocation.trim() || null,
      });
      onToast(`Added batch ${batchForm.batchNumber.trim()} for ${prod.name}.`);
      setAddBatchOpen(false);
      await loadInventory();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Unable to add batch.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const stockColumns: ColumnDef<ProductStockSummaryDto>[] = [
    {
      key: 'sku',
      header: 'SKU',
      render: (s) => (
        <span className="font-mono text-xs font-semibold text-[#1E396A] dark:text-sky-300">
          {productById[s.productId]?.sku || '—'}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'Product Name',
      render: (s) => (
        <span className="font-semibold text-slate-900 dark:text-white">{s.productName}</span>
      ),
    },
    {
      key: 'qty',
      header: 'Available Stock',
      align: 'right',
      render: (s) => (
        <span className="font-semibold tabular-nums dark:text-slate-200">
          {s.availableNonExpiredQuantity} {productById[s.productId]?.unit || 'Units'}
        </span>
      ),
    },
    {
      key: 'min',
      header: 'Reorder Level',
      align: 'right',
      render: (s) => (
        <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
          {s.minimumStockLevel}
        </span>
      ),
    },
    {
      key: 'expiry',
      header: 'Nearest Expiry',
      render: (s) => (
        <span className="text-xs tabular-nums text-slate-600 dark:text-slate-300">
          {s.nearestExpiryDate || '—'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (s) => (
        <StatusLabel
          label={
            s.availableNonExpiredQuantity === 0
              ? 'Out of Stock'
              : s.isLowStock
              ? 'Low Stock'
              : 'Active'
          }
        />
      ),
    },
    {
      key: 'action',
      header: 'Actions',
      align: 'right',
      render: (s) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setViewStockProd(s)}
            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            title="View stock summary"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => openAdjustFor(s)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-xs font-medium text-[#1E396A] dark:text-sky-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              title="Quick stock adjustment"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Adjust
            </button>
          )}
        </div>
      ),
    },
  ];

  const movementColumns: ColumnDef<StockMovementDto>[] = [
    {
      key: 'date',
      header: 'Timestamp',
      render: (m) => (
        <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
          {new Date(m.occurredAtUtc).toLocaleString()}
        </span>
      ),
    },
    {
      key: 'prod',
      header: 'Product',
      render: (m) => (
        <span className="text-xs font-semibold text-slate-900 dark:text-white">
          {m.productName}
        </span>
      ),
    },
    {
      key: 'batch',
      header: 'Batch #',
      render: (m) => (
        <span className="font-mono text-xs text-slate-600 dark:text-slate-300">{m.batchNumber}</span>
      ),
    },
    {
      key: 'type',
      header: 'Movement Type',
      render: (m) => (
        <span className="text-xs font-medium text-[#1E396A] dark:text-sky-300">
          {m.movementType}
        </span>
      ),
    },
    {
      key: 'qty',
      header: 'Qty Delta',
      align: 'right',
      render: (m) => (
        <span
          className={`text-xs font-bold tabular-nums ${
            m.quantityDelta >= 0
              ? 'text-[#16A34A] dark:text-emerald-400'
              : 'text-[#DC2626] dark:text-red-400'
          }`}
        >
          {m.quantityDelta >= 0 ? `+${m.quantityDelta}` : m.quantityDelta}
        </span>
      ),
    },
    {
      key: 'ref',
      header: 'Reference',
      render: (m) => (
        <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
          {m.referenceNumber}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Details',
      align: 'right',
      render: (m) => (
        <button
          type="button"
          onClick={() => setViewMovement(m)}
          className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          title="View movement"
        >
          <Eye className="h-3.5 w-3.5" />
        </button>
      ),
    },
  ];

  if (loading) return <LoadingPanel message="Loading stock levels and movements..." />;
  if (error) return <ErrorRetryPanel message={error} onRetry={() => void loadInventory()} />;

  const adjustBatches = adjustProduct
    ? batches.filter((b) => b.productId === adjustProduct.productId)
    : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('stock')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
              tab === 'stock'
                ? 'bg-[#1E396A] text-white'
                : 'bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Current Stock ({stockList.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('low')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
              tab === 'low'
                ? 'bg-[#F05D21] text-white'
                : 'bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Low Stock Alerts ({lowStockList.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('movements')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
              tab === 'movements'
                ? 'bg-[#1E396A] text-white'
                : 'bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Stock Movements ({movements.length})
          </button>
        </div>

        {canManage && products.length > 0 && (
          <button
            type="button"
            onClick={() => {
              const first = products[0];
              setBatchForm({
                productId: first?.id || '',
                batchNumber: '',
                expiryDate: '',
                quantity: '',
                unitCost: first ? String(first.costPrice) : '',
                warehouseLocation: tenantScope === 'pharmacy' ? 'Main Shelf' : 'Zone A',
              });
              setAddBatchOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold"
          >
            <Plus className="h-4 w-4" />
            Receive Stock Batch
          </button>
        )}
      </div>

      {tab === 'movements' ? (
        <DataTable
          data={movements}
          columns={movementColumns}
          keyExtractor={(m) => m.id}
          searchPlaceholder="Search product, batch, reference, note..."
          searchFilter={(m, q) =>
            m.productName.toLowerCase().includes(q) ||
            m.batchNumber.toLowerCase().includes(q) ||
            m.referenceNumber.toLowerCase().includes(q) ||
            m.note.toLowerCase().includes(q)
          }
          emptyMessage="No stock movements recorded yet."
        />
      ) : (
        <DataTable
          data={tab === 'low' ? lowStockList : stockList}
          columns={stockColumns}
          keyExtractor={(s) => s.productId}
          searchPlaceholder="Search product name or SKU..."
          searchFilter={(s, q) =>
            s.productName.toLowerCase().includes(q) ||
            (productById[s.productId]?.sku || '').toLowerCase().includes(q)
          }
          emptyMessage="No inventory stock records found."
        />
      )}

      {/* Adjust Stock Modal */}
      <Modal
        open={adjustProduct !== null}
        onClose={() => setAdjustProduct(null)}
        title="Batch Stock Adjustment"
        subtitle={adjustProduct ? adjustProduct.productName : ''}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAdjustProduct(null)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting || !adjustBatchId || !Number(qtyDelta) || !adjustNote.trim()}
              onClick={() => void handleAdjust()}
              className="px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold disabled:opacity-40"
            >
              {submitting ? 'Applying...' : 'Apply Adjustment'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {adjustBatches.length === 0 ? (
            <p className="text-xs text-[#D97706] dark:text-amber-400">
              No batches exist for this product yet. Receive a batch first before adjusting quantities.
            </p>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Target Batch *
                </label>
                <select
                  value={adjustBatchId}
                  onChange={(e) => setAdjustBatchId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628]"
                >
                  {adjustBatches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.batchNumber} (Qty: {b.quantityOnHand}, Exp: {b.expiryDate})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Quantity Delta (negative for write-off, positive for surplus)
                </label>
                <input
                  type="number"
                  value={qtyDelta}
                  onChange={(e) => setQtyDelta(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Adjustment Reason *
                </label>
                <input
                  type="text"
                  value={adjustNote}
                  onChange={(e) => setAdjustNote(e.target.value)}
                  placeholder="e.g. Physical recount or damaged packaging"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </>
          )}
        </div>
      </Modal>

      {/* Add Batch Modal */}
      <Modal
        open={addBatchOpen}
        onClose={() => setAddBatchOpen(false)}
        title="Receive Inventory Batch"
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddBatchOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                submitting ||
                !batchForm.productId ||
                !batchForm.batchNumber.trim() ||
                !batchForm.expiryDate ||
                !(Number(batchForm.quantity) > 0)
              }
              onClick={() => void handleAddBatch()}
              className="px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold disabled:opacity-40"
            >
              {submitting ? 'Saving...' : 'Save Batch'}
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Product *
            </label>
            <select
              value={batchForm.productId}
              onChange={(e) => {
                const p = productById[e.target.value];
                setBatchForm({
                  ...batchForm,
                  productId: e.target.value,
                  unitCost: p ? String(p.costPrice) : batchForm.unitCost,
                });
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628]"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Batch Number *
              </label>
              <input
                type="text"
                value={batchForm.batchNumber}
                onChange={(e) => setBatchForm({ ...batchForm, batchNumber: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Expiry Date *
              </label>
              <input
                type="date"
                value={batchForm.expiryDate}
                onChange={(e) => setBatchForm({ ...batchForm, expiryDate: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Quantity *
              </label>
              <input
                type="number"
                value={batchForm.quantity}
                onChange={(e) => setBatchForm({ ...batchForm, quantity: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Unit Cost ($)
              </label>
              <input
                type="number"
                step="0.01"
                value={batchForm.unitCost}
                onChange={(e) => setBatchForm({ ...batchForm, unitCost: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Warehouse / Shelf Location
            </label>
            <input
              type="text"
              value={batchForm.warehouseLocation}
              onChange={(e) => setBatchForm({ ...batchForm, warehouseLocation: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
        </div>
      </Modal>

      {/* View Stock Summary Modal */}
      <Modal
        open={viewStockProd !== null}
        onClose={() => setViewStockProd(null)}
        title={viewStockProd?.productName || 'Inventory Details'}
        subtitle={viewStockProd ? productById[viewStockProd.productId]?.sku || '' : ''}
      >
        {viewStockProd && (
          <div className="grid sm:grid-cols-2 gap-4 text-xs">
            <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
              <p className="text-slate-500 dark:text-slate-400">Available Non-Expired Qty</p>
              <p className="font-bold text-base text-[#1E396A] dark:text-sky-300 mt-0.5 tabular-nums">
                {viewStockProd.availableNonExpiredQuantity}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
              <p className="text-slate-500 dark:text-slate-400">Total Quantity On Hand</p>
              <p className="font-bold text-base text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {viewStockProd.totalQuantityOnHand}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
              <p className="text-slate-500 dark:text-slate-400">Minimum Reorder Level</p>
              <p className="font-bold text-base text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {viewStockProd.minimumStockLevel}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
              <p className="text-slate-500 dark:text-slate-400">Nearest Expiry Date</p>
              <p className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5 tabular-nums">
                {viewStockProd.nearestExpiryDate || '—'}
              </p>
            </div>
          </div>
        )}
      </Modal>

      {/* View Movement Modal */}
      <Modal
        open={viewMovement !== null}
        onClose={() => setViewMovement(null)}
        title="Stock Movement Audit Record"
        subtitle={viewMovement ? `${viewMovement.referenceNumber} · ${viewMovement.batchNumber}` : ''}
        maxWidthClass="max-w-md"
      >
        {viewMovement && (
          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
              <p className="text-slate-500 dark:text-slate-400">Product</p>
              <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                {viewMovement.productName}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
                <p className="text-slate-500 dark:text-slate-400">Movement Type</p>
                <p className="font-semibold text-[#1E396A] dark:text-sky-300 mt-0.5">
                  {viewMovement.movementType}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
                <p className="text-slate-500 dark:text-slate-400">Delta / Balance After</p>
                <p className="font-bold tabular-nums mt-0.5 dark:text-white">
                  {viewMovement.quantityDelta >= 0
                    ? `+${viewMovement.quantityDelta}`
                    : viewMovement.quantityDelta}{' '}
                  (Bal: {viewMovement.balanceAfter})
                </p>
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
              <p className="text-slate-500 dark:text-slate-400">Audit Note</p>
              <p className="text-slate-700 dark:text-slate-200 mt-0.5">
                {viewMovement.note || '—'}
              </p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export const BatchExpiryView: React.FC<{
  tenantScope: TenantScope;
  onToast?: (msg: string, type?: 'success' | 'error') => void;
}> = () => {
  const [batches, setBatches] = useState<InventoryBatchDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Valid' | 'Near Expiry' | 'Expired'>(
    'All'
  );
  const [viewingBatch, setViewingBatch] = useState<InventoryBatchDto | null>(null);

  const loadBatches = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const page = await inventoryService.getBatches({ page: 1, pageSize: 200 });
      setBatches(page.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load batch expiry records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBatches();
  }, [loadBatches]);

  const filteredBatches = useMemo(
    () =>
      batches.filter((b) => {
        if (statusFilter === 'All') return true;
        return normalizeExpiryStatusLabel(b.expiryStatus) === statusFilter;
      }),
    [batches, statusFilter]
  );

  const columns: ColumnDef<InventoryBatchDto>[] = [
    {
      key: 'batch',
      header: 'Batch Number',
      render: (b) => (
        <span className="font-mono text-xs font-semibold text-[#1E396A] dark:text-sky-300">
          {b.batchNumber}
        </span>
      ),
    },
    {
      key: 'product',
      header: 'Product Name',
      render: (b) => (
        <span className="font-semibold text-slate-900 dark:text-white">{b.productName}</span>
      ),
    },
    {
      key: 'location',
      header: 'Location',
      render: (b) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">
          {b.warehouseLocation || '—'}
        </span>
      ),
    },
    {
      key: 'exp',
      header: 'Expiry Date',
      render: (b) => (
        <span className="text-xs font-medium tabular-nums text-slate-800 dark:text-slate-200">
          {b.expiryDate}
        </span>
      ),
    },
    {
      key: 'qty',
      header: 'Available Qty',
      align: 'right',
      render: (b) => (
        <span className="text-xs font-semibold tabular-nums dark:text-slate-200">
          {b.quantityOnHand}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Expiry Status',
      render: (b) => <StatusLabel label={normalizeExpiryStatusLabel(b.expiryStatus)} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (b) => (
        <button
          type="button"
          onClick={() => setViewingBatch(b)}
          className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          title="View batch"
        >
          <Eye className="h-3.5 w-3.5" />
        </button>
      ),
    },
  ];

  if (loading) return <LoadingPanel message="Loading batch and expiry tracking records..." />;
  if (error) return <ErrorRetryPanel message={error} onRetry={() => void loadBatches()} />;

  return (
    <div className="space-y-4">
      <DataTable
        data={filteredBatches}
        columns={columns}
        keyExtractor={(b) => b.id}
        searchPlaceholder="Search batch number, product name, location..."
        searchFilter={(b, q) =>
          b.batchNumber.toLowerCase().includes(q) ||
          b.productName.toLowerCase().includes(q) ||
          (b.warehouseLocation || '').toLowerCase().includes(q)
        }
        emptyMessage="No inventory batches match this filter."
        toolbarExtra={
          <div className="flex items-center gap-1 p-1 bg-[#F4F6F9] dark:bg-[#0D1628] rounded-lg">
            {(['All', 'Near Expiry', 'Expired', 'Valid'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  statusFilter === st
                    ? 'bg-white dark:bg-[#1E396A] text-[#1E396A] dark:text-white shadow-xs font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        }
      />

      <Modal
        open={viewingBatch !== null}
        onClose={() => setViewingBatch(null)}
        title={`Batch ${viewingBatch?.batchNumber || ''}`}
        subtitle={viewingBatch?.productName}
        maxWidthClass="max-w-md"
      >
        {viewingBatch && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
              <span className="text-slate-500 dark:text-slate-400">Expiry Status</span>
              <StatusLabel label={normalizeExpiryStatusLabel(viewingBatch.expiryStatus)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
                <p className="text-slate-500 dark:text-slate-400">Quantity On Hand</p>
                <p className="font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {viewingBatch.quantityOnHand}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
                <p className="text-slate-500 dark:text-slate-400">Expiry Date</p>
                <p className="font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {viewingBatch.expiryDate}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
                <p className="text-slate-500 dark:text-slate-400">Location</p>
                <p className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                  {viewingBatch.warehouseLocation || '—'}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
                <p className="text-slate-500 dark:text-slate-400">Received Date</p>
                <p className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums mt-0.5">
                  {viewingBatch.receivedDate}
                </p>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
