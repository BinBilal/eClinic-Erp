import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileText,
  FlaskConical,
  MessageSquare,
  Plus,
  Printer,
  ShieldAlert,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { ErrorRetryPanel, LoadingPanel } from '../../components/ui/AsyncState';
import { ColumnDef, DataTable } from '../../components/ui/DataTable';
import { DeleteConfirmModal } from '../../components/ui/DeleteConfirmModal';
import { KpiCard } from '../../components/ui/KpiCard';
import { Logo } from '../../components/ui/Logo';
import { Modal } from '../../components/ui/Modal';
import { StatusLabel } from '../../components/ui/StatusLabel';
import { ApiError } from '../../core/api/apiClient';
import { filesService, laboratoryService, pharmacyService } from '../../core/api/services';
import type {
  LabPatientDto,
  LabReportPreviewDto,
  LabTestDto,
  PharmacyProfileDto,
} from '../../core/api/services/types';
import { useAuth } from '../../core/auth/AuthContext';
import { PERMISSIONS } from '../../core/permissions/permissions';

interface LaboratoryModuleProps {
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export const LaboratoryModule: React.FC<LaboratoryModuleProps> = ({ onToast }) => {
  const { can } = useAuth();
  const canViewLab = can(PERMISSIONS.LABORATORY_READ) || can(PERMISSIONS.LABORATORY_MANAGE);
  const canManageLab = can(PERMISSIONS.LABORATORY_MANAGE);

  const [tab, setTab] = useState<'requests' | 'patients'>('requests');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Pending' | 'Answered'>('All');

  const [patients, setPatients] = useState<LabPatientDto[]>([]);
  const [tests, setTests] = useState<LabTestDto[]>([]);
  const [profile, setProfile] = useState<PharmacyProfileDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Modals
  const [patientModalOpen, setPatientModalOpen] = useState(false);
  const [requestModalOpen, setRequestModalOpen] = useState(false);
  const [resultModalReq, setResultModalReq] = useState<LabTestDto | null>(null);
  const [viewingRequest, setViewingRequest] = useState<LabTestDto | null>(null);
  const [viewingPatient, setViewingPatient] = useState<LabPatientDto | null>(null);
  const [deleteTargetPatient, setDeleteTargetPatient] = useState<LabPatientDto | null>(null);

  const [reportTest, setReportTest] = useState<LabTestDto | null>(null);
  const [reportPreview, setReportPreview] = useState<LabReportPreviewDto | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [sharingWhatsApp, setSharingWhatsApp] = useState(false);
  const [whatsAppPhoneOverride, setWhatsAppPhoneOverride] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [patientForm, setPatientForm] = useState({
    fullName: '',
    age: '30',
    gender: 'Female' as 'Male' | 'Female',
    phone: '',
    notes: '',
  });

  const [requestForm, setRequestForm] = useState({
    patientId: '',
    testName: 'Complete Blood Count (CBC)',
    testCategory: 'Hematology',
    requestedByClinician: '',
  });

  const [resultForm, setResultForm] = useState({
    resultValues: '',
    resultSummary: '',
    referenceRange: '',
    clinicalNotes: '',
  });

  const loadLabData = useCallback(async () => {
    if (!canViewLab) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [patientsRes, testsRes, prof] = await Promise.all([
        laboratoryService.listPatients({ pageSize: 200 }),
        laboratoryService.listTests({ pageSize: 200 }),
        pharmacyService.getProfile().catch(() => null),
      ]);
      setPatients(patientsRes.items);
      setTests(testsRes.items);
      setProfile(prof);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load laboratory data.');
    } finally {
      setLoading(false);
    }
  }, [canViewLab]);

  useEffect(() => {
    void loadLabData();
  }, [loadLabData]);

  const totalRequests = tests.length;
  const answeredCount = tests.filter((r) => r.status === 'Answered').length;
  const pendingCount = tests.filter((r) => r.status === 'Pending').length;

  const filteredRequests = useMemo(
    () => tests.filter((r) => statusFilter === 'All' || r.status === statusFilter),
    [tests, statusFilter]
  );

