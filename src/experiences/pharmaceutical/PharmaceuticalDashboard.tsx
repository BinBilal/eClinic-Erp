import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Boxes,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  DollarSign,
  FileText,
  LayoutDashboard,
  Package,
  Plus,
  Receipt,
  Settings,
  ShoppingCart,
  Trash2,
  Truck,
  Users,
  Wallet,
  Warehouse,
  XCircle,
} from 'lucide-react';
import {
  BatchExpiryView,
  InventoryView,
  ProductsView,
} from '../../components/erp/CatalogAndInventoryViews';
import {
  ExpensesView,
  FinanceView,
  ReportsView,
} from '../../components/erp/FinanceExpensesReportsViews';
import {
  CustomersView,
  PurchasesView,
  SuppliersView,
} from '../../components/erp/PartnersAndPurchasesViews';
import { ErrorRetryPanel, LoadingPanel } from '../../components/ui/AsyncState';
import { DonutOverviewChart } from '../../components/ui/Charts';
import { DashboardShell, SidebarNavItem } from '../../components/ui/DashboardShell';
import { DatePeriod, FinanceOverviewCard } from '../../components/ui/FinanceOverviewCard';
import { KpiCard } from '../../components/ui/KpiCard';
import {
  GreetingHeader,
  LeaderboardCard,
  PipelineCard,
  RemindersCard,
} from '../../components/ui/NexoraWidgets';
import { RecentlyActionsCard } from '../../components/ui/RecentlyActionsCard';
import { ApiError } from '../../core/api/apiClient';
import {
  auditService,
  customersService,
  financeService,
  inventoryService,
  notificationsService,
  pharmaceuticalService,
  productsService,
  purchasingService,
  salesService,
  tenantsService,
} from '../../core/api/services';
import type {
  CustomerDto,
  FinanceOverviewDto,
  InAppNotificationDto,
  InventoryBatchDto,
  PharmaceuticalProfileDto,
  ProductDto,
  ProductStockSummaryDto,
  RecentActionDto,
  SaleInvoiceDto,
  SupplierDto,
  TenantResponse,
  WarehouseZoneDto,
} from '../../core/api/services/types';
import { useAuth } from '../../core/auth/AuthContext';
import { AuditLogRecord, ExperienceRole, NotificationRecord } from '../../types/erp';
import { PharmaceuticalSalesView } from './PharmaceuticalSalesView';

interface PharmaceuticalDashboardProps {
  onNavigateRole: (role: ExperienceRole) => void;
}

type PharmaceuticalPage =
  | 'dashboard'
  | 'products'
  | 'inventory'
  | 'batch_expiry'
  | 'sales'
  | 'customers'
  | 'suppliers'
  | 'purchases'
  | 'finance'
  | 'expenses'
  | 'reports'
  | 'notifications'
  | 'settings';

const NAV_ITEMS: SidebarNavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: 'products', label: 'Products', icon: <Package className="h-4 w-4" /> },
  { id: 'inventory', label: 'Inventory', icon: <Boxes className="h-4 w-4" /> },
  { id: 'batch_expiry', label: 'Batch & Expiry', icon: <CalendarClock className="h-4 w-4" /> },
  { id: 'sales', label: 'Sales & POS', icon: <ShoppingCart className="h-4 w-4" /> },
  { id: 'customers', label: 'Customers', icon: <Users className="h-4 w-4" /> },
  { id: 'suppliers', label: 'Suppliers', icon: <Truck className="h-4 w-4" /> },
  { id: 'purchases', label: 'Purchasing', icon: <ClipboardList className="h-4 w-4" /> },
  { id: 'finance', label: 'Finance & Accounting', icon: <Wallet className="h-4 w-4" /> },
  { id: 'expenses', label: 'Expenses', icon: <Receipt className="h-4 w-4" /> },
  { id: 'reports', label: 'Reports & Analytics', icon: <BarChart3 className="h-4 w-4" /> },
  { id: 'notifications', label: 'Notifications & Alerts', icon: <Bell className="h-4 w-4" /> },
  { id: 'settings', label: 'Settings', icon: <Settings className="h-4 w-4" /> },
];

