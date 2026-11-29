import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Boxes,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FlaskConical,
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
  financeService,
  inventoryService,
  laboratoryService,
  notificationsService,
  pharmacyService,
  productsService,
  purchasingService,
  salesService,
  tenantsService,
} from '../../core/api/services';
import type {
  FinanceOverviewDto,
  InAppNotificationDto,
  InventoryBatchDto,
  LabTestDto,
  PharmacyBranchDto,
  PharmacyProfileDto,
  ProductDto,
  ProductStockSummaryDto,
  PurchaseOrderDto,
  RecentActionDto,
  SaleInvoiceDto,
  SupplierDto,
  TenantResponse,
} from '../../core/api/services/types';
import { useAuth } from '../../core/auth/AuthContext';
import { AuditLogRecord, ExperienceRole, NotificationRecord } from '../../types/erp';
import { LaboratoryModule } from './LaboratoryModule';
import { PharmacyPosView } from './PharmacyPosView';

interface PharmacyDashboardProps {
  onNavigateRole: (role: ExperienceRole) => void;
}

type PharmacyPage =
  | 'dashboard'
  | 'products'
  | 'inventory'
  | 'batch_expiry'
  | 'sales_pos'
  | 'customers'
  | 'suppliers'
  | 'purchases'
  | 'finance'
  | 'expenses'
  | 'lab_reports'
  | 'reports'
  | 'notifications'
  | 'settings';

const NAV_ITEMS: SidebarNavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: 'products', label: 'Products', icon: <Package className="h-4 w-4" /> },
  { id: 'inventory', label: 'Inventory', icon: <Boxes className="h-4 w-4" /> },
  { id: 'batch_expiry', label: 'Batch & Expiry', icon: <CalendarClock className="h-4 w-4" /> },
  { id: 'sales_pos', label: 'Sales & POS', icon: <ShoppingCart className="h-4 w-4" /> },
  { id: 'customers', label: 'Customers', icon: <Users className="h-4 w-4" /> },
  { id: 'suppliers', label: 'Suppliers', icon: <Truck className="h-4 w-4" /> },
  { id: 'purchases', label: 'Purchases', icon: <ClipboardList className="h-4 w-4" /> },
  { id: 'finance', label: 'Finance', icon: <Wallet className="h-4 w-4" /> },
  { id: 'expenses', label: 'Expenses', icon: <Receipt className="h-4 w-4" /> },
  { id: 'lab_reports', label: 'Laboratory Reports', icon: <FlaskConical className="h-4 w-4" /> },
  { id: 'reports', label: 'Reports', icon: <BarChart3 className="h-4 w-4" /> },
  { id: 'notifications', label: 'Notifications', icon: <Bell className="h-4 w-4" /> },
  { id: 'settings', label: 'Settings', icon: <Settings className="h-4 w-4" /> },
];

const PAGE_TITLES: Record<PharmacyPage, string> = {
  dashboard: 'Pharmacy Dashboard',
  products: 'Medicine & Product Catalog',
  inventory: 'Pharmacy Inventory & Stock',
  batch_expiry: 'Batch & Expiry Tracking',
  sales_pos: 'Sales & Point of Sale (POS)',
  customers: 'Pharmacy Customers',
  suppliers: 'Pharmaceutical Suppliers',
  purchases: 'Purchases & Stock Receiving',
  finance: 'Pharmacy Finance',
  expenses: 'Operating Expenses',
  lab_reports: 'Laboratory Reports',
  reports: 'Pharmacy Reports',
  notifications: 'Notifications & Alerts',
  settings: 'Pharmacy Settings',
};

function toPeriodApiParam(period: DatePeriod): 'weekly' | 'monthly' | 'yearly' {
  if (period === 'Weekly') return 'weekly';
  if (period === 'Yearly') return 'yearly';
  return 'monthly';
}