  const openOfficialReport = async (test: LabTestDto) => {
    setReportTest(test);
    setWhatsAppPhoneOverride(test.patientPhone);
    setLoadingReport(true);
    try {
      const preview = test.reportGenerated
        ? await laboratoryService.getReportPreview(test.id)
        : await laboratoryService.generateReport(test.id);
      setReportPreview(preview);
      await loadLabData();
    } catch (err) {
      onToast(
        err instanceof ApiError ? err.message : 'Unable to generate laboratory report.',
        'error'
      );
      setReportTest(null);
    } finally {
      setLoadingReport(false);
    }
  };

  const handleDownloadReportFile = async () => {
    if (!reportPreview?.reportFileId) {
      onToast('No stored report document is linked yet.', 'error');
      return;
    }
    try {
      await filesService.download(
        reportPreview.reportFileId,
        reportPreview.reportFileName || `${reportPreview.requestNumber}.html`
      );
      onToast(`Downloaded ${reportPreview.reportFileName || 'laboratory report'}.`);
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Unable to download report file.', 'error');
    }
  };

  const handleShareWhatsApp = async () => {
    if (!reportTest || !canManageLab) return;
    setSharingWhatsApp(true);
    try {
      const updated = await laboratoryService.shareWhatsApp(
        reportTest.id,
        whatsAppPhoneOverride.trim() || null
      );
      setReportTest(updated);
      setTests((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      if (reportPreview) {
        setReportPreview({
          ...reportPreview,
          whatsAppDeliveryStatus: updated.whatsAppDeliveryStatus,
        });
      }
      onToast(`WhatsApp delivery dispatched for ${updated.requestNumber} (${updated.whatsAppDeliveryStatus}).`);
    } catch (err) {
      onToast(
        err instanceof ApiError ? err.message : 'WhatsApp report delivery failed.',
        'error'
      );
    } finally {
      setSharingWhatsApp(false);
    }
  };

  const requestColumns: ColumnDef<LabTestDto>[] = [
    {
      key: 'req',
      header: 'Request #',
      render: (r) => (
        <span className="font-mono text-xs font-semibold text-[#1E396A] dark:text-sky-300">
          {r.requestNumber}
        </span>
      ),
    },
    {
      key: 'patient',
      header: 'Patient',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">{r.patientName}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{r.patientPhone}</p>
        </div>
      ),
    },
    {
      key: 'test',
      header: 'Requested Test',
      render: (r) => (
        <div>
          <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">{r.testName}</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">{r.testCategory}</p>
        </div>
      ),
    },
    {
      key: 'date',
      header: 'Request Date',
      render: (r) => (
        <span className="text-xs tabular-nums text-slate-600 dark:text-slate-300">
          {r.createdAtUtc.slice(0, 10)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Lab Status',
      render: (r) => <StatusLabel label={r.status} />,
    },
    {
      key: 'wa',
      header: 'WhatsApp Delivery',
      render: (r) => (
        <StatusLabel
          label={r.whatsAppDeliveryStatus}
          tone={
            r.whatsAppDeliveryStatus === 'Delivered' || r.whatsAppDeliveryStatus === 'Sent'
              ? 'success'
              : r.whatsAppDeliveryStatus === 'Failed'
              ? 'error'
              : 'neutral'
          }
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
          <button
            type="button"
            title={r.status === 'Answered' ? 'View Official Report' : 'View Request'}
            onClick={() =>
              r.status === 'Answered' ? void openOfficialReport(r) : setViewingRequest(r)
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-xs font-medium text-[#1E396A] dark:text-sky-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {r.status === 'Answered' ? (
              <>
                <FileText className="h-3.5 w-3.5" />
                Report
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" />
                View
              </>
            )}
          </button>
          {canManageLab && r.status === 'Pending' && (
            <button
              type="button"
              onClick={() => {
                setResultModalReq(r);
                setResultForm({
                  resultValues: '',
                  resultSummary: '',
                  referenceRange: '',
                  clinicalNotes: '',
                });
              }}
              className="px-2.5 py-1 rounded-md bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-medium"
            >
              Enter Results
            </button>
          )}
        </div>
      ),
    },
  ];

  const patientColumns: ColumnDef<LabPatientDto>[] = [
    {
      key: 'code',
      header: 'Patient ID',
      render: (p) => (
        <span className="font-mono text-xs font-semibold text-[#1E396A] dark:text-sky-300">
          {p.patientCode}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'Patient Full Name',
      render: (p) => <span className="font-semibold text-slate-900 dark:text-white">{p.fullName}</span>,
    },
    {
      key: 'demo',
      header: 'Age / Gender',
      render: (p) => (
        <span className="text-xs text-slate-700 dark:text-slate-300 tabular-nums">
          {p.age} yrs · {p.gender}
        </span>
      ),
    },
    {
      key: 'phone',
      header: 'Phone (WhatsApp)',
      render: (p) => (
        <span className="text-xs tabular-nums text-slate-700 dark:text-slate-300">{p.phone}</span>
      ),
    },
    {
      key: 'notes',
      header: 'Notes',
      render: (p) => (
        <span className="text-xs text-slate-500 dark:text-slate-400">{p.notes || '—'}</span>
      ),
    },
    {
      key: 'reg',
      header: 'Registered',
      render: (p) => (
        <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
          {p.createdAtUtc.slice(0, 10)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (p) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setViewingPatient(p)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-xs font-medium text-[#1E396A] dark:text-sky-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Eye className="h-3.5 w-3.5" />
            View
          </button>
          {canManageLab && (
            <button
              type="button"
              onClick={() => setDeleteTargetPatient(p)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#0D1628] text-xs font-medium text-[#DC2626] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          )}
        </div>
      ),
    },
  ];

  if (!canViewLab) {
    return (
      <div className="bg-white dark:bg-[#111B2E] border border-red-200 dark:border-red-900/60 rounded-xl p-6 text-xs text-red-700 dark:text-red-300">
        Your account does not hold Laboratory access permissions (`{PERMISSIONS.LABORATORY_READ}`).
      </div>
    );
  }

  if (loading) {
    return <LoadingPanel label="Loading laboratory patients & diagnostic requests..." />;
  }

  if (error) {
    return <ErrorRetryPanel message={error} onRetry={loadLabData} />;
  }

  const facilityHeading = profile?.pharmacyName || 'Pharmacy Clinical Laboratory';

  return (
    <div className="space-y-6">
      {/* Privacy Notice */}
      <div className="px-4 py-3 rounded-xl bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
          <ShieldAlert className="h-4 w-4 text-[#396BA4] dark:text-sky-400 shrink-0" />
          <span>
            Patient records and laboratory diagnostics are restricted to authorized Pharmacy sessions only.
          </span>
        </div>
        {canManageLab && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPatientModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1628] hover:border-[#1E396A] dark:hover:border-sky-400 text-xs font-semibold text-[#1E396A] dark:text-sky-300"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Register Patient
            </button>
            <button
              type="button"
              onClick={() => {
                setRequestForm({
                  patientId: patients[0]?.id || '',
                  testName: 'Complete Blood Count (CBC)',
                  testCategory: 'Hematology',
                  requestedByClinician: '',
                });
                setRequestModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" />
              New Test Request
            </button>
          </div>
        )}
      </div>

      {/* 3 Lab KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          label="Total Laboratory Requests"
          value={totalRequests}
          tone="navy"
          icon={<FlaskConical className="h-5 w-5" />}
        />
        <KpiCard label="Answered Requests" value={answeredCount} tone="success" />
        <KpiCard label="Pending Requests" value={pendingCount} tone="warning" />
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setTab('requests')}
          className={`px-4 py-1.5 rounded-lg text-xs font-semibold ${
            tab === 'requests'
              ? 'bg-[#1E396A] text-white'
              : 'bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          Test Requests &amp; Reports ({totalRequests})
        </button>
        <button
          type="button"
          onClick={() => setTab('patients')}
          className={`px-4 py-1.5 rounded-lg text-xs font-semibold ${
            tab === 'patients'
              ? 'bg-[#1E396A] text-white'
              : 'bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          Registered Patients ({patients.length})
        </button>
      </div>

      {tab === 'requests' ? (
        <DataTable
          data={filteredRequests}
          columns={requestColumns}
          keyExtractor={(r) => r.id}
          searchPlaceholder="Search request #, patient name, test..."
          emptyMessage="No laboratory test requests recorded yet."
          searchFilter={(r, q) =>
            r.requestNumber.toLowerCase().includes(q) ||
            r.patientName.toLowerCase().includes(q) ||
            r.testName.toLowerCase().includes(q)
          }
          toolbarExtra={
            <div className="flex items-center gap-1 p-1 bg-[#F4F6F9] dark:bg-[#0D1628] rounded-lg">
              {(['All', 'Pending', 'Answered'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 rounded-md text-xs font-medium ${
                    statusFilter === st
                      ? 'bg-white dark:bg-[#1E396A] text-[#1E396A] dark:text-white shadow-xs font-semibold'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          }
        />
      ) : (
        <DataTable
          data={patients}
          columns={patientColumns}
          keyExtractor={(p) => p.id}
          searchPlaceholder="Search patient ID, name, phone..."
          emptyMessage="No laboratory patients registered yet."
          searchFilter={(p, q) =>
            p.patientCode.toLowerCase().includes(q) ||
            p.fullName.toLowerCase().includes(q) ||
            p.phone.toLowerCase().includes(q)
          }
        />
      )}

      {/* Register Patient Modal */}
      <Modal
        open={patientModalOpen}
        onClose={() => setPatientModalOpen(false)}
        title="Register New Laboratory Patient"
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPatientModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!patientForm.fullName.trim() || !patientForm.phone.trim() || submitting}
              onClick={async () => {
                setSubmitting(true);
                try {
                  const pat = await laboratoryService.createPatient({
                    fullName: patientForm.fullName.trim(),
                    age: Number(patientForm.age) || 25,
                    gender: patientForm.gender,
                    phone: patientForm.phone.trim(),
                    notes: patientForm.notes.trim() || null,
                  });
                  onToast(`Registered patient ${pat.fullName} (${pat.patientCode}).`);
                  setPatientModalOpen(false);
                  setPatientForm({
                    fullName: '',
                    age: '30',
                    gender: 'Female',
                    phone: '',
                    notes: '',
                  });
                  await loadLabData();
                } catch (err) {
                  onToast(
                    err instanceof ApiError ? err.message : 'Unable to register patient.',
                    'error'
                  );
                } finally {
                  setSubmitting(false);
                }
              }}
              className="px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold disabled:opacity-40"
            >
              {submitting ? 'Registering...' : 'Register Patient'}
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Patient Full Name *
            </label>
            <input
              type="text"
              value={patientForm.fullName}
              onChange={(e) => setPatientForm({ ...patientForm, fullName: e.target.value })}
              placeholder="Full legal name"
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Age
              </label>
              <input
                type="number"
                value={patientForm.age}
                onChange={(e) => setPatientForm({ ...patientForm, age: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Gender
              </label>
              <select
                value={patientForm.gender}
                onChange={(e) =>
                  setPatientForm({
                    ...patientForm,
                    gender: e.target.value as 'Male' | 'Female',
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              >
                <option value="Female">Female</option>
                <option value="Male">Male</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Phone / WhatsApp Number *
            </label>
            <input
              type="tel"
              value={patientForm.phone}
              onChange={(e) => setPatientForm({ ...patientForm, phone: e.target.value })}
              placeholder="+252..."
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Address / Clinical Notes
            </label>
            <input
              type="text"
              value={patientForm.notes}
              onChange={(e) => setPatientForm({ ...patientForm, notes: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
            />
          </div>
        </div>
      </Modal>

      {/* Create Test Request Modal */}
      <Modal
        open={requestModalOpen}
        onClose={() => setRequestModalOpen(false)}
        title="Create Laboratory Test Request"
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setRequestModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!requestForm.patientId || !requestForm.testName.trim() || submitting}
              onClick={async () => {
                setSubmitting(true);
                try {
                  const req = await laboratoryService.registerTest({
                    patientId: requestForm.patientId,
                    testName: requestForm.testName.trim(),
                    testCategory: requestForm.testCategory,
                    requestedByClinician: requestForm.requestedByClinician.trim() || null,
                  });
                  onToast(`Created lab request ${req.requestNumber} for ${req.patientName}.`);
                  setRequestModalOpen(false);
                  await loadLabData();
                } catch (err) {
                  onToast(
                    err instanceof ApiError ? err.message : 'Unable to create test request.',
                    'error'
                  );
                } finally {
                  setSubmitting(false);
                }
              }}
              className="px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold disabled:opacity-40"
            >
              {submitting ? 'Submitting...' : 'Submit Request'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Select Patient *
            </label>
            <select
              value={requestForm.patientId}
              onChange={(e) => setRequestForm({ ...requestForm, patientId: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
            >
              {patients.length === 0 && <option value="">Register a patient first...</option>}
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.patientCode})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Laboratory Test Name *
            </label>
            <input
              type="text"
              value={requestForm.testName}
              onChange={(e) => setRequestForm({ ...requestForm, testName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Test Category
              </label>
              <select
                value={requestForm.testCategory}
                onChange={(e) => setRequestForm({ ...requestForm, testCategory: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              >
                <option value="Hematology">Hematology</option>
                <option value="Clinical Chemistry">Clinical Chemistry</option>
                <option value="Microbiology">Microbiology</option>
                <option value="Immunology">Immunology</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Ordering Clinician
              </label>
              <input
                type="text"
                value={requestForm.requestedByClinician}
                onChange={(e) =>
                  setRequestForm({ ...requestForm, requestedByClinician: e.target.value })
                }
                placeholder="Optional"
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
              />
            </div>
          </div>
        </div>
      </Modal>

      {/* Result Entry Modal */}
      <Modal
        open={resultModalReq !== null}
        onClose={() => setResultModalReq(null)}
        title="Enter Laboratory Test Results"
        subtitle={
          resultModalReq
            ? `${resultModalReq.requestNumber} · ${resultModalReq.patientName} · ${resultModalReq.testName}`
            : ''
        }
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setResultModalReq(null)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                !resultForm.resultValues.trim() || !resultForm.resultSummary.trim() || submitting
              }
              onClick={async () => {
                if (!resultModalReq) return;
                setSubmitting(true);
                try {
                  const updated = await laboratoryService.recordResults(resultModalReq.id, {
                    resultValues: resultForm.resultValues.trim(),
                    resultSummary: resultForm.resultSummary.trim(),
                    referenceRange: resultForm.referenceRange.trim() || null,
                    clinicalNotes: resultForm.clinicalNotes.trim() || null,
                  });
                  await laboratoryService.generateReport(updated.id);
                  onToast(`Results saved and report generated for ${updated.requestNumber}.`);
                  setResultModalReq(null);
                  await loadLabData();
                } catch (err) {
                  onToast(
                    err instanceof ApiError ? err.message : 'Unable to save laboratory results.',
                    'error'
                  );
                } finally {
                  setSubmitting(false);
                }
              }}
              className="px-4 py-2 rounded-lg bg-[#16A34A] hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40"
            >
              {submitting ? 'Saving...' : 'Save & Generate Report'}
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Measured Test Values *
            </label>
            <input
              type="text"
              value={resultForm.resultValues}
              onChange={(e) => setResultForm({ ...resultForm, resultValues: e.target.value })}
              placeholder="e.g. WBC: 6.2 x10^9/L | Hgb: 13.4 g/dL"
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg font-mono bg-white dark:bg-[#0D1628] dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Reference Range
            </label>
            <input
              type="text"
              value={resultForm.referenceRange}
              onChange={(e) => setResultForm({ ...resultForm, referenceRange: e.target.value })}
              placeholder="Optional standard clinical range"
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Result Summary *
            </label>
            <textarea
              rows={2}
              value={resultForm.resultSummary}
              onChange={(e) => setResultForm({ ...resultForm, resultSummary: e.target.value })}
              placeholder="Clinical summary of findings..."
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Clinical Notes / Recommendations
            </label>
            <textarea
              rows={2}
              value={resultForm.clinicalNotes}
              onChange={(e) => setResultForm({ ...resultForm, clinicalNotes: e.target.value })}
              placeholder="Recommended follow-up or pharmacist notes..."
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] dark:text-white"
            />
          </div>
        </div>
      </Modal>

      {/* Official Lab Report & WhatsApp Delivery Modal */}
      <Modal
        open={reportTest !== null}
        onClose={() => {
          setReportTest(null);
          setReportPreview(null);
        }}
        title="Official Laboratory Report"
        subtitle={reportTest ? `${reportTest.requestNumber} · ${reportTest.patientName}` : ''}
        maxWidthClass="max-w-2xl"
        footer={
          <>
            {reportPreview?.reportFileId && (
              <button
                type="button"
                onClick={handleDownloadReportFile}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-[#1E396A] dark:text-sky-300 bg-white dark:bg-[#0D1628]"
              >
                <Download className="h-3.5 w-3.5" />
                Download Report
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-[#1E396A] dark:text-sky-300 bg-white dark:bg-[#0D1628]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Report
            </button>
            <button
              type="button"
              onClick={() => {
                setReportTest(null);
                setReportPreview(null);
              }}
              className="px-4 py-2 rounded-lg bg-[#1E396A] text-white text-xs font-semibold"
            >
              Close
            </button>
          </>
        }
      >
        {loadingReport ? (
          <LoadingPanel label="Loading laboratory report..." />
        ) : (
          reportTest &&
          reportPreview && (
            <div className="space-y-5">
              {/* Printable Report Document */}
              <div className="border border-slate-200 dark:border-slate-700 rounded-xl p-5 bg-white dark:bg-[#0D1628] print:bg-white print:text-slate-900 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <Logo className="h-16 sm:h-20" />
                    <p className="mt-2 text-xs font-bold text-[#1E396A] dark:text-white">
                      {facilityHeading} · Clinical Laboratory Unit
                    </p>
                    {(profile?.address || profile?.city) && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {[profile.address, profile.city].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                  <div className="text-right text-xs">
                    <p className="font-mono font-bold text-[#1E396A] dark:text-sky-300">
                      {reportPreview.requestNumber}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400 tabular-nums">
                      Generated: {reportPreview.generatedAtUtc.slice(0, 10)}
                    </p>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3 text-xs bg-[#F4F6F9] dark:bg-[#111B2E] p-3.5 rounded-lg">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Patient Name: </span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {reportPreview.patientName} ({reportPreview.patientCode})
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Demographics &amp; Contact: </span>
                    <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                      {reportPreview.patientAge}y · {reportPreview.patientGender} ·{' '}
                      {reportPreview.patientPhone}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Test Name: </span>
                    <span className="font-semibold text-[#1E396A] dark:text-sky-300">
                      {reportPreview.testName}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Category: </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {reportPreview.testCategory}
                    </span>
                  </div>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-700 dark:text-slate-300">Measured Values</p>
                    <p className="mt-1 p-3 rounded-lg border border-slate-200 dark:border-slate-700 font-mono text-[#1E396A] dark:text-sky-300 bg-slate-50 dark:bg-[#111B2E]">
                      {reportPreview.resultValues}
                    </p>
                  </div>
                  {reportPreview.referenceRange && (
                    <div>
                      <p className="font-semibold text-slate-700 dark:text-slate-300">Reference Range</p>
                      <p className="mt-1 text-slate-700 dark:text-slate-200">
                        {reportPreview.referenceRange}
                      </p>
                    </div>
                  )}
                  <div>
                    <p className="font-semibold text-slate-700 dark:text-slate-300">Diagnostic Summary</p>
                    <p className="mt-1 text-slate-700 dark:text-slate-200 leading-relaxed">
                      {reportPreview.resultSummary}
                    </p>
                  </div>
                  {reportPreview.clinicalNotes && (
                    <div>
                      <p className="font-semibold text-slate-700 dark:text-slate-300">Clinical Notes</p>
                      <p className="mt-1 text-slate-600 dark:text-slate-300">
                        {reportPreview.clinicalNotes}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* WhatsApp Delivery Panel */}
              <div className="border border-slate-200 dark:border-slate-700 rounded-xl p-4 bg-[#F4F6F9] dark:bg-[#0D1628] space-y-3 no-print">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="h-4 w-4 text-[#16A34A] dark:text-emerald-400" />
                    <span className="text-xs font-bold text-[#1E396A] dark:text-white">
                      WhatsApp Report Delivery
                    </span>
                  </div>
                  <StatusLabel
                    label={reportTest.whatsAppDeliveryStatus}
                    tone={
                      reportTest.whatsAppDeliveryStatus === 'Delivered' ||
                      reportTest.whatsAppDeliveryStatus === 'Sent'
                        ? 'success'
                        : reportTest.whatsAppDeliveryStatus === 'Failed'
                        ? 'error'
                        : 'neutral'
                    }
                  />
                </div>

                {canManageLab && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="tel"
                      value={whatsAppPhoneOverride}
                      onChange={(e) => setWhatsAppPhoneOverride(e.target.value)}
                      placeholder="Recipient WhatsApp number"
                      className="flex-1 min-w-[180px] px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#111B2E] dark:text-white tabular-nums"
                    />
                    <button
                      type="button"
                      disabled={sharingWhatsApp}
                      onClick={handleShareWhatsApp}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#16A34A] hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {sharingWhatsApp ? 'Sending...' : 'Send Report via WhatsApp'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )
        )}
      </Modal>

      {/* View Pending Lab Request Details Modal */}
      <Modal
        open={viewingRequest !== null}
        onClose={() => setViewingRequest(null)}
        title={`Lab Request — ${viewingRequest?.requestNumber || ''}`}
        subtitle={
          viewingRequest ? `${viewingRequest.patientName} · ${viewingRequest.testCategory}` : ''
        }
        maxWidthClass="max-w-lg"
        footer={
          viewingRequest && (
            <>
              {canManageLab && viewingRequest.status === 'Pending' && (
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingRequest;
                    setViewingRequest(null);
                    setResultModalReq(target);
                    setResultForm({
                      resultValues: '',
                      resultSummary: '',
                      referenceRange: '',
                      clinicalNotes: '',
                    });
                  }}
                  className="px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold"
                >
                  Enter Results
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewingRequest(null)}
                className="px-4 py-2 rounded-lg bg-[#1E396A] text-white text-xs font-semibold"
              >
                Close
              </button>
            </>
          )
        }
      >
        {viewingRequest && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {viewingRequest.testName}
              </span>
              <StatusLabel label={viewingRequest.status} />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <p className="text-slate-500 dark:text-slate-400">Patient</p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {viewingRequest.patientName}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">WhatsApp Contact</p>
                <p className="font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {viewingRequest.patientPhone}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Category</p>
                <p className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                  {viewingRequest.testCategory}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Request Date</p>
                <p className="font-medium text-slate-800 dark:text-slate-200 tabular-nums mt-0.5">
                  {viewingRequest.createdAtUtc.slice(0, 10)}
                </p>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* View Patient Details Modal */}
      <Modal
        open={viewingPatient !== null}
        onClose={() => setViewingPatient(null)}
        title={viewingPatient?.fullName || 'Patient Profile'}
        subtitle={viewingPatient ? `${viewingPatient.patientCode} · ${viewingPatient.gender}` : ''}
        maxWidthClass="max-w-lg"
      >
        {viewingPatient && (
          <div className="grid sm:grid-cols-2 gap-4 text-xs">
            <div>
              <p className="text-slate-500 dark:text-slate-400">Age / Gender</p>
              <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                {viewingPatient.age} yrs · {viewingPatient.gender}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">Phone / WhatsApp</p>
              <p className="font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {viewingPatient.phone}
              </p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-slate-500 dark:text-slate-400">Notes / Address</p>
              <p className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                {viewingPatient.notes || '—'}
              </p>
            </div>
          </div>
        )}
      </Modal>

      <DeleteConfirmModal
        open={deleteTargetPatient !== null}
        onClose={() => setDeleteTargetPatient(null)}
        title="Archive Laboratory Patient"
        recordType="Laboratory Patient"
        recordLabel={
          deleteTargetPatient
            ? `${deleteTargetPatient.patientCode} · ${deleteTargetPatient.fullName}`
            : ''
        }
        warningMessage="Removing this patient archives their profile from active diagnostic registration."
        onConfirm={async () => {
          if (!deleteTargetPatient) return;
          try {
            await laboratoryService.deletePatient(deleteTargetPatient.id);
            onToast(`Archived patient ${deleteTargetPatient.fullName}.`);
            setDeleteTargetPatient(null);
            await loadLabData();
          } catch (err) {
            onToast(err instanceof ApiError ? err.message : 'Unable to archive patient.', 'error');
          }
        }}
      />
    </div>
  );
};
