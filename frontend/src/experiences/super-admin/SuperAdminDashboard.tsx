import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  Edit3,
  Eye,
  FileText,
  FolderOpen,
  KeyRound,
  LayoutDashboard,
  Lock,
  Play,
  Plus,
  Search as SearchIcon,
  Settings as SettingsIcon,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  Users,
  XCircle,
} from 'lucide-react';
import { ErrorRetryPanel, LoadingPanel } from '../../components/ui/AsyncState';
import {
  DistributionBreakdown,
  DonutOverviewChart,
} from '../../components/ui/Charts';
import { DashboardShell, SidebarNavItem } from '../../components/ui/DashboardShell';
import { ColumnDef, DataTable } from '../../components/ui/DataTable';
import { DeleteConfirmModal } from '../../components/ui/DeleteConfirmModal';
import { KpiCard } from '../../components/ui/KpiCard';
import { Modal } from '../../components/ui/Modal';
import {
  GreetingHeader,
  LeaderboardCard,
  RemindersCard,
} from '../../components/ui/NexoraWidgets';
import { RecentlyActionsCard } from '../../components/ui/RecentlyActionsCard';
import { StatusLabel } from '../../components/ui/StatusLabel';
import { ApiError } from '../../core/api/apiClient';
import {
  auditService,
  filesService,
  identityService,
  notificationsService,
  platformService,
  reportsService,
  tenantsService,
} from '../../core/api/services';
import type {
  ApproveApplicationResultDto,
  AuditTrailEntryDto,
  BusinessApplicationDto,
  InAppNotificationDto,
  PlatformDashboardDto,
  PlatformSettingsDto,
  RecentActionDto,
  ReportDefinitionDto,
  ReportExecutionLogDto,
  ReportSummaryDto,
  RoleDto,
  StoredFileDto,
  TenantResponse,
} from '../../core/api/services/types';
import { useAuth } from '../../core/auth/AuthContext';
import {
  AuthUserDto,
  formatTenantStatusLabel,
  normalizeTenantStatus,
  normalizeTenantType,
  toTenantStatusCode,
  toTenantTypeCode,
} from '../../core/auth/authTypes';
import { AuditLogRecord, BusinessType, ExperienceRole, NotificationRecord } from '../../types/erp';

interface SuperAdminDashboardProps {
  onNavigateRole: (role: ExperienceRole) => void;
}

type SuperAdminPage =
  | 'dashboard'
  | 'applications'
  | 'tenants_all'
  | 'tenants_pharmacies'
  | 'tenants_pharmaceutical'
  | 'accounts'
  | 'reports'
  | 'notifications'
  | 'audit_logs'
  | 'files'
  | 'system_config'
  | 'search'
  | 'settings';

const NAV_ITEMS: SidebarNavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: 'applications', label: 'Applications', icon: <ClipboardList className="h-4 w-4" /> },
  {
    id: 'tenants',
    label: 'Tenants',
    icon: <Building2 className="h-4 w-4" />,
    children: [
      { id: 'tenants_all', label: 'All Tenants' },
      { id: 'tenants_pharmacies', label: 'Pharmacies' },
      { id: 'tenants_pharmaceutical', label: 'Pharmaceuticals' },
    ],
  },
  { id: 'accounts', label: 'Account Management', icon: <Users className="h-4 w-4" /> },
  { id: 'reports', label: 'Reports', icon: <BarChart3 className="h-4 w-4" /> },
  { id: 'notifications', label: 'Notifications', icon: <Bell className="h-4 w-4" /> },
  { id: 'audit_logs', label: 'Audit Logs', icon: <Activity className="h-4 w-4" /> },
  { id: 'files', label: 'File Management', icon: <FolderOpen className="h-4 w-4" /> },
  { id: 'system_config', label: 'System Configuration', icon: <Sliders className="h-4 w-4" /> },
  { id: 'search', label: 'Search', icon: <SearchIcon className="h-4 w-4" /> },
  { id: 'settings', label: 'Settings', icon: <SettingsIcon className="h-4 w-4" /> },
];

const PAGE_TITLES: Record<SuperAdminPage, string> = {
  dashboard: 'Platform Overview',
  applications: 'Tenant Applications',
  tenants_all: 'All Tenants',
  tenants_pharmacies: 'Pharmacy Tenants',
  tenants_pharmaceutical: 'Pharmaceutical Tenants',
  accounts: 'Account Management',
  reports: 'Platform Reports',
  notifications: 'Platform Notifications',
  audit_logs: 'Audit Logs',
  files: 'File Management',
  system_config: 'System Configuration',
  search: 'Platform Global Search',
  settings: 'Platform Settings',
};