const PAGE_TITLES: Record<PharmaceuticalPage, string> = {
  dashboard: 'Pharmaceutical Overview',
  products: 'Pharmaceutical Product Catalog',
  inventory: 'Warehouse Inventory',
  batch_expiry: 'Batch & Expiry Control',
  sales: 'Pharmaceutical Sales & POS',
  customers: 'Business Customers',
  suppliers: 'Manufacturers & Suppliers',
  purchases: 'Purchasing & Stock Receiving',
  finance: 'Finance & Accounting',
  expenses: 'Supply & Operations Expenses',
  reports: 'Reports & Analytics',
  notifications: 'Notifications & Alerts',
  settings: 'Pharmaceutical Settings',
};

function toPeriodApiParam(period: DatePeriod): 'weekly' | 'monthly' | 'yearly' {
  if (period === 'Weekly') return 'weekly';
  if (period === 'Yearly') return 'yearly';
  return 'monthly';
}

export const PharmaceuticalDashboard: React.FC<PharmaceuticalDashboardProps> = ({
  onNavigateRole,
}) => {
  const { user, logout } = useAuth();

  const [activePage, setActivePage] = useState<PharmaceuticalPage>('dashboard');
  const [globalSearch, setGlobalSearch] = useState('');
  const [dateRange, setDateRange] = useState('Current Month');
  const [financePeriod, setFinancePeriod] = useState<DatePeriod>('Monthly');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const [tenant, setTenant] = useState<TenantResponse | null>(null);
  const [profile, setProfile] = useState<PharmaceuticalProfileDto | null>(null);
  const [zones, setZones] = useState<WarehouseZoneDto[]>([]);
  const [products, setProducts] = useState<ProductDto[]>([]);
  const [stockSummary, setStockSummary] = useState<ProductStockSummaryDto[]>([]);
  const [batches, setBatches] = useState<InventoryBatchDto[]>([]);
  const [sales, setSales] = useState<SaleInvoiceDto[]>([]);
  const [customers, setCustomers] = useState<CustomerDto[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierDto[]>([]);
  const [notifications, setNotifications] = useState<InAppNotificationDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentActions, setRecentActions] = useState<RecentActionDto[]>([]);

  const [financeOverview, setFinanceOverview] = useState<FinanceOverviewDto | null>(null);
  const [financeLoading, setFinanceLoading] = useState(true);
  const [financeError, setFinanceError] = useState<string | null>(null);

  const [loadingDashboard, setLoadingDashboard] = useState(true);
  const [dashboardError, setDashboardError] = useState('');

  const [profileDraft, setProfileDraft] = useState({
    companyName: '',
    wholesaleLicenseNumber: '',
    operationsManager: '',
    phone: '',
    city: '',
    address: '',
    defaultCreditLimit: 10000,
    lowStockThreshold: 50,
    expiryAlertDays: 90,
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const [newZone, setNewZone] = useState({
    zoneCode: '',
    zoneName: '',
    isColdChain: false,
    temperatureRange: '15°C – 25°C',
    capacityUnits: 1000,
  });
  const [savingZone, setSavingZone] = useState(false);

  const showToast = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ message: msg, type });
    setTimeout(() => setToast(null), 4500);
  }, []);

  const loadFinanceOverview = useCallback(async () => {
    setFinanceLoading(true);
    setFinanceError(null);
    try {
      const ov = await financeService.getOverview(toPeriodApiParam(financePeriod));
      setFinanceOverview(ov);
    } catch (err) {
      setFinanceError(
        err instanceof ApiError ? err.message : 'Unable to load financial overview.'
      );
    } finally {
      setFinanceLoading(false);
    }
  }, [financePeriod]);

  const loadDashboardData = useCallback(async () => {
    setLoadingDashboard(true);
    setDashboardError('');
    try {
      const [
        tenantRes,
        profileRes,
        zonesRes,
        prodRes,
        stockRes,
        batchRes,
        salesRes,
        custRes,
        supRes,
        notifRes,
        unreadRes,
        auditRes,
      ] = await Promise.all([
        tenantsService.getMe().catch(() => null),
        pharmaceuticalService.getProfile().catch(() => null),
        pharmaceuticalService.getZones().catch(() => [] as WarehouseZoneDto[]),
        productsService.list({ pageSize: 200 }).catch(() => ({ items: [] as ProductDto[] })),
        inventoryService.getStockSummary().catch(() => [] as ProductStockSummaryDto[]),
        inventoryService.getBatches({ pageSize: 200 }).catch(() => ({ items: [] as InventoryBatchDto[] })),
        salesService.list({ pageSize: 200 }).catch(() => ({ items: [] as SaleInvoiceDto[] })),
        customersService.list({ pageSize: 200 }).catch(() => ({ items: [] as CustomerDto[] })),
        purchasingService.listSuppliers({ pageSize: 200 }).catch(() => ({ items: [] as SupplierDto[] })),
        notificationsService.list({ pageSize: 50 }).catch(() => ({ items: [] as InAppNotificationDto[] })),
        notificationsService.getUnreadCount().catch(() => 0),
        auditService.getRecent(10).catch(() => [] as RecentActionDto[]),
      ]);

      setTenant(tenantRes);
      setProfile(profileRes);
      setZones(zonesRes);
      setProducts(prodRes.items);
      setStockSummary(stockRes);
      setBatches(batchRes.items);
      setSales(salesRes.items);
      setCustomers(custRes.items);
      setSuppliers(supRes.items);
      setNotifications(notifRes.items);
      setUnreadCount(unreadRes);
      setRecentActions(auditRes);

      if (profileRes) {
        setProfileDraft({
          companyName: profileRes.companyName,
          wholesaleLicenseNumber: profileRes.wholesaleLicenseNumber,
          operationsManager: profileRes.operationsManager,
          phone: profileRes.phone,
          city: profileRes.city,
          address: profileRes.address,
          defaultCreditLimit: profileRes.defaultCreditLimit,
          lowStockThreshold: profileRes.lowStockThreshold,
          expiryAlertDays: profileRes.expiryAlertDays,
        });
      } else if (tenantRes) {
        setProfileDraft({
          companyName: tenantRes.businessName,
          wholesaleLicenseNumber: tenantRes.licenseNumber,
          operationsManager: tenantRes.ownerName,
          phone: tenantRes.contactPhone,
          city: tenantRes.city,
          address: tenantRes.address,
          defaultCreditLimit: 10000,
          lowStockThreshold: tenantRes.lowStockThresholdDefault,
          expiryAlertDays: tenantRes.expiryAlertDays,
        });
      }
    } catch (err) {
      setDashboardError(
        err instanceof ApiError ? err.message : 'Unable to load pharmaceutical workspace.'
      );
    } finally {
      setLoadingDashboard(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  useEffect(() => {
    void loadFinanceOverview();
  }, [loadFinanceOverview]);

  const shellNotifications: NotificationRecord[] = useMemo(
    () =>
      notifications.map((n) => ({
        id: n.id,
        scope: 'pharmaceutical_admin',
        title: n.title,
        message: n.message,
        type:
          n.severity.toLowerCase() === 'error'
            ? 'error'
            : n.severity.toLowerCase() === 'warning'
            ? 'warning'
            : n.severity.toLowerCase() === 'success'
            ? 'success'
            : 'info',
        date: n.createdAtUtc.slice(0, 10),
        read: n.isRead,
      })),
    [notifications]
  );

  const activityRecords: AuditLogRecord[] = useMemo(
    () =>
      recentActions.map((a) => ({
        id: a.id,
        actor: a.actorEmail,
        actorRole: 'Pharmaceutical Operations',
        action: a.action,
        resource: a.resource,
        resourceId: '',
        timestamp: a.timestampUtc,
        description: a.description,
        scope: 'pharmaceutical',
        module: a.module,
      })),
    [recentActions]
  );

  const kpis = useMemo(() => {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const monthPrefix = todayPrefix.slice(0, 7);
    const validSales = sales.filter((s) => s.paymentStatus !== 'Voided');
    const todaysSales = validSales
      .filter((s) => s.saleDateUtc.startsWith(todayPrefix))
      .reduce((sum, s) => sum + s.grandTotal, 0);
    const monthlySales = validSales
      .filter((s) => s.saleDateUtc.startsWith(monthPrefix))
      .reduce((sum, s) => sum + s.grandTotal, 0);

    const inventoryValue = products.reduce((sum, p) => {
      const qty = stockSummary.find((s) => s.productId === p.id)?.totalQuantityOnHand ?? 0;
      return sum + qty * p.costPrice;
    }, 0);
    const trackedBulkUnits = stockSummary.reduce((sum, s) => sum + s.totalQuantityOnHand, 0);
    const lowStockItems = stockSummary.filter((s) => s.isLowStock);
    const alertBatches = batches.filter(
      (b) => b.expiryStatus === 'NearExpiry' || b.expiryStatus === 'Expired'
    );
    const supplierPayables = suppliers.reduce((sum, s) => sum + s.balancePayable, 0);
    const outstandingReceivables = customers.reduce((sum, c) => sum + c.balanceReceivable, 0);

    return {
      validSales,
      todaysSales,
      monthlySales,
      totalProducts: products.length,
      inventoryValue,
      trackedBulkUnits,
      lowStockItems,
      alertBatches,
      totalCustomers: customers.length,
      supplierPayables,
      outstandingReceivables,
    };
  }, [sales, products, stockSummary, batches, suppliers, customers]);

  const handleMarkNotificationRead = async (id: string) => {
    try {
      await notificationsService.markAsRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore transient error
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationsService.markAllAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to mark notifications.', 'error');
    }
  };

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      const updated = await pharmaceuticalService.updateProfile(profileDraft);
      setProfile(updated);
      showToast('Pharmaceutical supply profile saved.');
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : 'Unable to update pharmaceutical profile.',
        'error'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddZone = async () => {
    if (!newZone.zoneCode.trim() || !newZone.zoneName.trim()) return;
    setSavingZone(true);
    try {
      const created = await pharmaceuticalService.createZone({
        zoneCode: newZone.zoneCode.trim(),
        zoneName: newZone.zoneName.trim(),
        isColdChain: newZone.isColdChain,
        temperatureRange: newZone.temperatureRange.trim(),
        capacityUnits: Number(newZone.capacityUnits) || 1000,
      });
      setZones((prev) => [...prev, created]);
      setNewZone({
        zoneCode: '',
        zoneName: '',
        isColdChain: false,
        temperatureRange: '15°C – 25°C',
        capacityUnits: 1000,
      });
      showToast(`Added warehouse zone ${created.zoneName}.`);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to add warehouse zone.', 'error');
    } finally {
      setSavingZone(false);
    }
  };

  const orgDisplayName =
    profile?.companyName || tenant?.businessName || 'Pharmaceutical Supply';
  const adminDisplayName = user?.fullName || user?.email || 'Pharmaceutical Admin';
  const firstName = adminDisplayName.split(/\s+/)[0] || 'Admin';

  return (
    <DashboardShell
      roleLabel={`${orgDisplayName} · Pharmaceutical Admin`}
      userName={adminDisplayName}
      userEmail={user?.email || ''}
      pageTitle={PAGE_TITLES[activePage]}
      breadcrumb="Pharmaceutical Supply"
      navItems={NAV_ITEMS}
      activeNavId={activePage}
      onSelectNav={(id) => setActivePage(id as PharmaceuticalPage)}
      sidebarQuickActions={[
        {
          label: 'New Sale (POS)',
          icon: <ShoppingCart className="h-3.5 w-3.5" />,
          onClick: () => setActivePage('sales'),
        },
        {
          label: 'Add Bulk Product',
          icon: <Plus className="h-3.5 w-3.5" />,
          onClick: () => setActivePage('products'),
        },
        {
          label: 'Receive Supplier Stock',
          icon: <ClipboardList className="h-3.5 w-3.5" />,
          onClick: () => setActivePage('purchases'),
        },
        {
          label: 'Customer Receivables',
          icon: <Users className="h-3.5 w-3.5" />,
          onClick: () => setActivePage('customers'),
        },
        {
          label: 'Reports & Analytics',
          icon: <BarChart3 className="h-3.5 w-3.5" />,
          onClick: () => setActivePage('reports'),
        },
      ]}
      onQuickPlusClick={() => setActivePage('sales')}
      notifications={shellNotifications}
      unreadCountOverride={unreadCount}
      onMarkNotificationRead={handleMarkNotificationRead}
      onMarkAllNotificationsRead={handleMarkAllRead}
      globalSearchValue={globalSearch}
      onGlobalSearchChange={setGlobalSearch}
      onGlobalSearchSubmit={(val) => {
        if (val.trim()) setActivePage('products');
      }}
      onSwitchExperience={onNavigateRole}
      onSignOut={async () => {
        await logout();
        onNavigateRole('login');
      }}
    >
      {toast && (
        <div
          className={`mb-5 px-4 py-3 rounded-lg border flex items-center justify-between text-xs font-medium ${
            toast.type === 'error'
              ? 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-900/70 text-red-900 dark:text-red-200'
              : 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-900/70 text-emerald-900 dark:text-emerald-200'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {toast.type === 'error' ? (
              <XCircle className="h-4 w-4 text-[#DC2626] dark:text-red-400 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-[#16A34A] dark:text-emerald-400 shrink-0" />
            )}
            {toast.message}
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className={
              toast.type === 'error'
                ? 'text-red-700 dark:text-red-300 hover:underline'
                : 'text-emerald-700 dark:text-emerald-300 hover:underline'
            }
          >
            Dismiss
          </button>
        </div>
      )}

      {activePage === 'dashboard' &&
        (loadingDashboard ? (
          <LoadingPanel label="Loading pharmaceutical supply dashboard..." />
        ) : dashboardError ? (
          <ErrorRetryPanel message={dashboardError} onRetry={loadDashboardData} />
        ) : (
          <div className="space-y-5">
            <GreetingHeader
              title={`Welcome back, ${firstName}!`}
              subtitle={`Live B2B distribution and warehouse operations for ${orgDisplayName}.`}
              dateRange={dateRange}
              onDateRangeChange={(range) => {
                setDateRange(range);
                if (range === 'Last 7 Days') setFinancePeriod('Weekly');
                else if (range === 'Year to Date') setFinancePeriod('Yearly');
                else setFinancePeriod('Monthly');
              }}
              filterLabel="New Invoice"
              onFilterClick={() => setActivePage('sales')}
            />

            {/* Primary 4-Card KPI Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <KpiCard
                label="Today's Sales"
                value={`$${kpis.todaysSales.toFixed(2)}`}
                subtext="Today's B2B dispatches"
                tone="orange"
                icon={<FileText className="h-5 w-5" />}
                onClick={() => setActivePage('sales')}
              />
              <KpiCard
                label="Monthly Sales"
                value={`$${kpis.monthlySales.toFixed(2)}`}
                subtext="Current month sales revenue"
                tone="navy"
                icon={<Wallet className="h-5 w-5" />}
                onClick={() => setActivePage('reports')}
              />
              <KpiCard
                label="Inventory Value"
                value={`$${kpis.inventoryValue.toFixed(2)}`}
                subtext={`${kpis.totalProducts} bulk SKUs in warehouse`}
                tone="blue"
                icon={<DollarSign className="h-5 w-5" />}
                onClick={() => setActivePage('inventory')}
              />
              <KpiCard
                label="Customer Receivables"
                value={`$${kpis.outstandingReceivables.toFixed(2)}`}
                subtext={`${kpis.totalCustomers} registered B2B accounts`}
                tone="warning"
                icon={<Users className="h-5 w-5" />}
                onClick={() => setActivePage('customers')}
              />
            </div>

            {/* Secondary 4-Card Warehouse & Payables KPI Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard
                label="Total Products"
                value={kpis.totalProducts}
                subtext="Active pharmaceutical SKUs"
                tone="blue"
                icon={<Package className="h-4 w-4" />}
                onClick={() => setActivePage('products')}
              />
              <KpiCard
                label="Low Stock"
                value={kpis.lowStockItems.length}
                subtext="Reorder threshold reached"
                tone="warning"
                icon={<AlertTriangle className="h-4 w-4" />}
                onClick={() => setActivePage('inventory')}
              />
              <KpiCard
                label="Near Expiry / Expired"
                value={kpis.alertBatches.length}
                subtext="Batches needing FEFO action"
                tone="error"
                icon={<CalendarClock className="h-4 w-4" />}
                onClick={() => setActivePage('batch_expiry')}
              />
              <KpiCard
                label="Supplier Payables"
                value={`$${kpis.supplierPayables.toFixed(2)}`}
                subtext="Manufacturer balances"
                tone="error"
                icon={<Truck className="h-4 w-4" />}
                onClick={() => setActivePage('finance')}
              />
            </div>

            {/* Finance Overview (MUST Remain Above Supply & Invoice Pipeline) */}
            <div className="w-full">
              <FinanceOverviewCard
                tenantScope="pharmaceutical"
                overview={financeOverview}
                period={financePeriod}
                onPeriodChange={setFinancePeriod}
                loading={financeLoading}
                error={financeError}
                onRetry={loadFinanceOverview}
                onViewFinance={() => setActivePage('finance')}
              />
            </div>

            {/* Supply & Invoice Pipeline */}
            <PipelineCard
              title="Supply & Invoice Pipeline"
              actionLabel="Open Sales & POS"
              onAction={() => setActivePage('sales')}
              stages={[
                {
                  id: 'low_stock',
                  title: 'Low Stock SKUs',
                  countLabel: `${kpis.lowStockItems.length} SKUs`,
                  metricLabel: 'Restock PO',
                  color: '#D97706',
                  items: kpis.lowStockItems.slice(0, 4).map((p) => ({
                    id: p.productId,
                    name: p.productName,
                    value: `${p.availableNonExpiredQuantity} available`,
                    initial: p.productName[0],
                    onClick: () => setActivePage('inventory'),
                  })),
                },
                {
                  id: 'expiry',
                  title: 'Expiry Watch',
                  countLabel: `${kpis.alertBatches.length} Batches`,
                  metricLabel: 'FEFO Check',
                  color: '#DC2626',
                  items: kpis.alertBatches.slice(0, 4).map((b) => ({
                    id: b.id,
                    name: b.productName,
                    value: `${b.batchNumber} · ${b.expiryDate.slice(0, 10)}`,
                    initial: b.productName[0],
                    onClick: () => setActivePage('batch_expiry'),
                  })),
                },
                {
                  id: 'pending',
                  title: 'Pending Credit',
                  countLabel: `${
                    kpis.validSales.filter((s) => s.paymentStatus === 'Pending').length
                  } Open`,
                  metricLabel: 'Receivables',
                  color: '#F05D21',
                  items: kpis.validSales
                    .filter((s) => s.paymentStatus === 'Pending')
                    .slice(0, 4)
                    .map((s) => ({
                      id: s.id,
                      name: s.customerName,
                      value: `$${s.grandTotal.toFixed(2)}`,
                      initial: s.customerName[0],
                      onClick: () => setActivePage('sales'),
                    })),
                },
                {
                  id: 'partial',
                  title: 'Partial Settlement',
                  countLabel: `${
                    kpis.validSales.filter((s) => s.paymentStatus === 'Partial').length
                  } Invoices`,
                  metricLabel: 'In Collection',
                  color: '#396BA4',
                  items: kpis.validSales
                    .filter((s) => s.paymentStatus === 'Partial')
                    .slice(0, 4)
                    .map((s) => ({
                      id: s.id,
                      name: s.customerName,
                      value: `Due $${s.balanceDue.toFixed(2)}`,
                      initial: s.customerName[0],
                      onClick: () => setActivePage('sales'),
                    })),
                },
                {
                  id: 'paid',
                  title: 'Paid Dispatches',
                  countLabel: `${
                    kpis.validSales.filter((s) => s.paymentStatus === 'Paid').length
                  } Settled`,
                  metricLabel: `$${kpis.validSales
                    .filter((s) => s.paymentStatus === 'Paid')
                    .reduce((a, b) => a + b.grandTotal, 0)
                    .toFixed(0)}`,
                  color: '#16A34A',
                  items: kpis.validSales
                    .filter((s) => s.paymentStatus === 'Paid')
                    .slice(0, 3)
                    .map((s) => ({
                      id: s.id,
                      name: s.customerName,
                      value: `$${s.grandTotal.toFixed(2)}`,
                      initial: s.customerName[0],
                      onClick: () => setActivePage('sales'),
                    })),
                  moreCount: Math.max(
                    0,
                    kpis.validSales.filter((s) => s.paymentStatus === 'Paid').length - 3
                  ),
                },
              ]}
            />

            {/* 3-Column Row */}
            <div className="grid lg:grid-cols-12 gap-5">
              <div className="lg:col-span-4 bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h2 className="text-sm font-bold text-[#1E396A] dark:text-white">
                    Revenue &amp; Receivables
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActivePage('finance')}
                    className="text-xs font-semibold text-[#396BA4] dark:text-sky-400 hover:underline"
                  >
                    View All
                  </button>
                </div>
                <DonutOverviewChart
                  centerValue={`$${Math.round(kpis.monthlySales)}`}
                  centerLabel="Monthly B2B"
                  formatValue={(v) => `$${v.toFixed(0)}`}
                  items={[
                    {
                      label: 'Collected Sales',
                      value: kpis.validSales.reduce((a, b) => a + b.amountPaid, 0),
                      color: '#16A34A',
                    },
                    {
                      label: 'Client Receivables',
                      value: kpis.outstandingReceivables,
                      color: '#F05D21',
                    },
                    {
                      label: 'Supplier Payables',
                      value: kpis.supplierPayables,
                      color: '#1E396A',
                    },
                  ]}
                />
                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Tracked Bulk Units</span>
                  <span className="font-bold text-[#1E396A] dark:text-sky-300 tabular-nums">
                    {kpis.trackedBulkUnits} Units
                  </span>
                </div>
              </div>

              <div className="lg:col-span-4">
                <LeaderboardCard
                  title="Top B2B Clients"
                  actionLabel="View All"
                  onAction={() => setActivePage('customers')}
                  rows={[...customers]
                    .sort((a, b) => b.totalPurchases - a.totalPurchases)
                    .slice(0, 5)
                    .map((c, idx, arr) => {
                      const maxBuy = Math.max(1, ...arr.map((x) => x.totalPurchases));
                      return {
                        id: c.id,
                        name: c.fullName,
                        valueText: `$${c.totalPurchases.toFixed(0)}`,
                        percent: Math.round((c.totalPurchases / maxBuy) * 100),
                        color: idx === 0 ? '#F05D21' : '#396BA4',
                      };
                    })}
                />
              </div>

              <div className="lg:col-span-4">
                <RemindersCard
                  title="Inventory & Expiry Alerts"
                  actionLabel="View All"
                  onAction={() => setActivePage('batch_expiry')}
                  items={[
                    ...kpis.lowStockItems.slice(0, 2).map((p) => ({
                      id: p.productId,
                      timeLabel: `${p.availableNonExpiredQuantity} left`,
                      name: p.productName,
                      detail: `Reorder min: ${p.minimumStockLevel}`,
                      icon: <AlertTriangle className="h-3.5 w-3.5" />,
                      accentBg:
                        'bg-amber-50 dark:bg-amber-950/60 text-[#D97706] dark:text-amber-400',
                      onClick: () => setActivePage('inventory'),
                    })),
                    ...kpis.alertBatches.slice(0, 2).map((b) => ({
                      id: b.id,
                      timeLabel: b.expiryDate.slice(5, 10),
                      name: b.productName,
                      detail: `Batch ${b.batchNumber} · Qty ${b.quantityOnHand}`,
                      icon: <CalendarClock className="h-3.5 w-3.5" />,
                      accentBg: 'bg-red-50 dark:bg-red-950/60 text-[#DC2626] dark:text-red-400',
                      onClick: () => setActivePage('batch_expiry'),
                    })),
                  ]}
                />
              </div>
            </div>

            <RecentlyActionsCard
              title="Recently Actions"
              subtitle="Latest pharmaceutical sales, warehouse inventory, purchasing, and expense activities"
              activities={activityRecords}
              maxItems={6}
            />
          </div>
        ))}

      {activePage === 'products' && (
        <ProductsView tenantScope="pharmaceutical" onToast={showToast} />
      )}
      {activePage === 'inventory' && (
        <InventoryView tenantScope="pharmaceutical" onToast={showToast} />
      )}
      {activePage === 'batch_expiry' && (
        <BatchExpiryView tenantScope="pharmaceutical" onToast={showToast} />
      )}
      {activePage === 'sales' && (
        <PharmaceuticalSalesView
          onToast={showToast}
          onOpenReports={() => setActivePage('reports')}
        />
      )}
      {activePage === 'customers' && (
        <CustomersView tenantScope="pharmaceutical" onToast={showToast} />
      )}
      {activePage === 'suppliers' && (
        <SuppliersView tenantScope="pharmaceutical" onToast={showToast} />
      )}
      {activePage === 'purchases' && (
        <PurchasesView tenantScope="pharmaceutical" onToast={showToast} />
      )}
      {activePage === 'finance' && (
        <FinanceView tenantScope="pharmaceutical" onToast={showToast} />
      )}
      {activePage === 'expenses' && (
        <ExpensesView tenantScope="pharmaceutical" onToast={showToast} />
      )}
      {activePage === 'reports' && (
        <ReportsView tenantScope="pharmaceutical" onToast={showToast} />
      )}

      {activePage === 'notifications' && (
        <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#1E396A] dark:text-white">
              Pharmaceutical Notifications
            </h2>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="text-xs font-semibold text-[#396BA4] dark:text-sky-400 hover:underline"
              >
                Mark all as read
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No notifications recorded for this pharmaceutical workspace yet.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`px-5 py-4 flex items-start justify-between gap-4 ${
                    n.isRead ? 'bg-white dark:bg-[#111B2E]' : 'bg-[#F4F6F9]/60 dark:bg-slate-800/40'
                  }`}
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{n.title}</p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{n.message}</p>
                    <p className="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                      {n.createdAtUtc.slice(0, 10)}
                    </p>
                  </div>
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={() => handleMarkNotificationRead(n.id)}
                      className="px-3 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-xs font-medium text-[#1E396A] dark:text-sky-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activePage === 'settings' && (
        <div className="space-y-6 max-w-4xl">
          <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <h2 className="text-base font-bold text-[#1E396A] dark:text-white">
              Pharmaceutical Tenant Settings
            </h2>
            <div className="grid sm:grid-cols-2 gap-4 text-sm">
              <div className="p-4 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-transparent dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Pharmaceutical Company</p>
                <p className="font-semibold text-[#1E396A] dark:text-white mt-1">
                  {orgDisplayName}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  {tenant
                    ? `${tenant.code} · ${tenant.city}`
                    : 'Authenticated Pharmaceutical Tenant'}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-transparent dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Signed-in Administrator
                </p>
                <p className="font-semibold text-[#1E396A] dark:text-white mt-1">
                  {adminDisplayName}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  {user?.email || '—'}
                </p>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3.5 pt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Company Name
                </label>
                <input
                  type="text"
                  value={profileDraft.companyName}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, companyName: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Operations Manager
                </label>
                <input
                  type="text"
                  value={profileDraft.operationsManager}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, operationsManager: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Wholesale License #
                </label>
                <input
                  type="text"
                  value={profileDraft.wholesaleLicenseNumber}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      wholesaleLicenseNumber: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Contact Phone
                </label>
                <input
                  type="text"
                  value={profileDraft.phone}
                  onChange={(e) => setProfileDraft({ ...profileDraft, phone: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  City
                </label>
                <input
                  type="text"
                  value={profileDraft.city}
                  onChange={(e) => setProfileDraft({ ...profileDraft, city: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Default Credit Limit ($)
                </label>
                <input
                  type="number"
                  value={profileDraft.defaultCreditLimit}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      defaultCreditLimit: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white tabular-nums"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={savingProfile}
              onClick={handleSaveProfile}
              className="px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold disabled:opacity-40"
            >
              {savingProfile ? 'Saving Profile...' : 'Save Pharmaceutical Profile'}
            </button>
          </div>

          <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Warehouse className="h-4 w-4 text-[#396BA4]" />
              <h3 className="text-sm font-bold text-[#1E396A] dark:text-white">
                Warehouse Storage Zones ({zones.length})
              </h3>
            </div>

            {zones.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No warehouse zones configured yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {zones.map((z) => (
                  <div key={z.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {z.zoneName} ({z.zoneCode}) {z.isColdChain ? '· Cold Chain' : ''}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400">
                        {z.temperatureRange} · Capacity {z.capacityUnits} units
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await pharmaceuticalService.deleteZone(z.id);
                          setZones((prev) => prev.filter((x) => x.id !== z.id));
                          showToast(`Removed warehouse zone ${z.zoneName}.`);
                        } catch (err) {
                          showToast(
                            err instanceof ApiError ? err.message : 'Unable to remove zone.',
                            'error'
                          );
                        }
                      }}
                      className="p-1.5 rounded border border-red-200 dark:border-red-900/60 text-[#DC2626] dark:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid sm:grid-cols-5 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <input
                type="text"
                placeholder="Zone Code"
                value={newZone.zoneCode}
                onChange={(e) => setNewZone({ ...newZone, zoneCode: e.target.value })}
                className="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
              <input
                type="text"
                placeholder="Zone Name"
                value={newZone.zoneName}
                onChange={(e) => setNewZone({ ...newZone, zoneName: e.target.value })}
                className="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
              <input
                type="text"
                placeholder="Temp Range"
                value={newZone.temperatureRange}
                onChange={(e) => setNewZone({ ...newZone, temperatureRange: e.target.value })}
                className="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
              <label className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 px-2">
                <input
                  type="checkbox"
                  checked={newZone.isColdChain}
                  onChange={(e) => setNewZone({ ...newZone, isColdChain: e.target.checked })}
                />
                Cold Chain
              </label>
              <button
                type="button"
                disabled={!newZone.zoneCode.trim() || !newZone.zoneName.trim() || savingZone}
                onClick={handleAddZone}
                className="px-3 py-1.5 rounded-lg bg-[#1E396A] text-white text-xs font-semibold disabled:opacity-40"
              >
                {savingZone ? 'Adding...' : 'Add Zone'}
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
};
