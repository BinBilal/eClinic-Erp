import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Eye,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  XCircle,
} from 'lucide-react';
import { ErrorRetryPanel, LoadingPanel } from '../../components/ui/AsyncState';
import { ColumnDef, DataTable } from '../../components/ui/DataTable';
import { DeleteConfirmModal } from '../../components/ui/DeleteConfirmModal';
import { Modal } from '../../components/ui/Modal';
import { StatusLabel } from '../../components/ui/StatusLabel';
import { ApiError } from '../../core/api/apiClient';
import {
  customersService,
  inventoryService,
  pharmacyService,
  productsService,
  salesService,
} from '../../core/api/services';
import type {
  CustomerDto,
  ProductDto,
  ProductStockSummaryDto,
  SaleInvoiceDto,
} from '../../core/api/services/types';
import { useAuth } from '../../core/auth/AuthContext';
import { PERMISSIONS } from '../../core/permissions/permissions';
import { PaymentMethod } from '../../types/erp';

interface PharmacyPosViewProps {
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

interface CartLine {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  discount: number;
}

export const PharmacyPosView: React.FC<PharmacyPosViewProps> = ({ onToast }) => {
  const { can } = useAuth();
  const canCreateSale = can(PERMISSIONS.SALES_CREATE) || can(PERMISSIONS.SALES_MANAGE);
  const canManageSales = can(PERMISSIONS.SALES_MANAGE);

  const [viewMode, setViewMode] = useState<'pos' | 'history'>('pos');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');

  const [products, setProducts] = useState<ProductDto[]>([]);
  const [stockMap, setStockMap] = useState<Record<string, ProductStockSummaryDto>>({});
  const [customers, setCustomers] = useState<CustomerDto[]>([]);
  const [sales, setSales] = useState<SaleInvoiceDto[]>([]);
  const [pharmacyName, setPharmacyName] = useState('Pharmacy Dispensary');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerId, setCustomerId] = useState<string>(''); // '' = Walk-in
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [orderDiscount, setOrderDiscount] = useState('0');
  const [submittingSale, setSubmittingSale] = useState(false);

