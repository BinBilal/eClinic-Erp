import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  CreditCard,
  Eye,
  Minus,
  Plus,
  Printer,
  Search,
  ShoppingCart,
  Trash2,
  UserPlus,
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
  pharmaceuticalService,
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
import { PaymentMethod, PaymentStatus } from '../../types/erp';

interface PharmaceuticalSalesViewProps {
  onToast: (msg: string, type?: 'success' | 'error') => void;
  onOpenReports?: () => void;
}

interface CartLine {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  discount: number;
}

export const PharmaceuticalSalesView: React.FC<PharmaceuticalSalesViewProps> = ({
  onToast,
  onOpenReports,
}) => {
  const { can } = useAuth();
  const canCreateSale = can(PERMISSIONS.SALES_CREATE) || can(PERMISSIONS.SALES_MANAGE);
  const canManageSales = can(PERMISSIONS.SALES_MANAGE);
  const canManageCustomers = can(PERMISSIONS.CUSTOMERS_MANAGE);

  const [viewMode, setViewMode] = useState<'pos' | 'history'>('pos');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');

  const [products, setProducts] = useState<ProductDto[]>([]);
  const [stockMap, setStockMap] = useState<Record<string, ProductStockSummaryDto>>({});
  const [customers, setCustomers] = useState<CustomerDto[]>([]);
  const [sales, setSales] = useState<SaleInvoiceDto[]>([]);
  const [companyName, setCompanyName] = useState('Pharmaceutical Supply');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Bank Transfer');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Paid');
  const [partialPaidInput, setPartialPaidInput] = useState('0');
  const [orderDiscount, setOrderDiscount] = useState('0');
  const [submittingSale, setSubmittingSale] = useState(false);

  const [completedInvoice, setCompletedInvoice] = useState<SaleInvoiceDto | null>(null);
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [custForm, setCustForm] = useState({
    fullName: '',
    customerType: 'Pharmacy',
    phone: '',
    email: '',
    address: '',
  });

  const [paymentTarget, setPaymentTarget] = useState<SaleInvoiceDto | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentTxMethod, setPaymentTxMethod] = useState<PaymentMethod>('Bank Transfer');
  const [recordingPayment, setRecordingPayment] = useState(false);
  const [voidTarget, setVoidTarget] = useState<SaleInvoiceDto | null>(null);

  const loadSalesData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [prodRes, stockRes, custRes, salesRes, profile] = await Promise.all([
        productsService.list({ activeOnly: true, pageSize: 200 }),
        inventoryService.getStockSummary(),
        customersService.list({ pageSize: 200 }),
        salesService.list({ pageSize: 100 }),
        pharmaceuticalService.getProfile().catch(() => null),
      ]);
      setProducts(prodRes.items);
      const map: Record<string, ProductStockSummaryDto> = {};
      for (const s of stockRes) {
        map[s.productId] = s;
      }
      setStockMap(map);
      setCustomers(custRes.items);
      if (custRes.items.length > 0) {
        setCustomerId((prev) =>
          custRes.items.some((c) => c.id === prev) ? prev : custRes.items[0].id
        );
      }
      setSales(salesRes.items);
      if (profile?.companyName) {
        setCompanyName(profile.companyName);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to load pharmaceutical catalog & invoices.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSalesData();
  }, [loadSalesData]);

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
        p.genericName.toLowerCase().includes(q) ||
        p.manufacturer.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [products, category, search]);

  const getAvailableQty = (productId: string) =>
    stockMap[productId]?.availableNonExpiredQuantity ?? 0;

  const reporting = useMemo(() => {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const activeSales = sales.filter((s) => s.paymentStatus !== 'Voided');
    const todayRevenue = activeSales
      .filter((s) => s.saleDateUtc.startsWith(todayPrefix))
      .reduce((sum, s) => sum + s.grandTotal, 0);
    const totalRevenue = activeSales.reduce((sum, s) => sum + s.grandTotal, 0);
    const creditPending = activeSales.reduce((sum, s) => sum + s.balanceDue, 0);
    return {
      todayRevenue,
      totalRevenue,
      creditPending,
      invoiceCount: activeSales.length,
    };
  }, [sales]);

  const activeCustomer = customers.find((c) => c.id === customerId) || null;

  const addToCart = (product: ProductDto) => {
    if (!canCreateSale) return;
    const available = getAvailableQty(product.id);
    if (available <= 0) {
      onToast(`${product.name} is currently out of non-expired warehouse stock.`, 'error');
      return;
    }
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        if (existing.quantity >= available) {
          onToast(`Maximum available warehouse stock (${available}) reached.`, 'error');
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

  const setCartItemQty = (productId: string, nextQty: number) => {
    const available = getAvailableQty(productId);
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((item) => item.productId !== productId));
      return;
    }
    if (nextQty > available) {
      onToast(`Only ${available} units available in non-expired stock.`, 'error');
      return;
    }
    setCart((prev) =>
      prev.map((item) => (item.productId === productId ? { ...item, quantity: nextQty } : item))
    );
  };

  const subtotal = cart.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  const parsedDiscount = Math.min(subtotal, Math.max(0, Number(orderDiscount) || 0));
  const total = Math.max(0, subtotal - parsedDiscount);

  const handleMethodChange = (method: PaymentMethod) => {
    setPaymentMethod(method);
    if (method === 'Credit') {
      setPaymentStatus('Pending');
    } else if (paymentStatus === 'Pending') {
      setPaymentStatus('Paid');
    }
  };

  const handleCheckout = async () => {
    if (cart.length === 0 || !activeCustomer || !canCreateSale) return;

    const amountPaid =
      paymentStatus === 'Pending' || paymentMethod === 'Credit'
        ? 0
        : paymentStatus === 'Partial'
        ? Math.min(total, Math.max(0, Number(partialPaidInput) || 0))
        : total;

    setSubmittingSale(true);
    try {
      const created = await salesService.create({
        customerId: activeCustomer.id,
        customerName: activeCustomer.fullName,
        paymentMethod,
        amountPaid,
        invoiceDiscount: parsedDiscount,
        items: cart,
      });
      setCompletedInvoice(created);
      setCart([]);
      setOrderDiscount('0');
      setPartialPaidInput('0');
      onToast(
        `Invoice ${created.invoiceNumber} created ($${created.grandTotal.toFixed(2)}). Warehouse stock & financials updated.`
      );
      await loadSalesData();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Unable to create invoice.', 'error');
    } finally {
      setSubmittingSale(false);
    }
  };

  const handleRegisterCustomer = async () => {
    if (!custForm.fullName.trim() || !custForm.phone.trim()) return;
    setSavingCustomer(true);
    try {
      const created = await customersService.create({
        fullName: custForm.fullName.trim(),
        customerType: custForm.customerType,
        phone: custForm.phone.trim(),
        email: custForm.email.trim() || null,
        address: custForm.address.trim() || null,
      });
      setCustomers((prev) => [created, ...prev]);
      setCustomerId(created.id);
      setNewCustomerOpen(false);
      onToast(`Registered customer ${created.fullName} and selected for checkout.`);
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Unable to register customer.', 'error');
    } finally {
      setSavingCustomer(false);
    }
  };

  const handleRecordPayment = async () => {
    if (!paymentTarget) return;
    const amount = Number(paymentAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      onToast('Enter a valid positive payment amount.', 'error');
      return;
    }
    setRecordingPayment(true);
    try {
      await salesService.recordPayment(paymentTarget.id, amount, paymentTxMethod);
      onToast(`Recorded $${amount.toFixed(2)} settlement on ${paymentTarget.invoiceNumber}.`);
      setPaymentTarget(null);
      await loadSalesData();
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
      key: 'client',
      header: 'Business Customer',
      render: (s) => (
        <span className="font-semibold text-slate-900 dark:text-white">{s.customerName}</span>
      ),
    },
    {
      key: 'items',
      header: 'Items Dispatched',
      render: (s) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">
          {s.items.map((i) => `${i.productName} ×${i.quantity}`).join(', ')}
        </span>
      ),
    },
    {
      key: 'method',
      header: 'Payment Method',
      render: (s) => (
        <span className="text-xs text-slate-700 dark:text-slate-300">{s.paymentMethod}</span>
      ),
    },
    {
      key: 'total',
      header: 'Invoice Total / Due',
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
      header: 'Payment Status',
      render: (s) => <StatusLabel label={s.paymentStatus} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (s) => (
        <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
          <button
            type="button"
            title="View Invoice & Receipt"
            onClick={() => setCompletedInvoice(s)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-xs font-medium text-[#1E396A] dark:text-sky-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Eye className="h-3.5 w-3.5" />
            View
          </button>
          {canManageSales && s.balanceDue > 0 && s.paymentStatus !== 'Voided' && (
            <button
              type="button"
              onClick={() => {
                setPaymentTarget(s);
                setPaymentAmount(s.balanceDue.toFixed(2));
                setPaymentTxMethod('Bank Transfer');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-[#0D1628] text-xs font-medium text-[#16A34A] dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
            >
              <CreditCard className="h-3.5 w-3.5" />
              Settle
            </button>
          )}
          {canManageSales && s.paymentStatus !== 'Voided' && (
            <button
              type="button"
              title="Void Invoice"
              onClick={() => setVoidTarget(s)}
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
    return <LoadingPanel label="Loading pharmaceutical warehouse POS..." />;
  }

  if (error) {
    return <ErrorRetryPanel message={error} onRetry={loadSalesData} />;
  }

  return (
    <div className="space-y-4">
      {/* Top Mode Switcher + Live Sales Reporting Strip */}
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

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-3 px-3.5 py-2 rounded-lg bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              Today:{' '}
              <strong className="text-[#1E396A] dark:text-sky-300 tabular-nums">
                ${reporting.todayRevenue.toFixed(2)}
              </strong>
            </span>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <span className="text-slate-500 dark:text-slate-400">
              Total Sales:{' '}
              <strong className="text-[#16A34A] dark:text-emerald-400 tabular-nums">
                ${reporting.totalRevenue.toFixed(2)}
              </strong>
            </span>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <span className="text-slate-500 dark:text-slate-400">
              Open Credit:{' '}
              <strong className="text-[#D97706] dark:text-amber-400 tabular-nums">
                ${reporting.creditPending.toFixed(2)}
              </strong>
            </span>
          </div>
          {onOpenReports && (
            <button
              type="button"
              onClick={onOpenReports}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111B2E] text-xs font-semibold text-[#1E396A] dark:text-sky-300 hover:border-[#396BA4]"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Sales Reports
            </button>
          )}
        </div>
      </div>

      {viewMode === 'history' ? (
        <DataTable
          data={sales}
          columns={historyColumns}
          keyExtractor={(s) => s.id}
          searchPlaceholder="Search invoice #, business client, payment method..."
          emptyMessage="No pharmaceutical invoices recorded yet."
          searchFilter={(s, q) =>
            s.invoiceNumber.toLowerCase().includes(q) ||
            s.customerName.toLowerCase().includes(q) ||
            s.paymentMethod.toLowerCase().includes(q)
          }
        />
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Warehouse Product Catalog Picker */}
          <div className="lg:col-span-7 bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search pharmaceutical SKU, product name, generic, manufacturer..."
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
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                      {p.genericName} · {p.category}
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
                      <span className="text-[#F05D21] font-semibold">+ Add to Cart</span>
                    </div>
                  </button>
                );
              })}
              {filteredProducts.length === 0 && (
                <div className="sm:col-span-2 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No active pharmaceutical warehouse SKUs found.
                </div>
              )}
            </div>
          </div>

          {/* Interactive Pharmaceutical Cart & Checkout */}
          <div className="lg:col-span-5 bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-[#F05D21]" />
                <h2 className="text-sm font-bold text-[#1E396A] dark:text-white">
                  Pharmaceutical Sales Cart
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
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Business Customer *
                </label>
                {canManageCustomers && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustForm({
                        fullName: '',
                        customerType: 'Pharmacy',
                        phone: '',
                        email: '',
                        address: '',
                      });
                      setNewCustomerOpen(true);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#F05D21] hover:underline"
                  >
                    <UserPlus className="h-3 w-3" />
                    Register Customer
                  </button>
                )}
              </div>
              <select
                value={activeCustomer?.id || ''}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              >
                {customers.length === 0 && <option value="">Register a B2B customer first...</option>}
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
                  Sales cart is empty
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  Select pharmaceutical products from the catalog to build an order.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-64 overflow-y-auto">
                {cart.map((item) => (
                  <div
                    key={item.productId}
                    className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-transparent dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {item.productName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        ${item.unitPrice.toFixed(2)} / unit
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setCartItemQty(item.productId, item.quantity - 1)}
                        className="h-6 w-6 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111B2E] flex items-center justify-center text-slate-700 dark:text-slate-200"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <input
                        type="number"
                        min="1"
                        value={item.quantity}
                        onChange={(e) =>
                          setCartItemQty(item.productId, Math.max(1, Number(e.target.value) || 1))
                        }
                        className="w-11 text-center text-xs font-bold tabular-nums py-0.5 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-[#111B2E] dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => setCartItemQty(item.productId, item.quantity + 1)}
                        className="h-6 w-6 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111B2E] flex items-center justify-center text-slate-700 dark:text-slate-200"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCartItemQty(item.productId, 0)}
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

            <div className="grid sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Discount ($)
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={orderDiscount}
                  onChange={(e) => setOrderDiscount(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Payment Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => handleMethodChange(e.target.value as PaymentMethod)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
                >
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cash">Cash</option>
                  <option value="EVC Plus">EVC Plus</option>
                  <option value="Zaad">Zaad</option>
                  <option value="Credit">Credit Terms</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Settlement
                </label>
                <select
                  value={paymentStatus}
                  onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
                >
                  <option value="Paid">Paid</option>
                  <option value="Partial">Partial</option>
                  <option value="Pending">Pending</option>
                </select>
              </div>
            </div>

            {paymentStatus === 'Partial' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Initial Amount Paid ($)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={partialPaidInput}
                  onChange={(e) => setPartialPaidInput(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white tabular-nums"
                />
              </div>
            )}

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
              disabled={cart.length === 0 || !activeCustomer || submittingSale || !canCreateSale}
              onClick={handleCheckout}
              className="w-full py-3 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-sm font-semibold transition-colors disabled:opacity-40"
            >
              {submittingSale ? 'Generating Invoice...' : 'Complete Sale & Generate Invoice'}
            </button>
          </div>
        </div>
      )}

      {/* Quick Register Pharmaceutical Customer Modal */}
      <Modal
        open={newCustomerOpen}
        onClose={() => setNewCustomerOpen(false)}
        title="Register Pharmaceutical Customer"
        subtitle="Creates a new B2B customer account under this Pharmaceutical tenant."
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setNewCustomerOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!custForm.fullName.trim() || !custForm.phone.trim() || savingCustomer}
              onClick={handleRegisterCustomer}
              className="px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold disabled:opacity-40"
            >
              {savingCustomer ? 'Saving...' : 'Save & Select Customer'}
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Business / Customer Name *
              </label>
              <input
                type="text"
                value={custForm.fullName}
                onChange={(e) => setCustForm({ ...custForm, fullName: e.target.value })}
                placeholder="Facility or company name"
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Account Type
              </label>
              <select
                value={custForm.customerType}
                onChange={(e) => setCustForm({ ...custForm, customerType: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              >
                <option value="Pharmacy">Pharmacy</option>
                <option value="Hospital">Hospital</option>
                <option value="Clinic">Clinic</option>
                <option value="Individual">Individual</option>
              </select>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Phone *
              </label>
              <input
                type="tel"
                value={custForm.phone}
                onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
                placeholder="+252..."
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Email
              </label>
              <input
                type="email"
                value={custForm.email}
                onChange={(e) => setCustForm({ ...custForm, email: e.target.value })}
                placeholder="accounts@partner.example"
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Address
            </label>
            <input
              type="text"
              value={custForm.address}
              onChange={(e) => setCustForm({ ...custForm, address: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
            />
          </div>
        </div>
      </Modal>

      {/* Invoice & Receipt Preview Modal */}
      <Modal
        open={completedInvoice !== null}
        onClose={() => setCompletedInvoice(null)}
        title="Pharmaceutical Tax Invoice & Receipt"
        subtitle={
          completedInvoice
            ? `${completedInvoice.invoiceNumber} · ${completedInvoice.saleDateUtc.slice(0, 10)}`
            : ''
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-[#1E396A] dark:text-sky-300 bg-white dark:bg-[#0D1628]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Receipt / Invoice
            </button>
            <button
              type="button"
              onClick={() => setCompletedInvoice(null)}
              className="px-4 py-2 rounded-lg bg-[#1E396A] text-white text-xs font-semibold"
            >
              Done
            </button>
          </>
        }
      >
        {completedInvoice && (
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900/60 flex items-center gap-2 text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 text-[#16A34A] dark:text-emerald-400 shrink-0" />
              <span>Invoice #{completedInvoice.invoiceNumber} · Warehouse stock &amp; ledger synced.</span>
            </div>

            <div className="flex items-start justify-between p-3.5 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-transparent dark:border-slate-800">
              <div>
                <p className="font-bold text-[#1E396A] dark:text-white text-sm">{companyName}</p>
                <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                  Bill To: {completedInvoice.customerName}
                </p>
                <p className="text-slate-500 dark:text-slate-400">
                  Payment: {completedInvoice.paymentMethod} ({completedInvoice.paymentStatus})
                </p>
              </div>
              <StatusLabel label={completedInvoice.paymentStatus} />
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-[#F4F6F9] dark:bg-[#0D1628] border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2">Item</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Unit</th>
                    <th className="px-3 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 dark:text-slate-200">
                  {completedInvoice.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2 font-medium">{item.productName}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{item.quantity}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        ${item.unitPrice.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">
                        ${item.lineTotal.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Subtotal</span>
                <span className="tabular-nums">${completedInvoice.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Discount</span>
                <span className="tabular-nums">-${completedInvoice.discountTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-[#1E396A] dark:text-white pt-1">
                <span>Net Invoice Total</span>
                <span className="tabular-nums">${completedInvoice.grandTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Amount Paid / Balance Due</span>
                <span className="tabular-nums">
                  ${completedInvoice.amountPaid.toFixed(2)} / ${completedInvoice.balanceDue.toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Settle Payment Modal */}
      <Modal
        open={paymentTarget !== null}
        onClose={() => setPaymentTarget(null)}
        title={`Record Settlement — ${paymentTarget?.invoiceNumber || ''}`}
        subtitle={
          paymentTarget
            ? `${paymentTarget.customerName} · Remaining Due $${paymentTarget.balanceDue.toFixed(2)}`
            : ''
        }
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPaymentTarget(null)}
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
              {recordingPayment ? 'Saving...' : 'Confirm Settlement'}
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
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Cash">Cash</option>
              <option value="EVC Plus">EVC Plus</option>
              <option value="Zaad">Zaad</option>
            </select>
          </div>
        </div>
      </Modal>

      <DeleteConfirmModal
        open={voidTarget !== null}
        onClose={() => setVoidTarget(null)}
        title="Void Pharmaceutical Invoice"
        recordType="Pharmaceutical Invoice"
        recordLabel={
          voidTarget
            ? `${voidTarget.invoiceNumber} · ${voidTarget.customerName} ($${voidTarget.grandTotal.toFixed(2)})`
            : ''
        }
        isSoftDelete
        warningMessage="Voiding reverses dispatched inventory batches, updates the client's receivable balance, and records an immutable audit trail entry."
        onConfirm={async () => {
          if (!voidTarget) return;
          try {
            await salesService.voidSale(voidTarget.id);
            onToast(`Voided invoice ${voidTarget.invoiceNumber}.`);
            setVoidTarget(null);
            await loadSalesData();
          } catch (err) {
            onToast(err instanceof ApiError ? err.message : 'Unable to void invoice.', 'error');
          }
        }}
      />
    </div>
  );
};