export const PharmacyDashboard: React.FC<PharmacyDashboardProps> = ({ onNavigateRole }) => {
  const { user, logout } = useAuth();

  const [activePage, setActivePage] = useState<PharmacyPage>('dashboard');
  const [globalSearch, setGlobalSearch] = useState('');
  const [dateRange, setDateRange] = useState('Current Month');
  const [financePeriod, setFinancePeriod] = useState<DatePeriod>('Monthly');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const [tenant, setTenant] = useState<TenantResponse | null>(null);
  const [profile, setProfile] = useState<PharmacyProfileDto | null>(null);
  const [branches, setBranches] = useState<PharmacyBranchDto[]>([]);
  const [products, setProducts] = useState<ProductDto[]>([]);
  const [stockSummary, setStockSummary] = useState<ProductStockSummaryDto[]>([]);
  const [batches, setBatches] = useState<InventoryBatchDto[]>([]);
  const [sales, setSales] = useState<SaleInvoiceDto[]>([]);
  const [purchases, setPurchases] = useState<PurchaseOrderDto[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierDto[]>([]);
  const [labTests, setLabTests] = useState<LabTestDto[]>([]);
  const [notifications, setNotifications] = useState<InAppNotificationDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentActions, setRecentActions] = useState<RecentActionDto[]>([]);

  const [financeOverview, setFinanceOverview] = useState<FinanceOverviewDto | null>(null);
  const [financeLoading, setFinanceLoading] = useState(true);
  const [financeError, setFinanceError] = useState<string | null>(null);

  const [loadingDashboard, setLoadingDashboard] = useState(true);
  const [dashboardError, setDashboardError] = useState('');

  // Settings form states
  const [profileDraft, setProfileDraft] = useState({
    pharmacyName: '',
    licenseNumber: '',
    pharmacistInCharge: '',
    phone: '',
    city: '',
    address: '',
    laboratoryEnabled: true,
    posReceiptsEnabled: true,
    lowStockThreshold: 20,
    expiryAlertDays: 90,
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [newBranch, setNewBranch] = useState({
    branchCode: '',
    branchName: '',
    city: '',
    address: '',
    phone: '',
    isPrimary: false,
  });
  const [savingBranch, setSavingBranch] = useState(false);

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
        branchesRes,
        prodRes,
        stockRes,
        batchRes,
        salesRes,
        poRes,
        supRes,
        labRes,
        notifRes,
        unreadRes,
        auditRes,
      ] = await Promise.all([
        tenantsService.getMe().catch(() => null),
        pharmacyService.getProfile().catch(() => null),
        pharmacyService.getBranches().catch(() => [] as PharmacyBranchDto[]),
        productsService.list({ pageSize: 200 }).catch(() => ({ items: [] as ProductDto[] })),
        inventoryService.getStockSummary().catch(() => [] as ProductStockSummaryDto[]),
        inventoryService.getBatches({ pageSize: 200 }).catch(() => ({ items: [] as InventoryBatchDto[] })),
        salesService.list({ pageSize: 200 }).catch(() => ({ items: [] as SaleInvoiceDto[] })),
        purchasingService.listOrders({ pageSize: 100 }).catch(() => ({ items: [] as PurchaseOrderDto[] })),
        purchasingService.listSuppliers({ pageSize: 200 }).catch(() => ({ items: [] as SupplierDto[] })),
        laboratoryService.listTests({ pageSize: 200 }).catch(() => ({ items: [] as LabTestDto[] })),
        notificationsService.list({ pageSize: 50 }).catch(() => ({ items: [] as InAppNotificationDto[] })),
        notificationsService.getUnreadCount().catch(() => 0),
        auditService.getRecent(10).catch(() => [] as RecentActionDto[]),
      ]);

      setTenant(tenantRes);
      setProfile(profileRes);
      setBranches(branchesRes);
      setProducts(prodRes.items);
      setStockSummary(stockRes);
      setBatches(batchRes.items);
      setSales(salesRes.items);
      setPurchases(poRes.items);
      setSuppliers(supRes.items);
      setLabTests(labRes.items);
      setNotifications(notifRes.items);
      setUnreadCount(unreadRes);
      setRecentActions(auditRes);

      if (profileRes) {
        setProfileDraft({
          pharmacyName: profileRes.pharmacyName,
          licenseNumber: profileRes.licenseNumber,
          pharmacistInCharge: profileRes.pharmacistInCharge,
          phone: profileRes.phone,
          city: profileRes.city,
          address: profileRes.address,
          laboratoryEnabled: profileRes.laboratoryEnabled,
          posReceiptsEnabled: profileRes.posReceiptsEnabled,
          lowStockThreshold: profileRes.lowStockThreshold,
          expiryAlertDays: profileRes.expiryAlertDays,
        });
      } else if (tenantRes) {
        setProfileDraft({
          pharmacyName: tenantRes.businessName,
          licenseNumber: tenantRes.licenseNumber,
          pharmacistInCharge: tenantRes.ownerName,
          phone: tenantRes.contactPhone,
          city: tenantRes.city,
          address: tenantRes.address,
          laboratoryEnabled: true,
          posReceiptsEnabled: true,
          lowStockThreshold: tenantRes.lowStockThresholdDefault,
          expiryAlertDays: tenantRes.expiryAlertDays,
        });
      }
    } catch (err) {
      setDashboardError(
        err instanceof ApiError ? err.message : 'Unable to load pharmacy workspace data.'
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
        scope: 'pharmacy_admin',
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
        actorRole: 'Pharmacy Staff',
        action: a.action,
        resource: a.resource,
        resourceId: '',
        timestamp: a.timestampUtc,
        description: a.description,
        scope: 'pharmacy',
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

    const lowStockItems = stockSummary.filter((s) => s.isLowStock);
    const alertBatches = batches.filter(
      (b) => b.expiryStatus === 'NearExpiry' || b.expiryStatus === 'Expired'
    );
    const supplierPayables = suppliers.reduce((sum, s) => sum + s.balancePayable, 0);
    const totalLab = labTests.length;
    const answeredLab = labTests.filter((r) => r.status === 'Answered').length;
    const pendingLab = labTests.filter((r) => r.status === 'Pending').length;

    return {
      validSales,
      todaysSales,
      monthlySales,
      totalProducts: products.length,
      lowStockItems,
      alertBatches,
      supplierPayables,
      totalLab,
      answeredLab,
      pendingLab,
    };
  }, [sales, stockSummary, batches, suppliers, labTests, products.length]);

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
      const updated = await pharmacyService.updateProfile(profileDraft);
      setProfile(updated);
      showToast('Pharmacy operational profile saved.');
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : 'Unable to save pharmacy profile.',
        'error'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddBranch = async () => {
    if (!newBranch.branchCode.trim() || !newBranch.branchName.trim()) return;
    setSavingBranch(true);
    try {
      const created = await pharmacyService.createBranch({
        branchCode: newBranch.branchCode.trim(),
        branchName: newBranch.branchName.trim(),
        city: newBranch.city.trim(),
        address: newBranch.address.trim(),
        phone: newBranch.phone.trim(),
        isPrimary: newBranch.isPrimary,
      });
      setBranches((prev) => [...prev, created]);
      setNewBranch({
        branchCode: '',
        branchName: '',
        city: '',
        address: '',
        phone: '',
        isPrimary: false,
      });
      showToast(`Added branch ${created.branchName}.`);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to add branch.', 'error');
    } finally {
      setSavingBranch(false);
    }
  };

  const orgDisplayName =
    profile?.pharmacyName || tenant?.businessName || 'Pharmacy Workspace';
  const adminDisplayName = user?.fullName || user?.email || 'Pharmacy Admin';
  const firstName = adminDisplayName.split(/\s+/)[0] || 'Admin';

  return (
    <DashboardShell
      roleLabel={`${orgDisplayName} · Pharmacy Admin`}
      userName={adminDisplayName}
      userEmail={user?.email || ''}
      pageTitle={PAGE_TITLES[activePage]}
      breadcrumb="Pharmacy Operations"
      navItems={NAV_ITEMS}
      activeNavId={activePage}
      onSelectNav={(id) => setActivePage(id as PharmacyPage)}
      sidebarQuickActions={[
        {
          label: 'New Sale (POS)',
          icon: <ShoppingCart className="h-3.5 w-3.5" />,
          onClick: () => setActivePage('sales_pos'),
        },
        {
          label: 'Add Medicine / Product',
          icon: <Plus className="h-3.5 w-3.5" />,
          onClick: () => setActivePage('products'),
        },
        {
          label: 'Record Purchase',
          icon: <ClipboardList className="h-3.5 w-3.5" />,
          onClick: () => setActivePage('purchases'),
        },
        {
          label: 'Laboratory Reports',
          icon: <FlaskConical className="h-3.5 w-3.5" />,
          onClick: () => setActivePage('lab_reports'),
        },
        {
          label: 'View Reports',
          icon: <BarChart3 className="h-3.5 w-3.5" />,
          onClick: () => setActivePage('reports'),
        },
      ]}
      onQuickPlusClick={() => setActivePage('sales_pos')}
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
          <LoadingPanel label="Loading pharmacy operations dashboard..." />
        ) : dashboardError ? (
          <ErrorRetryPanel message={dashboardError} onRetry={loadDashboardData} />
        ) : (
          <div className="space-y-5">
            <GreetingHeader
              title={`Welcome back, ${firstName}!`}
              subtitle={`Live operational workspace for ${orgDisplayName}.`}
              dateRange={dateRange}
              onDateRangeChange={(range) => {
                setDateRange(range);
                if (range === 'Last 7 Days') setFinancePeriod('Weekly');
                else if (range === 'Year to Date') setFinancePeriod('Yearly');
                else setFinancePeriod('Monthly');
              }}
              filterLabel="Open POS"
              onFilterClick={() => setActivePage('sales_pos')}
            />

            {/* Primary 4-Card KPI Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <KpiCard
                label="Today's Sales"
                value={`$${kpis.todaysSales.toFixed(2)}`}
                subtext="Settled & billed today"
                tone="orange"
                icon={<ShoppingCart className="h-5 w-5" />}
                onClick={() => setActivePage('sales_pos')}
              />
              <KpiCard
                label="Monthly Sales"
                value={`$${kpis.monthlySales.toFixed(2)}`}
                subtext="Current month POS revenue"
                tone="navy"
                icon={<Wallet className="h-5 w-5" />}
                onClick={() => setActivePage('reports')}
              />
              <KpiCard
                label="Total Products"
                value={kpis.totalProducts}
                subtext={`${kpis.lowStockItems.length} low stock · ${kpis.alertBatches.length} expiry alerts`}
                tone="blue"
                icon={<Package className="h-5 w-5" />}
                onClick={() => setActivePage('products')}
              />
              <KpiCard
                label="Supplier Payables"
                value={`$${kpis.supplierPayables.toFixed(2)}`}
                subtext="Open supplier credit balances"
                tone="error"
                icon={<Truck className="h-5 w-5" />}
                onClick={() => setActivePage('finance')}
              />
            </div>

            {/* Secondary 5-Card Inventory & Lab KPI Row */}
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-4">
              <KpiCard
                label="Low Stock"
                value={kpis.lowStockItems.length}
                subtext="Below min threshold"
                tone="warning"
                icon={<AlertTriangle className="h-4 w-4" />}
                onClick={() => setActivePage('inventory')}
              />
              <KpiCard
                label="Near Expiry / Expired"
                value={kpis.alertBatches.length}
                subtext="Batches needing action"
                tone="error"
                icon={<CalendarClock className="h-4 w-4" />}
                onClick={() => setActivePage('batch_expiry')}
              />
              <KpiCard
                label="Total Lab Requests"
                value={kpis.totalLab}
                subtext="Patient diagnostics"
                tone="navy"
                icon={<FlaskConical className="h-4 w-4" />}
                onClick={() => setActivePage('lab_reports')}
              />
              <KpiCard
                label="Answered Requests"
                value={kpis.answeredLab}
                subtext="Report ready"
                tone="success"
                icon={<CheckCircle2 className="h-4 w-4" />}
                onClick={() => setActivePage('lab_reports')}
              />
              <KpiCard
                label="Pending Requests"
                value={kpis.pendingLab}
                subtext="Awaiting lab result"
                tone="warning"
                icon={<ClipboardList className="h-4 w-4" />}
                onClick={() => setActivePage('lab_reports')}
              />
            </div>

            {/* Finance Overview (MUST Remain Above Pharmacy & Lab Operations Pipeline) */}
            <div className="w-full">
              <FinanceOverviewCard
                tenantScope="pharmacy"
                overview={financeOverview}
                period={financePeriod}
                onPeriodChange={setFinancePeriod}
                loading={financeLoading}
                error={financeError}
                onRetry={loadFinanceOverview}
                onViewFinance={() => setActivePage('finance')}
              />
            </div>

            {/* Pharmacy & Lab Operations Pipeline */}
            <PipelineCard
              title="Pharmacy & Lab Operations Pipeline"
              actionLabel="Open POS"
              onAction={() => setActivePage('sales_pos')}
              stages={[
                {
                  id: 'low_stock',
                  title: 'Low Stock',
                  countLabel: `${kpis.lowStockItems.length} Items`,
                  metricLabel: 'Reorder Now',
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
                  title: 'Expiry Alerts',
                  countLabel: `${kpis.alertBatches.length} Batches`,
                  metricLabel: 'Quarantine',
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
                  id: 'lab_pending',
                  title: 'Lab Pending',
                  countLabel: `${kpis.pendingLab} Tests`,
                  metricLabel: 'Result Entry',
                  color: '#396BA4',
                  items: labTests
                    .filter((r) => r.status === 'Pending')
                    .slice(0, 4)
                    .map((r) => ({
                      id: r.id,
                      name: r.patientName,
                      value: r.testName,
                      initial: r.patientName[0],
                      onClick: () => setActivePage('lab_reports'),
                    })),
                },
                {
                  id: 'lab_answered',
                  title: 'Lab Answered',
                  countLabel: `${kpis.answeredLab} Ready`,
                  metricLabel: 'Reports',
                  color: '#16A34A',
                  items: labTests
                    .filter((r) => r.status === 'Answered')
                    .slice(0, 4)
                    .map((r) => ({
                      id: r.id,
                      name: r.patientName,
                      value: r.testName,
                      initial: r.patientName[0],
                      onClick: () => setActivePage('lab_reports'),
                    })),
                },
                {
                  id: 'recent_sales',
                  title: 'Completed POS',
                  countLabel: `${kpis.validSales.length} Sales`,
                  metricLabel: `$${kpis.monthlySales.toFixed(2)}`,
                  color: '#1E396A',
                  items: kpis.validSales.slice(0, 3).map((s) => ({
                    id: s.id,
                    name: s.customerName,
                    value: `$${s.grandTotal.toFixed(2)} · ${s.paymentMethod}`,
                    initial: s.customerName[0],
                    onClick: () => setActivePage('sales_pos'),
                  })),
                  moreCount: Math.max(0, kpis.validSales.length - 3),
                },
              ]}
            />

            {/* 3-Column Row */}
            <div className="grid lg:grid-cols-12 gap-5">
              <div className="lg:col-span-4 bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h2 className="text-sm font-bold text-[#1E396A] dark:text-white">
                    Payment Overview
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
                  centerLabel="Monthly Sales"
                  formatValue={(v) => `$${v.toFixed(0)}`}
                  items={[
                    {
                      label: 'Cash',
                      value: kpis.validSales
                        .filter((s) => s.paymentMethod === 'Cash')
                        .reduce((a, b) => a + b.grandTotal, 0),
                      color: '#16A34A',
                    },
                    {
                      label: 'EVC Plus / Zaad',
                      value: kpis.validSales
                        .filter((s) => s.paymentMethod === 'EVC Plus' || s.paymentMethod === 'Zaad')
                        .reduce((a, b) => a + b.grandTotal, 0),
                      color: '#F05D21',
                    },
                    {
                      label: 'Bank Transfer',
                      value: kpis.validSales
                        .filter((s) => s.paymentMethod === 'Bank Transfer')
                        .reduce((a, b) => a + b.grandTotal, 0),
                      color: '#1E396A',
                    },
                    {
                      label: 'Credit',
                      value: kpis.validSales
                        .filter((s) => s.paymentMethod === 'Credit')
                        .reduce((a, b) => a + b.grandTotal, 0),
                      color: '#396BA4',
                    },
                  ]}
                />
                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Purchase Orders</span>
                  <span className="font-bold text-[#1E396A] dark:text-sky-300 tabular-nums">
                    {purchases.length} Orders
                  </span>
                </div>
              </div>

              <div className="lg:col-span-4">
                <LeaderboardCard
                  title="Top Stock Value Medicines"
                  actionLabel="View All"
                  onAction={() => setActivePage('products')}
                  rows={[...products]
                    .map((p) => {
                      const qty =
                        stockSummary.find((s) => s.productId === p.id)?.totalQuantityOnHand ?? 0;
                      return { product: p, value: qty * p.sellPrice };
                    })
                    .sort((a, b) => b.value - a.value)
                    .slice(0, 5)
                    .map((row, idx, arr) => {
                      const maxVal = Math.max(1, ...arr.map((x) => x.value));
                      return {
                        id: row.product.id,
                        name: row.product.name,
                        valueText: `$${row.value.toFixed(0)}`,
                        percent: Math.round((row.value / maxVal) * 100),
                        color: idx === 0 ? '#F05D21' : '#396BA4',
                      };
                    })}
                />
              </div>

              <div className="lg:col-span-4">
                <RemindersCard
                  title="Stock & Expiry Reminders"
                  actionLabel="View All"
                  onAction={() => setActivePage('batch_expiry')}
                  items={[
                    ...kpis.lowStockItems.slice(0, 2).map((p) => ({
                      id: p.productId,
                      timeLabel: `${p.availableNonExpiredQuantity} left`,
                      name: p.productName,
                      detail: `Below min stock (${p.minimumStockLevel})`,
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
              subtitle="Latest pharmacy sales, catalog, inventory, purchasing, and lab operations"
              activities={activityRecords}
              maxItems={6}
            />
          </div>
        ))}

      {activePage === 'products' && <ProductsView tenantScope="pharmacy" onToast={showToast} />}
      {activePage === 'inventory' && <InventoryView tenantScope="pharmacy" onToast={showToast} />}
      {activePage === 'batch_expiry' && (
        <BatchExpiryView tenantScope="pharmacy" onToast={showToast} />
      )}
      {activePage === 'sales_pos' && <PharmacyPosView onToast={showToast} />}
      {activePage === 'customers' && <CustomersView tenantScope="pharmacy" onToast={showToast} />}
      {activePage === 'suppliers' && <SuppliersView tenantScope="pharmacy" onToast={showToast} />}
      {activePage === 'purchases' && <PurchasesView tenantScope="pharmacy" onToast={showToast} />}
      {activePage === 'finance' && <FinanceView tenantScope="pharmacy" onToast={showToast} />}
      {activePage === 'expenses' && <ExpensesView tenantScope="pharmacy" onToast={showToast} />}
      {activePage === 'lab_reports' && <LaboratoryModule onToast={showToast} />}
      {activePage === 'reports' && <ReportsView tenantScope="pharmacy" onToast={showToast} />}

      {activePage === 'notifications' && (
        <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#1E396A] dark:text-white">
              Pharmacy Notifications &amp; Alerts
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
                No notifications recorded for this pharmacy workspace yet.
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
              Pharmacy Workspace &amp; Profile
            </h2>
            <div className="grid sm:grid-cols-2 gap-4 text-sm">
              <div className="p-4 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-transparent dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Tenant Organization</p>
                <p className="font-semibold text-[#1E396A] dark:text-white mt-1">
                  {orgDisplayName}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  {tenant ? `${tenant.code} · ${tenant.city}` : 'Authenticated Pharmacy Tenant'}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-transparent dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Signed-in Administrator</p>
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
                  Pharmacy Display Name
                </label>
                <input
                  type="text"
                  value={profileDraft.pharmacyName}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, pharmacyName: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Pharmacist In Charge
                </label>
                <input
                  type="text"
                  value={profileDraft.pharmacistInCharge}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, pharmacistInCharge: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  MOH License #
                </label>
                <input
                  type="text"
                  value={profileDraft.licenseNumber}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, licenseNumber: e.target.value })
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
                  Address
                </label>
                <input
                  type="text"
                  value={profileDraft.address}
                  onChange={(e) => setProfileDraft({ ...profileDraft, address: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={savingProfile}
              onClick={handleSaveProfile}
              className="px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold disabled:opacity-40"
            >
              {savingProfile ? 'Saving Profile...' : 'Save Pharmacy Profile'}
            </button>
          </div>

          <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[#396BA4]" />
              <h3 className="text-sm font-bold text-[#1E396A] dark:text-white">
                Pharmacy Branches ({branches.length})
              </h3>
            </div>

            {branches.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No branches configured yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {branches.map((b) => (
                  <div key={b.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {b.branchName} ({b.branchCode}) {b.isPrimary ? '· Primary' : ''}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400">
                        {[b.city, b.address, b.phone].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await pharmacyService.deleteBranch(b.id);
                          setBranches((prev) => prev.filter((x) => x.id !== b.id));
                          showToast(`Removed branch ${b.branchName}.`);
                        } catch (err) {
                          showToast(
                            err instanceof ApiError ? err.message : 'Unable to remove branch.',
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
                placeholder="Code"
                value={newBranch.branchCode}
                onChange={(e) => setNewBranch({ ...newBranch, branchCode: e.target.value })}
                className="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
              <input
                type="text"
                placeholder="Branch Name"
                value={newBranch.branchName}
                onChange={(e) => setNewBranch({ ...newBranch, branchName: e.target.value })}
                className="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
              <input
                type="text"
                placeholder="City"
                value={newBranch.city}
                onChange={(e) => setNewBranch({ ...newBranch, city: e.target.value })}
                className="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
              <input
                type="text"
                placeholder="Phone"
                value={newBranch.phone}
                onChange={(e) => setNewBranch({ ...newBranch, phone: e.target.value })}
                className="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
              <button
                type="button"
                disabled={!newBranch.branchCode.trim() || !newBranch.branchName.trim() || savingBranch}
                onClick={handleAddBranch}
                className="px-3 py-1.5 rounded-lg bg-[#1E396A] text-white text-xs font-semibold disabled:opacity-40"
              >
                {savingBranch ? 'Adding...' : 'Add Branch'}
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
};