  const [completedReceipt, setCompletedReceipt] = useState<SaleInvoiceDto | null>(null);
  const [paymentTargetSale, setPaymentTargetSale] = useState<SaleInvoiceDto | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentTxMethod, setPaymentTxMethod] = useState<PaymentMethod>('Cash');
  const [recordingPayment, setRecordingPayment] = useState(false);
  const [voidTargetSale, setVoidTargetSale] = useState<SaleInvoiceDto | null>(null);

  const loadPosData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [prodRes, stockRes, custRes, salesRes, profile] = await Promise.all([
        productsService.list({ activeOnly: true, pageSize: 200 }),
        inventoryService.getStockSummary(),
        customersService.list({ pageSize: 200 }),
        salesService.list({ pageSize: 100 }),
        pharmacyService.getProfile().catch(() => null),
      ]);
      setProducts(prodRes.items);
      const map: Record<string, ProductStockSummaryDto> = {};
      for (const s of stockRes) {
        map[s.productId] = s;
      }
      setStockMap(map);
      setCustomers(custRes.items);
      setSales(salesRes.items);
      if (profile?.pharmacyName) {
        setPharmacyName(profile.pharmacyName);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load POS catalog and sales.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPosData();
  }, [loadPosData]);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(products.map((p) => p.category).filter(Boolean)))],
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchCat = category === 'All' || p.category === category;
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.genericName.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [products, category, search]);

  const getAvailableQty = (productId: string) =>
    stockMap[productId]?.availableNonExpiredQuantity ?? 0;

  const addToCart = (product: ProductDto) => {
    if (!canCreateSale) return;
    const available = getAvailableQty(product.id);
    if (available <= 0) {
      onToast(`${product.name} has no available non-expired stock.`, 'error');
      return;
    }
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        if (existing.quantity >= available) {
          onToast(`Maximum available stock (${available}) reached for ${product.name}.`, 'error');
          return prev;
        }
        return prev.map((i) =>
          i.productId === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          productName: product.name,
          quantity: 1,
          unitPrice: product.sellPrice,
          discount: 0,
        },
      ];
    });
  };

  const updateCartQty = (productId: string, delta: number) => {
    const available = getAvailableQty(productId);
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          if (nextQty > available) {
            onToast(`Only ${available} units available in non-expired stock.`, 'error');
            return item;
          }
          return { ...item, quantity: nextQty };
        })
        .filter((x): x is CartLine => x !== null)
    );
  };

  const subtotal = cart.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  const parsedDiscount = Math.min(subtotal, Math.max(0, Number(orderDiscount) || 0));
  const total = Math.max(0, subtotal - parsedDiscount);

  const handleCheckout = async () => {
    if (cart.length === 0 || !canCreateSale) return;
    const selectedCustomer = customers.find((c) => c.id === customerId) || null;
    if (paymentMethod === 'Credit' && !selectedCustomer) {
      onToast('Select a registered customer before issuing a credit sale.', 'error');
      return;
    }

    setSubmittingSale(true);
    try {
      const created = await salesService.create({
        customerId: selectedCustomer ? selectedCustomer.id : null,
        customerName: selectedCustomer ? selectedCustomer.fullName : 'Walk-in Customer',
        paymentMethod,
        amountPaid: paymentMethod === 'Credit' ? 0 : total,
        invoiceDiscount: parsedDiscount,
        items: cart,
      });
      setCompletedReceipt(created);
      setCart([]);
      setOrderDiscount('0');
      onToast(`Sale ${created.invoiceNumber} completed ($${created.grandTotal.toFixed(2)}).`);
      await loadPosData();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Unable to complete sale.', 'error');
    } finally {
      setSubmittingSale(false);
    }
  };

  const handleRecordPayment = async () => {
    if (!paymentTargetSale) return;
    const amount = Number(paymentAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      onToast('Enter a valid positive payment amount.', 'error');
      return;
    }
    setRecordingPayment(true);
    try {
      await salesService.recordPayment(paymentTargetSale.id, amount, paymentTxMethod);
      onToast(`Recorded $${amount.toFixed(2)} payment for ${paymentTargetSale.invoiceNumber}.`);
      setPaymentTargetSale(null);
      await loadPosData();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Unable to record payment.', 'error');
    } finally {
      setRecordingPayment(false);
    }
  };

  const historyColumns: ColumnDef<SaleInvoiceDto>[] = [
    {
      key: 'inv',
      header: 'Invoice #',
      render: (s) => (
        <span className="font-mono text-xs font-semibold text-[#1E396A] dark:text-sky-300">
          {s.invoiceNumber}
        </span>
      ),
    },
    {
      key: 'date',
      header: 'Date',
      render: (s) => (
        <span className="text-xs tabular-nums text-slate-600 dark:text-slate-300">
          {s.saleDateUtc.slice(0, 10)}
        </span>
      ),
    },
    {
      key: 'cust',
      header: 'Customer',
      render: (s) => (
        <span className="font-medium text-slate-900 dark:text-white">{s.customerName}</span>
      ),
    },
    {
      key: 'items',
      header: 'Items',
      render: (s) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">
          {s.items.map((i) => `${i.productName} ×${i.quantity}`).join(', ')}
        </span>
      ),
    },
    {
      key: 'method',
      header: 'Method',
      render: (s) => (
        <span className="text-xs text-slate-700 dark:text-slate-300">{s.paymentMethod}</span>
      ),
    },
    {
      key: 'total',
      header: 'Total / Due',
      align: 'right',
      render: (s) => (
        <div className="text-right tabular-nums">
          <p className="text-xs font-bold text-[#1E396A] dark:text-sky-300">
            ${s.grandTotal.toFixed(2)}
          </p>
          {s.balanceDue > 0 && (
            <p className="text-[11px] text-[#D97706] dark:text-amber-400">
              Due ${s.balanceDue.toFixed(2)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (s) => <StatusLabel label={s.paymentStatus} />,
    },
    {
      key: 'receipt',
      header: 'Actions',
      align: 'right',
      render: (s) => (
        <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
          <button
            type="button"
            title="View Receipt"
            onClick={() => setCompletedReceipt(s)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-xs font-medium text-[#1E396A] dark:text-sky-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Eye className="h-3.5 w-3.5" />
            Receipt
          </button>
          {canManageSales && s.balanceDue > 0 && s.paymentStatus !== 'Voided' && (
            <button
              type="button"
              onClick={() => {
                setPaymentTargetSale(s);
                setPaymentAmount(s.balanceDue.toFixed(2));
                setPaymentTxMethod('Cash');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-[#0D1628] text-xs font-medium text-[#16A34A] dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
            >
              <CreditCard className="h-3.5 w-3.5" />
              Pay
            </button>
          )}
          {canManageSales && s.paymentStatus !== 'Voided' && (
            <button
              type="button"
              title="Void Sale"
              onClick={() => setVoidTargetSale(s)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#0D1628] text-xs font-medium text-[#DC2626] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
            >
              <XCircle className="h-3.5 w-3.5" />
              Void
            </button>
          )}
        </div>
      ),
    },
  ];

  if (loading) {
    return <LoadingPanel label="Loading pharmacy POS terminal..." />;
  }

  if (error) {
    return <ErrorRetryPanel message={error} onRetry={loadPosData} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setViewMode('pos')}
            className={`px-4 py-1.5 rounded-md text-xs font-semibold ${
              viewMode === 'pos'
                ? 'bg-[#F05D21] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#1E396A] dark:hover:text-white'
            }`}
          >
            Point of Sale Terminal
          </button>
          <button
            type="button"
            onClick={() => setViewMode('history')}
            className={`px-4 py-1.5 rounded-md text-xs font-semibold ${
              viewMode === 'history'
                ? 'bg-[#1E396A] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#1E396A] dark:hover:text-white'
            }`}
          >
            Sales History ({sales.length})
          </button>
        </div>
      </div>

      {viewMode === 'history' ? (
        <DataTable
          data={sales}
          columns={historyColumns}
          keyExtractor={(s) => s.id}
          searchPlaceholder="Search invoice #, customer, payment method..."
          emptyMessage="No pharmacy sales invoices recorded yet."
          searchFilter={(s, q) =>
            s.invoiceNumber.toLowerCase().includes(q) ||
            s.customerName.toLowerCase().includes(q) ||
            s.paymentMethod.toLowerCase().includes(q)
          }
        />
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Product Catalog Picker */}
          <div className="lg:col-span-7 bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search medicine by name, generic, or SKU..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-[#F4F6F9] dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#396BA4] focus:bg-white dark:focus:bg-[#0D1628] dark:text-white"
                />
              </div>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] text-slate-700 dark:text-slate-200"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c === 'All' ? 'All Categories' : c}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 max-h-[540px] overflow-y-auto pr-1">
              {filteredProducts.map((p) => {
                const available = getAvailableQty(p.id);
                const out = available <= 0;
                const low = stockMap[p.id]?.isLowStock ?? available <= p.minimumStock;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={out || !canCreateSale}
                    onClick={() => addToCart(p)}
                    className={`text-left p-3.5 rounded-xl border transition-colors ${
                      out || !canCreateSale
                        ? 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1628]/50 opacity-55 cursor-not-allowed'
                        : 'border-slate-200 dark:border-slate-800 hover:border-[#F05D21] dark:hover:border-[#F05D21] bg-white dark:bg-[#0D1628]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-[11px] text-slate-400">{p.sku}</span>
                      <span className="text-sm font-bold text-[#1E396A] dark:text-sky-300 tabular-nums">
                        ${p.sellPrice.toFixed(2)}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white line-clamp-1">
                      {p.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {p.genericName}
                    </p>
                    <div className="mt-2.5 flex items-center justify-between text-[11px]">
                      <span
                        className={`font-medium tabular-nums ${
                          low
                            ? 'text-[#D97706] dark:text-amber-400'
                            : 'text-[#16A34A] dark:text-emerald-400'
                        }`}
                      >
                        Available: {available} {p.unit}
                      </span>
                      <span className="text-[#F05D21] font-semibold">+ Add</span>
                    </div>
                  </button>
                );
              })}
              {filteredProducts.length === 0 && (
                <div className="sm:col-span-2 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No active medicines found. Add products and receive stock batches to begin dispensing.
                </div>
              )}
            </div>
          </div>

          {/* Interactive Cart & Checkout */}
          <div className="lg:col-span-5 bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-[#F05D21]" />
                <h2 className="text-sm font-bold text-[#1E396A] dark:text-white">
                  Current Dispensing Cart
                </h2>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-xs text-[#DC2626] dark:text-red-400 hover:underline"
                >
                  Clear Cart
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Customer
              </label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              >
                <option value="">Walk-in Customer (Cash / Mobile)</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ({c.customerType})
                  </option>
                ))}
              </select>
            </div>

            {cart.length === 0 ? (
              <div className="py-10 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Cart is empty
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  Select medicines from the left catalog to begin checkout.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-64 overflow-y-auto">
                {cart.map((item) => (
                  <div
                    key={item.productId}
                    className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-transparent dark:border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {item.productName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        ${item.unitPrice.toFixed(2)} each
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.productId, -1)}
                        className="h-6 w-6 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111B2E] flex items-center justify-center text-slate-700 dark:text-slate-200"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-6 text-center text-xs font-bold tabular-nums dark:text-white">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.productId, 1)}
                        className="h-6 w-6 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111B2E] flex items-center justify-center text-slate-700 dark:text-slate-200"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.productId, -item.quantity)}
                        className="ml-1 text-slate-400 hover:text-[#DC2626] dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <span className="w-16 text-right text-xs font-bold text-[#1E396A] dark:text-sky-300 tabular-nums">
                      ${(item.quantity * item.unitPrice).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Discount ($)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={orderDiscount}
                  onChange={(e) => setOrderDiscount(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Payment Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
                >
                  <option value="Cash">Cash</option>
                  <option value="EVC Plus">EVC Plus</option>
                  <option value="Zaad">Zaad</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Credit">Customer Credit</option>
                </select>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#F4F6F9] dark:bg-[#0D1628] border border-transparent dark:border-slate-800 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Subtotal</span>
                <span className="tabular-nums font-medium">${subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Discount</span>
                <span className="tabular-nums font-medium">-${parsedDiscount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-base font-bold text-[#1E396A] dark:text-white pt-2 border-t border-slate-200 dark:border-slate-800">
                <span>Total Payable</span>
                <span className="tabular-nums">${total.toFixed(2)}</span>
              </div>
            </div>

            <button
              type="button"
              disabled={cart.length === 0 || submittingSale || !canCreateSale}
              onClick={handleCheckout}
              className="w-full py-3 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-sm font-semibold transition-colors disabled:opacity-40"
            >
              {submittingSale ? 'Processing Sale...' : 'Complete Sale & Print Receipt'}
            </button>
          </div>
        </div>
      )}

      {/* Sale Confirmation Receipt Modal */}
      <Modal
        open={completedReceipt !== null}
        onClose={() => setCompletedReceipt(null)}
        title="Sale Receipt"
        subtitle={
          completedReceipt
            ? `${completedReceipt.invoiceNumber} · ${completedReceipt.saleDateUtc.slice(0, 10)}`
            : ''
        }
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-[#1E396A] dark:text-sky-300 bg-white dark:bg-[#0D1628]"
            >
              Print Receipt
            </button>
            <button
              type="button"
              onClick={() => setCompletedReceipt(null)}
              className="px-4 py-2 rounded-lg bg-[#1E396A] text-white text-xs font-semibold"
            >
              Done
            </button>
          </>
        }
      >
        {completedReceipt && (
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900/60 flex items-center gap-2 text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 text-[#16A34A] dark:text-emerald-400 shrink-0" />
              <span>Receipt #{completedReceipt.receiptNumber} · Inventory FEFO batch balances updated.</span>
            </div>

            <div className="space-y-1">
              <p className="font-bold text-[#1E396A] dark:text-white text-sm">{pharmacyName}</p>
              <p className="text-slate-500 dark:text-slate-400">
                Customer: {completedReceipt.customerName}
              </p>
              <p className="text-slate-500 dark:text-slate-400">
                Payment: {completedReceipt.paymentMethod} ({completedReceipt.paymentStatus})
              </p>
            </div>

            <div className="border-y border-slate-200 dark:border-slate-800 py-2.5 space-y-1.5">
              {completedReceipt.items.map((item) => (
                <div key={item.id} className="flex justify-between gap-2 dark:text-slate-200">
                  <span>
                    {item.productName} ×{item.quantity}
                  </span>
                  <span className="font-semibold tabular-nums">${item.lineTotal.toFixed(2)}</span>
                </div>
              ))}
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Subtotal</span>
                <span className="tabular-nums">${completedReceipt.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Discount</span>
                <span className="tabular-nums">-${completedReceipt.discountTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-[#1E396A] dark:text-white pt-1">
                <span>Grand Total</span>
                <span className="tabular-nums">${completedReceipt.grandTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Amount Paid / Balance Due</span>
                <span className="tabular-nums">
                  ${completedReceipt.amountPaid.toFixed(2)} / ${completedReceipt.balanceDue.toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={paymentTargetSale !== null}
        onClose={() => setPaymentTargetSale(null)}
        title={`Record Payment — ${paymentTargetSale?.invoiceNumber || ''}`}
        subtitle={
          paymentTargetSale
            ? `${paymentTargetSale.customerName} · Remaining Balance $${paymentTargetSale.balanceDue.toFixed(2)}`
            : ''
        }
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPaymentTargetSale(null)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={recordingPayment}
              onClick={handleRecordPayment}
              className="px-4 py-2 rounded-lg bg-[#16A34A] hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40"
            >
              {recordingPayment ? 'Saving...' : 'Confirm Payment'}
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Payment Amount ($)
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Payment Method
            </label>
            <select
              value={paymentTxMethod}
              onChange={(e) => setPaymentTxMethod(e.target.value as PaymentMethod)}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
            >
              <option value="Cash">Cash</option>
              <option value="EVC Plus">EVC Plus</option>
              <option value="Zaad">Zaad</option>
              <option value="Bank Transfer">Bank Transfer</option>
            </select>
          </div>
        </div>
      </Modal>

      <DeleteConfirmModal
        open={voidTargetSale !== null}
        onClose={() => setVoidTargetSale(null)}
        title="Void Pharmacy Sale Invoice"
        recordType="Pharmacy Sale"
        recordLabel={
          voidTargetSale
            ? `${voidTargetSale.invoiceNumber} · ${voidTargetSale.customerName} ($${voidTargetSale.grandTotal.toFixed(2)})`
            : ''
        }
        isSoftDelete
        warningMessage="Voiding reverses dispensed stock back to inventory batches, adjusts customer receivable balance, and marks the invoice as Voided in the audit trail."
        onConfirm={async () => {
          if (!voidTargetSale) return;
          try {
            await salesService.voidSale(voidTargetSale.id);
            onToast(`Voided invoice ${voidTargetSale.invoiceNumber}.`);
            setVoidTargetSale(null);
            await loadPosData();
          } catch (err) {
            onToast(err instanceof ApiError ? err.message : 'Unable to void sale.', 'error');
          }
        }}
      />
    </div>
  );
};