function generateCsprngTempPassword(length = 16): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const special = '!@#$%^&*-_';
  const all = upper + lower + digits + special;
  const pick = (chars: string, byte: number) => chars[byte % chars.length];

  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);

  const chars: string[] = [
    pick(upper, bytes[0]),
    pick(lower, bytes[1]),
    pick(digits, bytes[2]),
    pick(special, bytes[3]),
  ];
  for (let i = 4; i < length; i++) {
    chars.push(pick(all, bytes[i]));
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = bytes[i] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const SuperAdminDashboard: React.FC<SuperAdminDashboardProps> = ({ onNavigateRole }) => {
  const { user, logout } = useAuth();

  const [activePage, setActivePage] = useState<SuperAdminPage>('dashboard');
  const [globalSearch, setGlobalSearch] = useState('');
  const [dateRange, setDateRange] = useState('Current Month');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const [dashboardStats, setDashboardStats] = useState<PlatformDashboardDto | null>(null);
  const [applications, setApplications] = useState<BusinessApplicationDto[]>([]);
  const [tenants, setTenants] = useState<TenantResponse[]>([]);
  const [accounts, setAccounts] = useState<AuthUserDto[]>([]);
  const [roles, setRoles] = useState<RoleDto[]>([]);
  const [notifications, setNotifications] = useState<InAppNotificationDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [auditEntries, setAuditEntries] = useState<AuditTrailEntryDto[]>([]);
  const [recentActions, setRecentActions] = useState<RecentActionDto[]>([]);
  const [storedFiles, setStoredFiles] = useState<StoredFileDto[]>([]);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettingsDto | null>(null);

  const [reportSummary, setReportSummary] = useState<ReportSummaryDto | null>(null);
  const [reportCatalog, setReportCatalog] = useState<ReportDefinitionDto[]>([]);
  const [reportExecutions, setReportExecutions] = useState<ReportExecutionLogDto[]>([]);
  const [reportPeriod, setReportPeriod] = useState<'weekly' | 'monthly' | 'yearly'>('monthly');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Applications filters & modals
  const [appStatusFilter, setAppStatusFilter] = useState('All');
  const [appTypeFilter, setAppTypeFilter] = useState<'All' | BusinessType>('All');
  const [selectedApp, setSelectedApp] = useState<BusinessApplicationDto | null>(null);
  const [rejectModalApp, setRejectModalApp] = useState<BusinessApplicationDto | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [processingAppId, setProcessingAppId] = useState<string | null>(null);

  const [provisionSummary, setProvisionSummary] = useState<ApproveApplicationResultDto | null>(
    null
  );
  const [oneTimeAccountCredential, setOneTimeAccountCredential] = useState<{
    email: string;
    temporaryPassword: string;
    actionLabel: string;
  } | null>(null);

  // Tenant details, edit, creation modals
  const [selectedTenant, setSelectedTenant] = useState<TenantResponse | null>(null);
  const [editingTenant, setEditingTenant] = useState<TenantResponse | null>(null);
  const [editTenantForm, setEditTenantForm] = useState({
    businessName: '',
    ownerName: '',
    contactPhone: '',
    city: '',
    address: '',
    expiryAlertDays: 90,
    lowStockThresholdDefault: 20,
  });
  const [createTenantOpen, setCreateTenantOpen] = useState(false);
  const [newTenantForm, setNewTenantForm] = useState({
    businessName: '',
    businessType: 'Pharmacy' as BusinessType,
    ownerName: '',
    contactEmail: '',
    contactPhone: '',
    city: '',
    address: '',
    registrationNumber: '',
    licenseNumber: '',
  });
  const [savingTenant, setSavingTenant] = useState(false);

  // Account creation, view, edit & reset modals
  const [createAccountOpen, setCreateAccountOpen] = useState(false);
  const [newAccountForm, setNewAccountForm] = useState({
    tenantId: '',
    fullName: '',
    email: '',
    roleName: 'PharmacyAdmin',
    temporaryPassword: '',
    mustChangePassword: true,
  });
  const [viewingAccount, setViewingAccount] = useState<AuthUserDto | null>(null);
  const [editingAccount, setEditingAccount] = useState<AuthUserDto | null>(null);
  const [editAccountForm, setEditAccountForm] = useState({
    fullName: '',
    isActive: true,
  });
  const [resetTargetAccount, setResetTargetAccount] = useState<AuthUserDto | null>(null);
  const [resetTempPassword, setResetTempPassword] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);

  // Files & Audit Log modals
  const [deleteTargetFile, setDeleteTargetFile] = useState<StoredFileDto | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [viewingAudit, setViewingAudit] = useState<AuditTrailEntryDto | null>(null);

  // System config draft
  const [configDraft, setConfigDraft] = useState({
    platformName: '',
    supportEmail: '',
    supportPhone: '',
    defaultExpiryAlertDays: 90,
    defaultLowStockThresholdPharmacy: 20,
    defaultLowStockThresholdPharmaceutical: 50,
    enforceFirstLoginPasswordChange: true,
    allowPublicApplications: true,
  });
  const [savingConfig, setSavingConfig] = useState(false);

  const showToast = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ message: msg, type });
    setTimeout(() => setToast(null), 5000);
  }, []);

  const loadPlatformData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [
        dashRes,
        appsRes,
        tenantsRes,
        usersRes,
        rolesRes,
        notifRes,
        unreadRes,
        auditListRes,
        recentRes,
        filesRes,
        settingsRes,
        repSummaryRes,
        repCatalogRes,
        repExecRes,
      ] = await Promise.all([
        platformService.getDashboard().catch(() => null),
        platformService.listApplications({ pageSize: 200 }).catch(() => ({
          items: [] as BusinessApplicationDto[],
        })),
        tenantsService.getAll().catch(() => [] as TenantResponse[]),
        identityService.getUsers().catch(() => [] as AuthUserDto[]),
        identityService.getRoles().catch(() => [] as RoleDto[]),
        notificationsService.list({ pageSize: 50 }).catch(() => ({
          items: [] as InAppNotificationDto[],
        })),
        notificationsService.getUnreadCount().catch(() => 0),
        auditService.list({ pageSize: 100 }).catch(() => ({
          items: [] as AuditTrailEntryDto[],
        })),
        auditService.getRecent(10).catch(() => [] as RecentActionDto[]),
        filesService.list({ pageSize: 100 }).catch(() => ({ items: [] as StoredFileDto[] })),
        platformService.getSettings().catch(() => null),
        reportsService.getSummary(reportPeriod).catch(() => null),
        reportsService.getCatalog().catch(() => [] as ReportDefinitionDto[]),
        reportsService.getExecutions({ pageSize: 30 }).catch(() => ({
          items: [] as ReportExecutionLogDto[],
        })),
      ]);

      setDashboardStats(dashRes);
      setApplications(appsRes.items);
      setTenants(tenantsRes);
      setAccounts(usersRes);
      setRoles(rolesRes);
      setNotifications(notifRes.items);
      setUnreadCount(unreadRes);
      setAuditEntries(auditListRes.items);
      setRecentActions(recentRes);
      setStoredFiles(filesRes.items);
      setPlatformSettings(settingsRes);
      setReportSummary(repSummaryRes);
      setReportCatalog(repCatalogRes);
      setReportExecutions(repExecRes.items);

      if (settingsRes) {
        setConfigDraft({
          platformName: settingsRes.platformName,
          supportEmail: settingsRes.supportEmail,
          supportPhone: settingsRes.supportPhone,
          defaultExpiryAlertDays: settingsRes.defaultExpiryAlertDays,
          defaultLowStockThresholdPharmacy: settingsRes.defaultLowStockThresholdPharmacy,
          defaultLowStockThresholdPharmaceutical:
            settingsRes.defaultLowStockThresholdPharmaceutical,
          enforceFirstLoginPasswordChange: settingsRes.enforceFirstLoginPasswordChange,
          allowPublicApplications: settingsRes.allowPublicApplications,
        });
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to load platform administration workspace.'
      );
    } finally {
      setLoading(false);
    }
  }, [reportPeriod]);

  useEffect(() => {
    void loadPlatformData();
  }, [loadPlatformData]);

  const shellNotifications: NotificationRecord[] = useMemo(
    () =>
      notifications.map((n) => ({
        id: n.id,
        scope: 'super_admin',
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
        actorRole: 'Platform Governance',
        action: a.action,
        resource: a.resource,
        resourceId: '',
        timestamp: a.timestampUtc,
        description: a.description,
        scope: 'super_admin',
        module: a.module,
      })),
    [recentActions]
  );

  const kpis = useMemo(() => {
    const totalPharmacies = tenants.filter(
      (t) => normalizeTenantType(t.businessType) === 'Pharmacy'
    ).length;
    const totalPharmaceuticals = tenants.filter(
      (t) => normalizeTenantType(t.businessType) === 'Pharmaceutical'
    ).length;
    const totalTenants = tenants.length;
    const pendingApps =
      dashboardStats?.pendingApplications ??
      applications.filter(
        (a) => a.status === 'Submitted' || a.status === 'UnderReview' || a.status === 'Under Review'
      ).length;
    const approvedApps =
      dashboardStats?.approvedApplications ??
      applications.filter((a) => a.status === 'Approved').length;
    const rejectedApps =
      dashboardStats?.rejectedApplications ??
      applications.filter((a) => a.status === 'Rejected').length;
    const activeAccounts = accounts.filter((a) => a.isActive).length;
    const suspendedTenants =
      dashboardStats?.suspendedTenants ??
      tenants.filter((t) => normalizeTenantStatus(t.status) === 'Suspended').length;
    const inactiveAccounts = accounts.filter((a) => !a.isActive).length;

    return {
      totalTenants,
      totalPharmacies,
      totalPharmaceuticals,
      pendingApps,
      approvedApps,
      rejectedApps,
      activeAccounts,
      suspendedAccounts: suspendedTenants + inactiveAccounts,
    };
  }, [tenants, dashboardStats, applications, accounts]);

  const filteredApplications = useMemo(() => {
    return applications.filter((a) => {
      const normalizedType = normalizeTenantType(a.businessType);
      const matchStatus =
        appStatusFilter === 'All' ||
        a.status.toLowerCase().replace(/\s+/g, '') ===
          appStatusFilter.toLowerCase().replace(/\s+/g, '');
      const matchType = appTypeFilter === 'All' || normalizedType === appTypeFilter;
      return matchStatus && matchType;
    });
  }, [applications, appStatusFilter, appTypeFilter]);

  const tenantList = useMemo(() => {
    if (activePage === 'tenants_pharmacies') {
      return tenants.filter((t) => normalizeTenantType(t.businessType) === 'Pharmacy');
    }
    if (activePage === 'tenants_pharmaceutical') {
      return tenants.filter((t) => normalizeTenantType(t.businessType) === 'Pharmaceutical');
    }
    return tenants;
  }, [tenants, activePage]);

  const tenantMap = useMemo(() => {
    const map: Record<string, TenantResponse> = {};
    for (const t of tenants) {
      map[t.id] = t;
    }
    return map;
  }, [tenants]);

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

  const handleVerifyApp = async (app: BusinessApplicationDto) => {
    setProcessingAppId(app.id);
    try {
      const updated = await platformService.markUnderReview(app.id);
      setApplications((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      setSelectedApp(updated);
      showToast(`Application ${updated.referenceNumber} marked Under Review.`);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to mark under review.', 'error');
    } finally {
      setProcessingAppId(null);
    }
  };

  const handleApproveApp = async (app: BusinessApplicationDto) => {
    setProcessingAppId(app.id);
    try {
      const result = await platformService.approveApplication(app.id);
      setSelectedApp(null);
      setProvisionSummary(result);
      showToast(
        `Approved ${app.businessName}. Provisioned tenant ${result.tenantCode} and initial admin account.`
      );
      await loadPlatformData();
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : 'Unable to approve & provision application.',
        'error'
      );
    } finally {
      setProcessingAppId(null);
    }
  };

  const handleRejectApp = async () => {
    if (!rejectModalApp || !rejectReason.trim()) return;
    setProcessingAppId(rejectModalApp.id);
    try {
      await platformService.rejectApplication(rejectModalApp.id, rejectReason.trim());
      showToast(`Application ${rejectModalApp.referenceNumber} rejected.`);
      setRejectModalApp(null);
      setRejectReason('');
      await loadPlatformData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to reject application.', 'error');
    } finally {
      setProcessingAppId(null);
    }
  };

  const handleToggleTenantStatus = async (tenant: TenantResponse) => {
    const current = normalizeTenantStatus(tenant.status);
    const nextStatus = current === 'Active' ? 'Suspended' : 'Active';
    try {
      await tenantsService.updateStatus(tenant.id, {
        status: toTenantStatusCode(nextStatus),
      });
      showToast(`${tenant.businessName} status updated to ${nextStatus}.`);
      await loadPlatformData();
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : 'Unable to update tenant status.',
        'error'
      );
    }
  };

  const handleCreateTenant = async () => {
    if (!newTenantForm.businessName.trim() || !newTenantForm.ownerName.trim()) return;
    setSavingTenant(true);
    try {
      const created = await tenantsService.create({
        businessName: newTenantForm.businessName.trim(),
        businessType: toTenantTypeCode(newTenantForm.businessType),
        ownerName: newTenantForm.ownerName.trim(),
        contactEmail: newTenantForm.contactEmail.trim(),
        contactPhone: newTenantForm.contactPhone.trim(),
        city: newTenantForm.city.trim(),
        address: newTenantForm.address.trim(),
        registrationNumber: newTenantForm.registrationNumber.trim(),
        licenseNumber: newTenantForm.licenseNumber.trim(),
      });
      setCreateTenantOpen(false);
      showToast(`Created tenant ${created.businessName} (${created.code}).`);
      setNewTenantForm({
        businessName: '',
        businessType: 'Pharmacy',
        ownerName: '',
        contactEmail: '',
        contactPhone: '',
        city: '',
        address: '',
        registrationNumber: '',
        licenseNumber: '',
      });
      await loadPlatformData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to create tenant.', 'error');
    } finally {
      setSavingTenant(false);
    }
  };

  const handleSaveTenantEdit = async () => {
    if (!editingTenant) return;
    setSavingTenant(true);
    try {
      await tenantsService.update(editingTenant.id, editTenantForm);
      showToast(`Updated tenant ${editTenantForm.businessName}.`);
      setEditingTenant(null);
      await loadPlatformData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to update tenant.', 'error');
    } finally {
      setSavingTenant(false);
    }
  };

  const handleCreateAccount = async () => {
    if (!newAccountForm.fullName.trim() || !newAccountForm.email.includes('@')) return;
    const isSuper = newAccountForm.roleName === 'SuperAdmin';
    const selectedTenantObj = tenants.find((t) => t.id === newAccountForm.tenantId) || null;
    if (!isSuper && !selectedTenantObj) {
      showToast('Select a tenant organization for tenant admin accounts.', 'error');
      return;
    }

    const tempPassword =
      newAccountForm.temporaryPassword.trim() || generateCsprngTempPassword(16);
    const resolvedTenantType = isSuper
      ? toTenantTypeCode('Platform')
      : toTenantTypeCode(
          normalizeTenantType(selectedTenantObj!.businessType) === 'Pharmaceutical'
            ? 'Pharmaceutical'
            : 'Pharmacy'
        );

    setSavingAccount(true);
    try {
      await identityService.createUser({
        email: newAccountForm.email.trim(),
        fullName: newAccountForm.fullName.trim(),
        password: tempPassword,
        tenantId: isSuper ? null : selectedTenantObj!.id,
        tenantType: resolvedTenantType,
        roles: [newAccountForm.roleName],
        mustChangePassword: newAccountForm.mustChangePassword,
      });
      setCreateAccountOpen(false);
      setOneTimeAccountCredential({
        email: newAccountForm.email.trim(),
        temporaryPassword: tempPassword,
        actionLabel: 'Account Provisioned',
      });
      setNewAccountForm({
        tenantId: tenants[0]?.id || '',
        fullName: '',
        email: '',
        roleName: 'PharmacyAdmin',
        temporaryPassword: '',
        mustChangePassword: true,
      });
      await loadPlatformData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to create account.', 'error');
    } finally {
      setSavingAccount(false);
    }
  };

  const handleResetPassword = async () => {
    if (!resetTargetAccount) return;
    const tempPass = resetTempPassword.trim() || generateCsprngTempPassword(16);
    setSavingAccount(true);
    try {
      await identityService.resetPassword({
        userId: resetTargetAccount.id,
        newTemporaryPassword: tempPass,
        forceChangeOnNextLogin: true,
      });
      setOneTimeAccountCredential({
        email: resetTargetAccount.email,
        temporaryPassword: tempPass,
        actionLabel: 'Temporary Password Reset',
      });
      setResetTargetAccount(null);
      setResetTempPassword('');
      await loadPlatformData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to reset password.', 'error');
    } finally {
      setSavingAccount(false);
    }
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      const updated = await platformService.updateSettings(configDraft);
      setPlatformSettings(updated);
      showToast('Platform configuration saved and logged to audit trail.');
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : 'Unable to save platform settings.',
        'error'
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingFile(true);
    try {
      await filesService.upload(file, 'compliance');
      showToast(`Uploaded ${file.name}.`);
      await loadPlatformData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'File upload failed.', 'error');
    } finally {
      setUploadingFile(false);
    }
  };

  const exportCsvReport = () => {
    const rows = [
      ['Metric', 'Value'],
      ['Total Applications', String(applications.length)],
      ['Pending Applications', String(kpis.pendingApps)],
      ['Approved Applications', String(kpis.approvedApps)],
      ['Rejected Applications', String(kpis.rejectedApps)],
      ['Total Tenants', String(kpis.totalTenants)],
      ['Pharmacy Tenants', String(kpis.totalPharmacies)],
      ['Pharmaceutical Tenants', String(kpis.totalPharmaceuticals)],
      ['Active Accounts', String(kpis.activeAccounts)],
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eClinic_platform_report_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported platform report CSV.');
  };

  // Table columns
  const appColumns: ColumnDef<BusinessApplicationDto>[] = [
    {
      key: 'ref',
      header: 'Ref #',
      render: (r) => (
        <span className="font-mono text-xs font-semibold text-[#1E396A] dark:text-sky-300">
          {r.referenceNumber}
        </span>
      ),
    },
    {
      key: 'business',
      header: 'Business Name',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">{r.businessName}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {r.ownerName} · {r.city}
          </p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (r) => (
        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
          {normalizeTenantType(r.businessType)}
        </span>
      ),
    },
    {
      key: 'date',
      header: 'Submitted',
      render: (r) => (
        <span className="text-xs tabular-nums text-slate-600 dark:text-slate-300">
          {r.createdAtUtc.slice(0, 10)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusLabel label={r.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => {
        const isPending = r.status === 'Submitted' || r.status === 'UnderReview' || r.status === 'Under Review';
        return (
          <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setSelectedApp(r)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-xs font-medium text-[#1E396A] dark:text-sky-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Eye className="h-3.5 w-3.5" />
              View
            </button>
            {isPending && (
              <>
                <button
                  type="button"
                  disabled={processingAppId === r.id}
                  onClick={() => handleApproveApp(r)}
                  className="px-2 py-1 rounded-md bg-[#16A34A] hover:bg-emerald-700 text-white text-xs font-medium disabled:opacity-40"
                >
                  Approve
                </button>
                <button
                  type="button"
                  disabled={processingAppId === r.id}
                  onClick={() => {
                    setRejectModalApp(r);
                    setRejectReason('');
                  }}
                  className="px-2 py-1 rounded-md bg-white dark:bg-[#0D1628] border border-red-200 dark:border-red-900/60 text-[#DC2626] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 text-xs font-medium"
                >
                  Reject
                </button>
              </>
            )}
          </div>
        );
      },
    },
  ];

  const tenantColumns: ColumnDef<TenantResponse>[] = [
    {
      key: 'code',
      header: 'Tenant Code',
      render: (t) => (
        <span className="font-mono text-xs font-semibold text-[#1E396A] dark:text-sky-300">
          {t.code}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'Business Name',
      render: (t) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">{t.businessName}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t.ownerName} · {t.city}
          </p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (t) => (
        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
          {normalizeTenantType(t.businessType)}
        </span>
      ),
    },
    {
      key: 'contact',
      header: 'Contact',
      render: (t) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">{t.contactEmail}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (t) => <StatusLabel label={formatTenantStatusLabel(t.status)} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (t) => {
        const status = normalizeTenantStatus(t.status);
        return (
          <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setSelectedTenant(t)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-xs font-medium text-[#1E396A] dark:text-sky-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Eye className="h-3.5 w-3.5" />
              View
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingTenant(t);
                setEditTenantForm({
                  businessName: t.businessName,
                  ownerName: t.ownerName,
                  contactPhone: t.contactPhone,
                  city: t.city,
                  address: t.address,
                  expiryAlertDays: t.expiryAlertDays,
                  lowStockThresholdDefault: t.lowStockThresholdDefault,
                });
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-xs font-medium text-[#396BA4] dark:text-sky-400 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => handleToggleTenantStatus(t)}
              className={`px-2 py-1 rounded-md text-xs font-medium border bg-white dark:bg-[#0D1628] ${
                status === 'Active'
                  ? 'border-amber-200 dark:border-amber-900/60 text-[#D97706] dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/50'
                  : 'border-emerald-200 dark:border-emerald-900/60 text-[#16A34A] dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50'
              }`}
            >
              {status === 'Active' ? 'Suspend' : 'Activate'}
            </button>
          </div>
        );
      },
    },
  ];

  const accountColumns: ColumnDef<AuthUserDto>[] = [
    {
      key: 'user',
      header: 'Administrator',
      render: (a) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">{a.fullName}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{a.email}</p>
        </div>
      ),
    },
    {
      key: 'tenant',
      header: 'Organization / Scope',
      render: (a) => (
        <span className="text-xs text-slate-700 dark:text-slate-200 font-medium">
          {a.tenantId ? tenantMap[a.tenantId]?.businessName || a.tenantId : 'Platform Governance'}
        </span>
      ),
    },
    {
      key: 'role',
      header: 'Role(s)',
      render: (a) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">
          {a.roles.join(', ') || normalizeTenantType(a.tenantType)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (a) => (
        <StatusLabel
          label={!a.isActive ? 'Locked' : a.mustChangePassword ? 'Pending Password Change' : 'Active'}
        />
      ),
    },
    {
      key: 'lastLogin',
      header: 'Last Login',
      render: (a) => (
        <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
          {a.lastLoginAtUtc ? a.lastLoginAtUtc.slice(0, 10) : 'Never'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (a) => (
        <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setViewingAccount(a)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-xs font-medium text-[#1E396A] dark:text-sky-300"
          >
            <Eye className="h-3.5 w-3.5" />
            View
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingAccount(a);
              setEditAccountForm({ fullName: a.fullName, isActive: a.isActive });
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-xs font-medium text-[#396BA4] dark:text-sky-400"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => {
              setResetTargetAccount(a);
              setResetTempPassword(generateCsprngTempPassword(16));
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      ),
    },
  ];

  const auditColumns: ColumnDef<AuditTrailEntryDto>[] = [
    {
      key: 'ts',
      header: 'Timestamp',
      render: (l) => (
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {l.timestampUtc.replace('T', ' ').slice(0, 19)}
        </span>
      ),
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (l) => (
        <div>
          <p className="text-xs font-semibold text-slate-800 dark:text-white">{l.actorEmail}</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">{l.actorRole}</p>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      render: (l) => (
        <span className="font-mono text-xs font-semibold text-[#1E396A] dark:text-sky-300">
          {l.action}
        </span>
      ),
    },
    {
      key: 'resource',
      header: 'Resource',
      render: (l) => (
        <span className="text-xs text-slate-700 dark:text-slate-300">
          {l.resource} · <span className="font-mono">{l.resourceId}</span>
        </span>
      ),
    },
    {
      key: 'desc',
      header: 'Description',
      render: (l) => <span className="text-xs text-slate-600 dark:text-slate-300">{l.description}</span>,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (l) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setViewingAudit(l)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-xs font-medium text-[#1E396A] dark:text-sky-300"
          >
            <Eye className="h-3.5 w-3.5" />
            View
          </button>
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <Lock className="h-3 w-3" />
            Immutable
          </span>
        </div>
      ),
    },
  ];

  const fileColumns: ColumnDef<StoredFileDto>[] = [
    {
      key: 'name',
      header: 'Document Name',
      render: (f) => (
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#1E396A] dark:text-sky-300">
          <FileText className="h-4 w-4 text-[#396BA4] dark:text-sky-400" />
          {f.originalFileName}
        </span>
      ),
    },
    {
      key: 'cat',
      header: 'Category',
      render: (f) => <span className="text-xs text-slate-600 dark:text-slate-300">{f.category}</span>,
    },
    {
      key: 'uploader',
      header: 'Uploaded By',
      render: (f) => (
        <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
          {f.uploadedByEmail}
        </span>
      ),
    },
    {
      key: 'size',
      header: 'Size',
      align: 'right',
      render: (f) => (
        <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
          {formatBytes(f.sizeBytes)}
        </span>
      ),
    },
    {
      key: 'date',
      header: 'Uploaded',
      render: (f) => (
        <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
          {f.createdAtUtc.slice(0, 10)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (f) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => filesService.download(f.id, f.originalFileName)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-xs font-medium text-[#1E396A] dark:text-sky-300"
          >
            <Download className="h-3.5 w-3.5" />
            Download
          </button>
          <button
            type="button"
            onClick={() => setDeleteTargetFile(f)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#0D1628] text-xs font-medium text-[#DC2626] dark:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>
      ),
    },
  ];

  const adminName = user?.fullName || user?.email || 'Super Admin';
  const firstName = adminName.split(/\s+/)[0] || 'Admin';

  return (
    <DashboardShell
      roleLabel={`${platformSettings?.platformName || "MI'AH ICT Solutions"} · Super Admin`}
      userName={adminName}
      userEmail={user?.email || ''}
      pageTitle={PAGE_TITLES[activePage]}
      breadcrumb="Platform Administration"
      navItems={NAV_ITEMS}
      activeNavId={activePage}
      onSelectNav={(id) => setActivePage(id as SuperAdminPage)}
      sidebarQuickActions={[
        {
          label: 'Review Applications',
          icon: <ClipboardList className="h-3.5 w-3.5" />,
          onClick: () => setActivePage('applications'),
        },
        {
          label: 'Create Admin Account',
          icon: <Plus className="h-3.5 w-3.5" />,
          onClick: () => {
            setNewAccountForm({
              tenantId: tenants[0]?.id || '',
              fullName: '',
              email: '',
              roleName: 'PharmacyAdmin',
              temporaryPassword: generateCsprngTempPassword(16),
              mustChangePassword: true,
            });
            setCreateAccountOpen(true);
          },
        },
        {
          label: 'Manage All Tenants',
          icon: <Building2 className="h-3.5 w-3.5" />,
          onClick: () => setActivePage('tenants_all'),
        },
        {
          label: 'Audit Trail',
          icon: <Activity className="h-3.5 w-3.5" />,
          onClick: () => setActivePage('audit_logs'),
        },
        {
          label: 'System Config',
          icon: <Sliders className="h-3.5 w-3.5" />,
          onClick: () => setActivePage('system_config'),
        },
      ]}
      onQuickPlusClick={() => {
        setNewAccountForm({
          tenantId: tenants[0]?.id || '',
          fullName: '',
          email: '',
          roleName: 'PharmacyAdmin',
          temporaryPassword: generateCsprngTempPassword(16),
          mustChangePassword: true,
        });
        setCreateAccountOpen(true);
      }}
      notifications={shellNotifications}
      unreadCountOverride={unreadCount}
      onMarkNotificationRead={handleMarkNotificationRead}
      onMarkAllNotificationsRead={handleMarkAllRead}
      globalSearchValue={globalSearch}
      onGlobalSearchChange={setGlobalSearch}
      onGlobalSearchSubmit={() => setActivePage('search')}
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

      {loading ? (
        <LoadingPanel label="Loading platform governance workspace..." />
      ) : error ? (
        <ErrorRetryPanel message={error} onRetry={loadPlatformData} />
      ) : (
        <>
          {activePage === 'dashboard' && (
            <div className="space-y-5">
              <GreetingHeader
                title={`Welcome back, ${firstName}!`}
                subtitle="Live governance, onboarding approvals, tenant administration, and platform security."
                dateRange={dateRange}
                onDateRangeChange={setDateRange}
                filterLabel="Review Queue"
                onFilterClick={() => setActivePage('applications')}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <KpiCard
                  label="Total Tenants"
                  value={kpis.totalTenants}
                  subtext="Provisioned organizations"
                  tone="navy"
                  icon={<Building2 className="h-5 w-5" />}
                  onClick={() => setActivePage('tenants_all')}
                />
                <KpiCard
                  label="Total Pharmacies"
                  value={kpis.totalPharmacies}
                  subtext="Operational retail & lab nodes"
                  tone="blue"
                  icon={<ShieldCheck className="h-5 w-5" />}
                  onClick={() => setActivePage('tenants_pharmacies')}
                />
                <KpiCard
                  label="Total Pharmaceutical"
                  value={kpis.totalPharmaceuticals}
                  subtext="Wholesale & supply hubs"
                  tone="orange"
                  icon={<Users className="h-5 w-5" />}
                  onClick={() => setActivePage('tenants_pharmaceutical')}
                />
                <KpiCard
                  label="Pending Applications"
                  value={kpis.pendingApps}
                  subtext={`${kpis.approvedApps} approved · ${kpis.rejectedApps} rejected`}
                  tone="warning"
                  icon={<ClipboardList className="h-5 w-5" />}
                  ringPercent={Math.round(
                    (kpis.approvedApps / Math.max(1, applications.length)) * 100
                  )}
                  onClick={() => setActivePage('applications')}
                />
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <KpiCard
                  label="Approved Applications"
                  value={kpis.approvedApps}
                  subtext="Provisioned tenant workspaces"
                  tone="success"
                  icon={<CheckCircle2 className="h-4 w-4" />}
                  onClick={() => setActivePage('applications')}
                />
                <KpiCard
                  label="Rejected Applications"
                  value={kpis.rejectedApps}
                  subtext="Declined verifications"
                  tone="error"
                  icon={<XCircle className="h-4 w-4" />}
                  onClick={() => setActivePage('applications')}
                />
                <KpiCard
                  label="Active Accounts"
                  value={kpis.activeAccounts}
                  subtext="Verified user logins"
                  tone="blue"
                  icon={<Users className="h-4 w-4" />}
                  onClick={() => setActivePage('accounts')}
                />
                <KpiCard
                  label="Suspended / Locked"
                  value={kpis.suspendedAccounts}
                  subtext="Restricted tenants or logins"
                  tone="warning"
                  icon={<Sliders className="h-4 w-4" />}
                  onClick={() => setActivePage('tenants_all')}
                />
              </div>

              <div className="grid lg:grid-cols-12 gap-5">
                <div className="lg:col-span-4 bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <h2 className="text-sm font-bold text-[#1E396A] dark:text-white">
                      Tenants Overview
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActivePage('tenants_all')}
                      className="text-xs font-semibold text-[#396BA4] dark:text-sky-400 hover:underline"
                    >
                      View All
                    </button>
                  </div>
                  <DonutOverviewChart
                    centerValue={kpis.totalTenants}
                    centerLabel="Total Tenants"
                    items={[
                      {
                        label: 'Pharmacies',
                        value: kpis.totalPharmacies,
                        color: '#F05D21',
                      },
                      {
                        label: 'Pharmaceutical',
                        value: kpis.totalPharmaceuticals,
                        color: '#1E396A',
                      },
                      {
                        label: 'Pending Apps',
                        value: kpis.pendingApps,
                        color: '#396BA4',
                      },
                    ]}
                  />
                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Approval Rate</span>
                    <span className="font-bold text-[#16A34A] dark:text-emerald-400 tabular-nums">
                      {Math.round(
                        (kpis.approvedApps / Math.max(1, applications.length)) * 100
                      )}
                      %
                    </span>
                  </div>
                </div>

                <div className="lg:col-span-4">
                  <LeaderboardCard
                    title="Provisioned Tenants"
                    actionLabel="View All"
                    onAction={() => setActivePage('tenants_all')}
                    rows={tenants.slice(0, 5).map((t, idx) => ({
                      id: t.id,
                      name: t.businessName,
                      valueText: t.code,
                      percent: normalizeTenantStatus(t.status) === 'Active' ? 100 : 40,
                      color: idx === 0 ? '#F05D21' : '#396BA4',
                    }))}
                  />
                </div>

                <div className="lg:col-span-4">
                  <RemindersCard
                    title="Applications & Alerts"
                    actionLabel="View All"
                    onAction={() => setActivePage('notifications')}
                    items={[
                      ...applications.slice(0, 2).map((app) => ({
                        id: app.id,
                        timeLabel: app.createdAtUtc.slice(5, 10),
                        name: app.businessName,
                        detail: `${normalizeTenantType(app.businessType)} · ${app.status}`,
                        icon: <Eye className="h-3.5 w-3.5" />,
                        accentBg: 'bg-orange-50 dark:bg-orange-950/60 text-[#F05D21]',
                        onClick: () => setSelectedApp(app),
                      })),
                      ...notifications.slice(0, 2).map((n) => ({
                        id: n.id,
                        timeLabel: n.createdAtUtc.slice(5, 10),
                        name: n.title,
                        detail: n.message,
                        icon: <Bell className="h-3.5 w-3.5" />,
                        accentBg:
                          'bg-[#F4F6F9] dark:bg-slate-800 text-[#1E396A] dark:text-sky-300',
                        onClick: () => setActivePage('notifications'),
                      })),
                    ]}
                  />
                </div>
              </div>

              <RecentlyActionsCard
                title="Recently Actions"
                subtitle="Latest platform governance, onboarding, tenant, and account actions"
                activities={activityRecords}
                maxItems={6}
                viewAllLabel="View All"
                onViewAll={() => setActivePage('audit_logs')}
              />
            </div>
          )}

          {activePage === 'applications' && (
            <DataTable
              data={filteredApplications}
              columns={appColumns}
              keyExtractor={(a) => a.id}
              searchPlaceholder="Search ref #, business name, owner, city..."
              emptyMessage="No onboarding applications submitted yet."
              searchFilter={(a, q) =>
                a.referenceNumber.toLowerCase().includes(q) ||
                a.businessName.toLowerCase().includes(q) ||
                a.ownerName.toLowerCase().includes(q) ||
                a.city.toLowerCase().includes(q)
              }
              toolbarExtra={
                <>
                  <select
                    value={appTypeFilter}
                    onChange={(e) => setAppTypeFilter(e.target.value as 'All' | BusinessType)}
                    className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] text-slate-700 dark:text-slate-200"
                  >
                    <option value="All">All Business Types</option>
                    <option value="Pharmacy">Pharmacy</option>
                    <option value="Pharmaceutical">Pharmaceutical</option>
                  </select>
                  <select
                    value={appStatusFilter}
                    onChange={(e) => setAppStatusFilter(e.target.value)}
                    className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] text-slate-700 dark:text-slate-200"
                  >
                    <option value="All">All Statuses</option>
                    <option value="Submitted">Submitted</option>
                    <option value="UnderReview">Under Review</option>
                    <option value="Approved">Approved</option>
                    <option value="Rejected">Rejected</option>
                  </select>
                </>
              }
            />
          )}

          {(activePage === 'tenants_all' ||
            activePage === 'tenants_pharmacies' ||
            activePage === 'tenants_pharmaceutical') && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { id: 'tenants_all', label: 'All Tenants' },
                      { id: 'tenants_pharmacies', label: 'Pharmacies' },
                      { id: 'tenants_pharmaceutical', label: 'Pharmaceuticals' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActivePage(tab.id)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        activePage === tab.id
                          ? 'bg-[#1E396A] text-white'
                          : 'bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setCreateTenantOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold"
                >
                  <Plus className="h-4 w-4" />
                  Create Tenant
                </button>
              </div>

              <DataTable
                data={tenantList}
                columns={tenantColumns}
                keyExtractor={(t) => t.id}
                searchPlaceholder="Search tenant code, name, city..."
                emptyMessage="No tenants found in this category."
                searchFilter={(t, q) =>
                  t.code.toLowerCase().includes(q) ||
                  t.businessName.toLowerCase().includes(q) ||
                  t.city.toLowerCase().includes(q)
                }
              />
            </div>
          )}

          {activePage === 'accounts' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Manage provisioned accounts, password reset policies, and role assignments. Plaintext passwords are never stored.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setNewAccountForm({
                      tenantId: tenants[0]?.id || '',
                      fullName: '',
                      email: '',
                      roleName: 'PharmacyAdmin',
                      temporaryPassword: generateCsprngTempPassword(16),
                      mustChangePassword: true,
                    });
                    setCreateAccountOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold"
                >
                  <Plus className="h-4 w-4" />
                  Create Initial Account
                </button>
              </div>

              <DataTable
                data={accounts}
                columns={accountColumns}
                keyExtractor={(a) => a.id}
                searchPlaceholder="Search administrator name, email..."
                emptyMessage="No user accounts found."
                searchFilter={(a, q) =>
                  a.fullName.toLowerCase().includes(q) || a.email.toLowerCase().includes(q)
                }
              />
            </div>
          )}

          {activePage === 'reports' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <select
                    value={reportPeriod}
                    onChange={(e) =>
                      setReportPeriod(e.target.value as 'weekly' | 'monthly' | 'yearly')
                    }
                    className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] text-slate-700 dark:text-slate-200"
                  >
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={exportCsvReport}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#396BA4] hover:bg-[#2d588a] text-white text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
              </div>

              <div className="grid md:grid-cols-2 gap-6">
                <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                  <h2 className="text-sm font-bold text-[#1E396A] dark:text-white mb-4">
                    Business Type Distribution
                  </h2>
                  <DistributionBreakdown
                    items={[
                      {
                        label: 'Pharmacies',
                        value:
                          reportSummary?.platform?.activePharmacyTenants ?? kpis.totalPharmacies,
                        color: '#F05D21',
                      },
                      {
                        label: 'Pharmaceutical Businesses',
                        value:
                          reportSummary?.platform?.activePharmaceuticalTenants ??
                          kpis.totalPharmaceuticals,
                        color: '#1E396A',
                      },
                    ]}
                  />
                </div>
                <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                  <h2 className="text-sm font-bold text-[#1E396A] dark:text-white mb-4">
                    Tenant Operational Status
                  </h2>
                  <DistributionBreakdown
                    items={[
                      {
                        label: 'Active',
                        value: tenants.filter((t) => normalizeTenantStatus(t.status) === 'Active')
                          .length,
                        color: '#16A34A',
                      },
                      {
                        label: 'Suspended',
                        value: tenants.filter(
                          (t) => normalizeTenantStatus(t.status) === 'Suspended'
                        ).length,
                        color: '#DC2626',
                      },
                    ]}
                  />
                </div>
              </div>

              {reportCatalog.length > 0 && (
                <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <h3 className="text-sm font-bold text-[#1E396A] dark:text-white mb-3">
                    Platform Report Catalog
                  </h3>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {reportCatalog.map((def) => (
                      <div
                        key={def.code}
                        className="p-4 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3"
                      >
                        <div>
                          <p className="text-xs font-bold text-[#1E396A] dark:text-white">
                            {def.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                            {def.description}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await reportsService.execute(def.code, reportPeriod);
                              showToast(`Executed ${def.title} (${reportPeriod}).`);
                              await loadPlatformData();
                            } catch (err) {
                              showToast(
                                err instanceof ApiError ? err.message : 'Report execution failed.',
                                'error'
                              );
                            }
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1E396A] text-white text-xs font-semibold"
                        >
                          <Play className="h-3 w-3" />
                          Run Report
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {reportExecutions.length > 0 && (
                <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <h3 className="text-sm font-bold text-[#1E396A] dark:text-white mb-3">
                    Recent Report Executions
                  </h3>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {reportExecutions.map((ex) => (
                      <div key={ex.id} className="py-2 flex items-center justify-between gap-3">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {ex.reportTitle} ({ex.periodFilter})
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                          {ex.requestedByEmail} · {ex.executedAtUtc.slice(0, 10)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activePage === 'notifications' && (
            <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#1E396A] dark:text-white">
                  Platform Notifications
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
                    No platform notifications recorded yet.
                  </div>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`px-5 py-4 flex items-start justify-between gap-4 ${
                        n.isRead
                          ? 'bg-white dark:bg-[#111B2E]'
                          : 'bg-[#F4F6F9]/60 dark:bg-slate-800/40'
                      }`}
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {n.title}
                        </p>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                          {n.message}
                        </p>
                        <p className="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                          {n.createdAtUtc.slice(0, 10)}
                        </p>
                      </div>
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={() => handleMarkNotificationRead(n.id)}
                          className="px-3 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-xs font-medium text-[#1E396A] dark:text-sky-300 shrink-0"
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

          {activePage === 'audit_logs' && (
            <DataTable
              data={auditEntries}
              columns={auditColumns}
              keyExtractor={(l) => l.id}
              searchPlaceholder="Search actor, action, resource, description..."
              emptyMessage="No audit log entries recorded yet."
              searchFilter={(l, q) =>
                l.actorEmail.toLowerCase().includes(q) ||
                l.action.toLowerCase().includes(q) ||
                l.resourceId.toLowerCase().includes(q) ||
                l.description.toLowerCase().includes(q)
              }
            />
          )}

          {activePage === 'files' && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingFile ? 'Uploading...' : 'Upload Platform Document'}
                  <input
                    type="file"
                    disabled={uploadingFile}
                    onChange={handleUploadFile}
                    className="hidden"
                  />
                </label>
              </div>
              <DataTable
                data={storedFiles}
                columns={fileColumns}
                keyExtractor={(f) => f.id}
                searchPlaceholder="Search document name or uploader..."
                emptyMessage="No platform documents stored yet."
                searchFilter={(f, q) =>
                  f.originalFileName.toLowerCase().includes(q) ||
                  f.uploadedByEmail.toLowerCase().includes(q) ||
                  f.category.toLowerCase().includes(q)
                }
              />
            </div>
          )}

          {activePage === 'system_config' && (
            <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 max-w-3xl space-y-5">
              <div>
                <h2 className="text-base font-bold text-[#1E396A] dark:text-white">
                  Platform Configuration
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Global defaults applied across newly provisioned Pharmacy and Pharmaceutical tenants.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Platform Display Name
                  </label>
                  <input
                    type="text"
                    value={configDraft.platformName}
                    onChange={(e) =>
                      setConfigDraft({ ...configDraft, platformName: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Support Contact Email
                  </label>
                  <input
                    type="email"
                    value={configDraft.supportEmail}
                    onChange={(e) =>
                      setConfigDraft({ ...configDraft, supportEmail: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Support Phone
                  </label>
                  <input
                    type="tel"
                    value={configDraft.supportPhone}
                    onChange={(e) =>
                      setConfigDraft({ ...configDraft, supportPhone: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Default Near-Expiry Alert Window (Days)
                  </label>
                  <input
                    type="number"
                    value={configDraft.defaultExpiryAlertDays}
                    onChange={(e) =>
                      setConfigDraft({
                        ...configDraft,
                        defaultExpiryAlertDays: Number(e.target.value) || 90,
                      })
                    }
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={configDraft.enforceFirstLoginPasswordChange}
                    onChange={(e) =>
                      setConfigDraft({
                        ...configDraft,
                        enforceFirstLoginPasswordChange: e.target.checked,
                      })
                    }
                  />
                  Enforce mandatory password change on first login for newly provisioned tenant admins
                </label>
                <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={configDraft.allowPublicApplications}
                    onChange={(e) =>
                      setConfigDraft({
                        ...configDraft,
                        allowPublicApplications: e.target.checked,
                      })
                    }
                  />
                  Accept new business applications on the public website
                </label>
              </div>

              <button
                type="button"
                disabled={savingConfig}
                onClick={handleSaveConfig}
                className="px-5 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-sm font-semibold disabled:opacity-40"
              >
                {savingConfig ? 'Saving...' : 'Save Configuration'}
              </button>
            </div>
          )}

          {activePage === 'search' && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Search Across Applications, Tenants, and Accounts
                </label>
                <input
                  type="text"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="Type business name, ref #, city, or email..."
                  className="w-full px-4 py-2.5 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white focus:outline-none focus:border-[#396BA4]"
                />
              </div>

              <div className="grid md:grid-cols-2 gap-6">
                <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <h3 className="text-sm font-bold text-[#1E396A] dark:text-white mb-3">
                    Matching Tenants
                  </h3>
                  <div className="space-y-2.5">
                    {tenants
                      .filter(
                        (t) =>
                          !globalSearch.trim() ||
                          t.businessName.toLowerCase().includes(globalSearch.toLowerCase()) ||
                          t.code.toLowerCase().includes(globalSearch.toLowerCase()) ||
                          t.city.toLowerCase().includes(globalSearch.toLowerCase())
                      )
                      .map((t) => (
                        <div
                          key={t.id}
                          className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-transparent dark:border-slate-800 flex items-center justify-between"
                        >
                          <div>
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                              {t.businessName}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {t.code} · {normalizeTenantType(t.businessType)} · {t.city}
                            </p>
                          </div>
                          <StatusLabel label={formatTenantStatusLabel(t.status)} />
                        </div>
                      ))}
                  </div>
                </div>

                <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <h3 className="text-sm font-bold text-[#1E396A] dark:text-white mb-3">
                    Matching Applications
                  </h3>
                  <div className="space-y-2.5">
                    {applications
                      .filter(
                        (a) =>
                          !globalSearch.trim() ||
                          a.businessName.toLowerCase().includes(globalSearch.toLowerCase()) ||
                          a.referenceNumber.toLowerCase().includes(globalSearch.toLowerCase())
                      )
                      .map((a) => (
                        <div
                          key={a.id}
                          className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-transparent dark:border-slate-800 flex items-center justify-between"
                        >
                          <div>
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                              {a.businessName}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {a.referenceNumber} · {normalizeTenantType(a.businessType)}
                            </p>
                          </div>
                          <StatusLabel label={a.status} />
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activePage === 'settings' && (
            <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 max-w-2xl space-y-5">
              <h2 className="text-base font-bold text-[#1E396A] dark:text-white">
                Platform Administrator Profile
              </h2>
              <div className="grid sm:grid-cols-2 gap-4 text-sm">
                <div className="p-4 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-transparent dark:border-slate-800">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Signed-in Super Admin</p>
                  <p className="font-semibold text-[#1E396A] dark:text-white mt-1">{adminName}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {user?.email || '—'}
                  </p>
                </div>
                <div className="p-4 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-transparent dark:border-slate-800">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Platform Organization</p>
                  <p className="font-semibold text-[#1E396A] dark:text-white mt-1">
                    {platformSettings?.platformName || "MI'AH ICT Solutions"}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    Governance Control · {roles.length} Configured Roles
                  </p>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Application Details Modal */}
      <Modal
        open={selectedApp !== null}
        onClose={() => setSelectedApp(null)}
        title={selectedApp?.businessName || 'Application Details'}
        subtitle={
          selectedApp
            ? `${selectedApp.referenceNumber} · ${normalizeTenantType(selectedApp.businessType)} · Submitted ${selectedApp.createdAtUtc.slice(0, 10)}`
            : ''
        }
        footer={
          selectedApp && (
            <>
              {(selectedApp.status === 'Submitted' ||
                selectedApp.status === 'UnderReview' ||
                selectedApp.status === 'Under Review') && (
                <>
                  {selectedApp.status === 'Submitted' && (
                    <button
                      type="button"
                      disabled={processingAppId === selectedApp.id}
                      onClick={() => handleVerifyApp(selectedApp)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#396BA4] hover:bg-[#2d588a] text-white text-xs font-semibold"
                    >
                      <ShieldCheck className="h-4 w-4" />
                      Mark Under Review
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedApp;
                      setSelectedApp(null);
                      setRejectModalApp(target);
                      setRejectReason('');
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#0D1628] text-[#DC2626] dark:text-red-400 text-xs font-semibold"
                  >
                    <XCircle className="h-4 w-4" />
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={processingAppId === selectedApp.id}
                    onClick={() => handleApproveApp(selectedApp)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#16A34A] hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Approve &amp; Provision Tenant
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setSelectedApp(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
              >
                Close
              </button>
            </>
          )
        }
      >
        {selectedApp && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Application Status
              </span>
              <StatusLabel label={selectedApp.status} />
            </div>
            <div className="grid sm:grid-cols-2 gap-4 text-xs">
              <div>
                <p className="text-slate-500 dark:text-slate-400">Owner / Contact</p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {selectedApp.ownerName}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Email &amp; Phone</p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {selectedApp.email} · {selectedApp.phone}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Commercial Registration #</p>
                <p className="font-mono font-semibold text-[#1E396A] dark:text-sky-300 mt-0.5">
                  {selectedApp.registrationNumber}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">MOH License #</p>
                <p className="font-mono font-semibold text-[#1E396A] dark:text-sky-300 mt-0.5">
                  {selectedApp.licenseNumber}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-slate-500 dark:text-slate-400">City &amp; Address</p>
                <p className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                  {selectedApp.city} — {selectedApp.address}
                </p>
              </div>
            </div>
            {selectedApp.rejectionReason && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900/60 text-xs text-red-900 dark:text-red-200">
                <span className="font-semibold">Rejection Reason: </span>
                {selectedApp.rejectionReason}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Reject Reason Modal */}
      <Modal
        open={rejectModalApp !== null}
        onClose={() => setRejectModalApp(null)}
        title="Reject Application"
        subtitle={
          rejectModalApp
            ? `${rejectModalApp.referenceNumber} · ${rejectModalApp.businessName}`
            : ''
        }
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setRejectModalApp(null)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!rejectReason.trim() || processingAppId !== null}
              onClick={handleRejectApp}
              className="px-4 py-2 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-40"
            >
              Confirm Rejection
            </button>
          </>
        }
      >
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
          Rejection Reason *
        </label>
        <textarea
          rows={3}
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          placeholder="Specify missing registration or licensing documentation..."
          className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
        />
      </Modal>

      {/* Application Provisioning Result Modal (One-Time Temporary Password) */}
      <Modal
        open={provisionSummary !== null}
        onClose={() => setProvisionSummary(null)}
        title="Tenant & Initial Admin Provisioned"
        subtitle={
          provisionSummary
            ? `${provisionSummary.tenantCode} · ${provisionSummary.application.businessName}`
            : ''
        }
        maxWidthClass="max-w-lg"
        footer={
          <button
            type="button"
            onClick={() => setProvisionSummary(null)}
            className="px-4 py-2 rounded-lg bg-[#1E396A] text-white text-xs font-semibold"
          >
            Done
          </button>
        }
      >
        {provisionSummary && (
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 space-y-1">
              <p className="font-bold text-emerald-900 dark:text-emerald-200">
                Tenant Provisioned: {provisionSummary.tenantCode}
              </p>
              <p className="text-emerald-800 dark:text-emerald-300">
                Admin Email: <span className="font-mono">{provisionSummary.adminEmail}</span>
              </p>
              <p className="text-emerald-800 dark:text-emerald-300">
                WhatsApp Dispatch: {provisionSummary.whatsAppDispatchStatus}
              </p>
            </div>

            {provisionSummary.temporaryPassword && (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 space-y-2">
                <p className="font-semibold text-amber-900 dark:text-amber-200">
                  One-Time Temporary Password (Shown Once Only)
                </p>
                <div className="flex items-center justify-between gap-2 p-2 rounded bg-white dark:bg-[#0D1628] border border-amber-200 dark:border-amber-800">
                  <code className="font-mono font-bold text-[#1E396A] dark:text-sky-300">
                    {provisionSummary.temporaryPassword}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(provisionSummary.temporaryPassword);
                      showToast('Copied temporary password to clipboard.');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#1E396A] text-white font-semibold"
                  >
                    <Copy className="h-3 w-3" />
                    Copy
                  </button>
                </div>
                <p className="text-[11px] text-amber-800 dark:text-amber-300">
                  Deliver securely to the administrator. Mandatory password change is enforced on first sign-in.
                </p>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* One-Time Created / Reset Account Credential Modal */}
      <Modal
        open={oneTimeAccountCredential !== null}
        onClose={() => setOneTimeAccountCredential(null)}
        title={oneTimeAccountCredential?.actionLabel || 'Temporary Credential Issued'}
        subtitle={oneTimeAccountCredential?.email || ''}
        maxWidthClass="max-w-md"
        footer={
          <button
            type="button"
            onClick={() => setOneTimeAccountCredential(null)}
            className="px-4 py-2 rounded-lg bg-[#1E396A] text-white text-xs font-semibold"
          >
            Done
          </button>
        }
      >
        {oneTimeAccountCredential && (
          <div className="space-y-3 text-xs">
            <p className="text-slate-600 dark:text-slate-300">
              Share this one-time temporary password over a secure out-of-band channel. It is hashed in ASP.NET Core Identity and will not be shown again.
            </p>
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700">
              <code className="font-mono font-bold text-[#1E396A] dark:text-sky-300">
                {oneTimeAccountCredential.temporaryPassword}
              </code>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(oneTimeAccountCredential.temporaryPassword);
                  showToast('Copied temporary password.');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#1E396A] text-white font-semibold"
              >
                <Copy className="h-3 w-3" />
                Copy
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Tenant Details Modal */}
      <Modal
        open={selectedTenant !== null}
        onClose={() => setSelectedTenant(null)}
        title={selectedTenant?.businessName || 'Tenant Details'}
        subtitle={
          selectedTenant
            ? `${selectedTenant.code} · ${normalizeTenantType(selectedTenant.businessType)}`
            : ''
        }
      >
        {selectedTenant && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
              <span className="font-medium text-slate-600 dark:text-slate-300">Tenant Status</span>
              <StatusLabel label={formatTenantStatusLabel(selectedTenant.status)} />
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <p className="text-slate-500 dark:text-slate-400">Owner / Admin</p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {selectedTenant.ownerName}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Contact</p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {selectedTenant.contactEmail} · {selectedTenant.contactPhone}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Address</p>
                <p className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                  {selectedTenant.city} — {selectedTenant.address}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Registration &amp; License</p>
                <p className="font-mono font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                  {selectedTenant.registrationNumber} · {selectedTenant.licenseNumber}
                </p>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Tenant Modal */}
      <Modal
        open={editingTenant !== null}
        onClose={() => setEditingTenant(null)}
        title={`Edit Tenant — ${editingTenant?.code || ''}`}
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditingTenant(null)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savingTenant}
              onClick={handleSaveTenantEdit}
              className="px-4 py-2 rounded-lg bg-[#1E396A] text-white text-xs font-semibold disabled:opacity-40"
            >
              {savingTenant ? 'Saving...' : 'Save Changes'}
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Business Name *
              </label>
              <input
                type="text"
                value={editTenantForm.businessName}
                onChange={(e) =>
                  setEditTenantForm({ ...editTenantForm, businessName: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Owner Name *
              </label>
              <input
                type="text"
                value={editTenantForm.ownerName}
                onChange={(e) =>
                  setEditTenantForm({ ...editTenantForm, ownerName: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Phone
              </label>
              <input
                type="tel"
                value={editTenantForm.contactPhone}
                onChange={(e) =>
                  setEditTenantForm({ ...editTenantForm, contactPhone: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                City
              </label>
              <input
                type="text"
                value={editTenantForm.city}
                onChange={(e) => setEditTenantForm({ ...editTenantForm, city: e.target.value })}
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
              value={editTenantForm.address}
              onChange={(e) => setEditTenantForm({ ...editTenantForm, address: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
            />
          </div>
        </div>
      </Modal>

      {/* Create Tenant Modal */}
      <Modal
        open={createTenantOpen}
        onClose={() => setCreateTenantOpen(false)}
        title="Create Tenant Workspace"
        maxWidthClass="max-w-xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateTenantOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                !newTenantForm.businessName.trim() ||
                !newTenantForm.ownerName.trim() ||
                !newTenantForm.contactEmail.includes('@') ||
                savingTenant
              }
              onClick={handleCreateTenant}
              className="px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold disabled:opacity-40"
            >
              {savingTenant ? 'Creating...' : 'Create Tenant'}
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            {(['Pharmacy', 'Pharmaceutical'] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setNewTenantForm({ ...newTenantForm, businessType: type })}
                className={`p-3 rounded-xl border text-left ${
                  newTenantForm.businessType === type
                    ? 'border-[#F05D21] bg-orange-50/60 dark:bg-orange-950/30'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <p className="text-xs font-bold text-[#1E396A] dark:text-white">{type} Tenant</p>
              </button>
            ))}
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Business Name *
              </label>
              <input
                type="text"
                value={newTenantForm.businessName}
                onChange={(e) =>
                  setNewTenantForm({ ...newTenantForm, businessName: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Owner Name *
              </label>
              <input
                type="text"
                value={newTenantForm.ownerName}
                onChange={(e) => setNewTenantForm({ ...newTenantForm, ownerName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Contact Email *
              </label>
              <input
                type="email"
                value={newTenantForm.contactEmail}
                onChange={(e) =>
                  setNewTenantForm({ ...newTenantForm, contactEmail: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Contact Phone *
              </label>
              <input
                type="tel"
                value={newTenantForm.contactPhone}
                onChange={(e) =>
                  setNewTenantForm({ ...newTenantForm, contactPhone: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                City *
              </label>
              <input
                type="text"
                value={newTenantForm.city}
                onChange={(e) => setNewTenantForm({ ...newTenantForm, city: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Address *
              </label>
              <input
                type="text"
                value={newTenantForm.address}
                onChange={(e) => setNewTenantForm({ ...newTenantForm, address: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Commercial Registration # *
              </label>
              <input
                type="text"
                value={newTenantForm.registrationNumber}
                onChange={(e) =>
                  setNewTenantForm({ ...newTenantForm, registrationNumber: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                MOH License # *
              </label>
              <input
                type="text"
                value={newTenantForm.licenseNumber}
                onChange={(e) =>
                  setNewTenantForm({ ...newTenantForm, licenseNumber: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
            </div>
          </div>
        </div>
      </Modal>

      {/* Create Initial Account Modal */}
      <Modal
        open={createAccountOpen}
        onClose={() => setCreateAccountOpen(false)}
        title="Provision Administrator Account"
        subtitle="Password is hashed via ASP.NET Core Identity and requires change on first login."
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateAccountOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                !newAccountForm.fullName.trim() ||
                !newAccountForm.email.includes('@') ||
                savingAccount
              }
              onClick={handleCreateAccount}
              className="px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold disabled:opacity-40"
            >
              {savingAccount ? 'Creating...' : 'Create Account'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Account Role
            </label>
            <select
              value={newAccountForm.roleName}
              onChange={(e) => setNewAccountForm({ ...newAccountForm, roleName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
            >
              <option value="PharmacyAdmin">PharmacyAdmin</option>
              <option value="PharmaceuticalAdmin">PharmaceuticalAdmin</option>
              <option value="SuperAdmin">SuperAdmin</option>
            </select>
          </div>
          {newAccountForm.roleName !== 'SuperAdmin' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Target Tenant Organization *
              </label>
              <select
                value={newAccountForm.tenantId}
                onChange={(e) =>
                  setNewAccountForm({ ...newAccountForm, tenantId: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              >
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.businessName} ({normalizeTenantType(t.businessType)})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Administrator Full Name *
            </label>
            <input
              type="text"
              value={newAccountForm.fullName}
              onChange={(e) => setNewAccountForm({ ...newAccountForm, fullName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Work Email *
            </label>
            <input
              type="email"
              value={newAccountForm.email}
              onChange={(e) => setNewAccountForm({ ...newAccountForm, email: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Generated Temporary Password
            </label>
            <input
              type="text"
              value={newAccountForm.temporaryPassword}
              onChange={(e) =>
                setNewAccountForm({ ...newAccountForm, temporaryPassword: e.target.value })
              }
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={newAccountForm.mustChangePassword}
              onChange={(e) =>
                setNewAccountForm({
                  ...newAccountForm,
                  mustChangePassword: e.target.checked,
                })
              }
            />
            Require password change on first login
          </label>
        </div>
      </Modal>

      {/* View Account Modal */}
      <Modal
        open={viewingAccount !== null}
        onClose={() => setViewingAccount(null)}
        title={viewingAccount?.fullName || 'Account Details'}
        subtitle={viewingAccount?.email || ''}
        maxWidthClass="max-w-md"
      >
        {viewingAccount && (
          <div className="space-y-3 text-xs">
            <p>
              <strong>Roles:</strong> {viewingAccount.roles.join(', ')}
            </p>
            <p>
              <strong>Tenant Scope:</strong>{' '}
              {viewingAccount.tenantId
                ? tenantMap[viewingAccount.tenantId]?.businessName || viewingAccount.tenantId
                : 'Platform Governance'}
            </p>
            <p>
              <strong>Must Change Password:</strong>{' '}
              {viewingAccount.mustChangePassword ? 'Yes' : 'No'}
            </p>
            <p>
              <strong>Active:</strong> {viewingAccount.isActive ? 'Yes' : 'Deactivated'}
            </p>
          </div>
        )}
      </Modal>

      {/* Edit Account Modal */}
      <Modal
        open={editingAccount !== null}
        onClose={() => setEditingAccount(null)}
        title={`Edit Account — ${editingAccount?.email || ''}`}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditingAccount(null)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savingAccount}
              onClick={async () => {
                if (!editingAccount) return;
                setSavingAccount(true);
                try {
                  await identityService.updateUser(editingAccount.id, editAccountForm);
                  showToast(`Updated account ${editingAccount.email}.`);
                  setEditingAccount(null);
                  await loadPlatformData();
                } catch (err) {
                  showToast(
                    err instanceof ApiError ? err.message : 'Unable to update user.',
                    'error'
                  );
                } finally {
                  setSavingAccount(false);
                }
              }}
              className="px-4 py-2 rounded-lg bg-[#1E396A] text-white text-xs font-semibold disabled:opacity-40"
            >
              Save Changes
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Full Name
            </label>
            <input
              type="text"
              value={editAccountForm.fullName}
              onChange={(e) => setEditAccountForm({ ...editAccountForm, fullName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={editAccountForm.isActive}
              onChange={(e) =>
                setEditAccountForm({ ...editAccountForm, isActive: e.target.checked })
              }
            />
            Account Active
          </label>
        </div>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={resetTargetAccount !== null}
        onClose={() => setResetTargetAccount(null)}
        title={`Reset Password — ${resetTargetAccount?.email || ''}`}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setResetTargetAccount(null)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savingAccount}
              onClick={handleResetPassword}
              className="px-4 py-2 rounded-lg bg-[#F05D21] text-white text-xs font-semibold disabled:opacity-40"
            >
              Issue Temporary Password
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <label className="block font-semibold text-slate-700 dark:text-slate-300">
            Temporary Password (First-login change enforced)
          </label>
          <input
            type="text"
            value={resetTempPassword}
            onChange={(e) => setResetTempPassword(e.target.value)}
            className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
          />
        </div>
      </Modal>

      {/* View Audit Entry Modal */}
      <Modal
        open={viewingAudit !== null}
        onClose={() => setViewingAudit(null)}
        title="Audit Trail Entry"
        subtitle={viewingAudit ? `${viewingAudit.module} · ${viewingAudit.action}` : ''}
        maxWidthClass="max-w-lg"
      >
        {viewingAudit && (
          <div className="space-y-2.5 text-xs">
            <p>
              <strong>Timestamp:</strong> {viewingAudit.timestampUtc}
            </p>
            <p>
              <strong>Actor:</strong> {viewingAudit.actorEmail} ({viewingAudit.actorRole})
            </p>
            <p>
              <strong>Resource:</strong> {viewingAudit.resource} ({viewingAudit.resourceId})
            </p>
            <p>
              <strong>Description:</strong> {viewingAudit.description}
            </p>
          </div>
        )}
      </Modal>

      <DeleteConfirmModal
        open={deleteTargetFile !== null}
        onClose={() => setDeleteTargetFile(null)}
        title="Delete Platform File"
        recordType="Stored Document"
        recordLabel={deleteTargetFile?.originalFileName || ''}
        warningMessage="This permanently removes the uploaded document from FileManagement."
        onConfirm={async () => {
          if (!deleteTargetFile) return;
          try {
            await filesService.delete(deleteTargetFile.id);
            showToast(`Deleted file ${deleteTargetFile.originalFileName}.`);
            setDeleteTargetFile(null);
            await loadPlatformData();
          } catch (err) {
            showToast(err instanceof ApiError ? err.message : 'Unable to delete file.', 'error');
          }
        }}
      />
    </DashboardShell>
  );
};
