import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, CreditCard, Edit3, Eye, Plus, Trash2 } from 'lucide-react';
import { ApiError } from '../../core/api/apiClient';
import { customersService, productsService, purchasingService } from '../../core/api/services';
import type {
  CustomerDto,
  CustomerTransactionDto,
  ProductDto,
  PurchaseOrderDto,
  PurchaseOrderItemRequest,
  SupplierDto,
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

export const CustomersView: React.FC<ScopeProps> = ({ tenantScope, onToast }) => {
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.CUSTOMERS_MANAGE);

  const [customers, setCustomers] = useState<CustomerDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerDto | null>(null);
  const [viewing, setViewing] = useState<CustomerDto | null>(null);
  const [transactions, setTransactions] = useState<CustomerTransactionDto[]>([]);
  const [txLoading, setTxLoading] = useState(false);
  const [deletingCustomer, setDeletingCustomer] = useState<CustomerDto | null>(null);

  const [paymentModalCustomer, setPaymentModalCustomer] = useState<CustomerDto | null>(null);
  const [paymentForm, setPaymentForm] = useState({ amount: '', referenceNumber: '', notes: '' });

  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    address: '',
    customerType: tenantScope === 'pharmacy' ? 'Individual' : 'Pharmacy',
    isActive: true,
  });

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const page = await customersService.list({ page: 1, pageSize: 200 });
      setCustomers(page.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load customers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  const openAdd = () => {
    setEditing(null);
    setForm({
      fullName: '',
      phone: '',
      email: '',
      address: '',
      customerType: tenantScope === 'pharmacy' ? 'Individual' : 'Pharmacy',
      isActive: true,
    });
    setModalOpen(true);
  };

  const openEdit = (c: CustomerDto) => {
    setEditing(c);
    setForm({
      fullName: c.fullName,
      phone: c.phone,
      email: c.email,
      address: c.address,
      customerType: c.customerType,
      isActive: c.isActive,
    });
    setModalOpen(true);
  };

  const openView = async (c: CustomerDto) => {
    setViewing(c);
    setTransactions([]);
    setTxLoading(true);
    try {
      const txs = await customersService.getTransactions(c.id);
      setTransactions(txs);
    } catch {
      setTransactions([]);
    } finally {
      setTxLoading(false);
    }
  };

  const handleSave = async () => {
    if (!form.fullName.trim() || !form.phone.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        await customersService.update(editing.id, {
          fullName: form.fullName.trim(),
          customerType: form.customerType,
          phone: form.phone.trim(),
          email: form.email.trim() || null,
          address: form.address.trim() || null,
          isActive: form.isActive,
        });
        onToast(`Updated customer ${form.fullName.trim()}.`);
      } else {
        await customersService.create({
          fullName: form.fullName.trim(),
          customerType: form.customerType,
          phone: form.phone.trim(),
          email: form.email.trim() || null,
          address: form.address.trim() || null,
        });
        onToast(`Added customer ${form.fullName.trim()}.`);
      }
      setModalOpen(false);
      await loadCustomers();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Unable to save customer.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRecordPayment = async () => {
    if (!paymentModalCustomer || !(Number(paymentForm.amount) > 0) || !paymentForm.referenceNumber.trim()) {
      return;
    }
    setSaving(true);
    try {
      await customersService.recordPayment(paymentModalCustomer.id, {
        amount: Number(paymentForm.amount),
        referenceNumber: paymentForm.referenceNumber.trim(),
        notes: paymentForm.notes.trim() || null,
      });
      onToast(`Recorded customer payment ($${Number(paymentForm.amount).toFixed(2)}).`);
      setPaymentModalCustomer(null);
      setPaymentForm({ amount: '', referenceNumber: '', notes: '' });
      await loadCustomers();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Unable to record payment.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnDef<CustomerDto>[] = [
    {
      key: 'name',
      header: tenantScope === 'pharmacy' ? 'Customer Name' : 'Business Client',
      render: (c) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">{c.fullName}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{c.address || '—'}</p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (c) => (
        <span className="text-xs text-slate-700 dark:text-slate-300">{c.customerType}</span>
      ),
    },
    {
      key: 'contact',
      header: 'Contact Info',
      render: (c) => (
        <div className="text-xs">
          <p className="text-slate-800 dark:text-slate-200">{c.phone}</p>
          <p className="text-slate-500 dark:text-slate-400">{c.email || '—'}</p>
        </div>
      ),
    },
    {
      key: 'total',
      header: 'Total Purchases',
      align: 'right',
      render: (c) => (
        <span className="text-xs font-semibold tabular-nums text-[#1E396A] dark:text-sky-300">
          ${c.totalPurchases.toFixed(2)}
        </span>
      ),
    },
    {
      key: 'rec',
      header: 'Receivable Balance',
      align: 'right',
      render: (c) => (
        <span
          className={`text-xs font-semibold tabular-nums ${
            c.balanceReceivable > 0
              ? 'text-[#D97706] dark:text-amber-400'
              : 'text-[#16A34A] dark:text-emerald-400'
          }`}
        >
          ${c.balanceReceivable.toFixed(2)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (c) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => void openView(c)}
            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            title="View transactions"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          {canManage && c.balanceReceivable > 0 && (
            <button
              type="button"
              onClick={() => {
                setPaymentModalCustomer(c);
                setPaymentForm({
                  amount: String(c.balanceReceivable),
                  referenceNumber: `PAY-${Date.now().toString().slice(-6)}`,
                  notes: '',
                });
              }}
              className="p-1.5 rounded-md border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-[#0D1628] text-[#16A34A] dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
              title="Record receivable payment"
            >
              <CreditCard className="h-3.5 w-3.5" />
            </button>
          )}
          {canManage && (
            <>
              <button
                type="button"
                onClick={() => openEdit(c)}
                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-[#396BA4] dark:text-sky-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                title="Edit customer"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDeletingCustomer(c)}
                className="p-1.5 rounded-md border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#0D1628] text-[#DC2626] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                title="Archive customer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  if (loading) return <LoadingPanel message="Loading customer directory..." />;
  if (error) return <ErrorRetryPanel message={error} onRetry={() => void loadCustomers()} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tenantScope === 'pharmacy'
            ? 'Manage retail customers, partner clinics, and transaction history.'
            : 'Manage wholesale B2B clients (hospitals, clinics, pharmacies) and credit receivables.'}
        </p>
        {canManage && (
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold"
          >
            <Plus className="h-4 w-4" />
            Add Customer
          </button>
        )}
      </div>

      <DataTable
        data={customers}
        columns={columns}
        keyExtractor={(c) => c.id}
        searchPlaceholder="Search customer name, phone, email..."
        searchFilter={(c, q) =>
          c.fullName.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (c.email || '').toLowerCase().includes(q)
        }
        emptyMessage="No customers registered yet."
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Customer' : 'Add Customer'}
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || !form.fullName.trim() || !form.phone.trim()}
              onClick={() => void handleSave()}
              className="px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold disabled:opacity-40"
            >
              {saving ? 'Saving...' : 'Save Customer'}
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Full / Business Name *
            </label>
            <input
              type="text"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Customer Type
              </label>
              <select
                value={form.customerType}
                onChange={(e) => setForm({ ...form, customerType: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628]"
              >
                <option value="Individual">Individual</option>
                <option value="Clinic">Clinic</option>
                <option value="Pharmacy">Pharmacy</option>
                <option value="Hospital">Hospital</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Phone *
              </label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Email
            </label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Address
            </label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
        </div>
      </Modal>

      {/* Customer Payment Modal */}
      <Modal
        open={paymentModalCustomer !== null}
        onClose={() => setPaymentModalCustomer(null)}
        title="Record Customer Receivable Payment"
        subtitle={paymentModalCustomer ? paymentModalCustomer.fullName : ''}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPaymentModalCustomer(null)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || !(Number(paymentForm.amount) > 0) || !paymentForm.referenceNumber.trim()}
              onClick={() => void handleRecordPayment()}
              className="px-4 py-2 rounded-lg bg-[#16A34A] hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40"
            >
              {saving ? 'Recording...' : 'Confirm Payment'}
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Amount ($) *
            </label>
            <input
              type="number"
              step="0.01"
              value={paymentForm.amount}
              onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Payment Reference *
            </label>
            <input
              type="text"
              value={paymentForm.referenceNumber}
              onChange={(e) => setPaymentForm({ ...paymentForm, referenceNumber: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Notes
            </label>
            <input
              type="text"
              value={paymentForm.notes}
              onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={viewing !== null}
        onClose={() => setViewing(null)}
        title={viewing?.fullName || 'Customer Profile'}
        subtitle={viewing ? `${viewing.customerType} · ${viewing.phone}` : ''}
      >
        {viewing && (
          <div className="space-y-4 text-xs">
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-transparent dark:border-slate-800">
                <p className="text-slate-500 dark:text-slate-400">Total Purchases</p>
                <p className="text-base font-bold text-[#1E396A] dark:text-sky-300 tabular-nums mt-0.5">
                  ${viewing.totalPurchases.toFixed(2)}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-transparent dark:border-slate-800">
                <p className="text-slate-500 dark:text-slate-400">Receivable Balance</p>
                <p className="text-base font-bold text-[#D97706] dark:text-amber-400 tabular-nums mt-0.5">
                  ${viewing.balanceReceivable.toFixed(2)}
                </p>
              </div>
            </div>
            <div>
              <p className="font-semibold text-[#1E396A] dark:text-white mb-2">
                Transaction History
              </p>
              {txLoading ? (
                <p className="text-slate-400">Loading customer transactions...</p>
              ) : transactions.length === 0 ? (
                <p className="text-slate-400">No transactions recorded for this customer yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {transactions.map((t) => (
                    <div
                      key={t.id}
                      className="p-2.5 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-transparent dark:border-slate-800 flex items-center justify-between gap-2"
                    >
                      <span className="font-mono font-semibold text-[#1E396A] dark:text-sky-300">
                        {t.referenceNumber}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">{t.transactionType}</span>
                      <span className="tabular-nums dark:text-slate-300">
                        {new Date(t.occurredAtUtc).toLocaleDateString()}
                      </span>
                      <span className="font-semibold tabular-nums dark:text-white">
                        ${t.amount.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <DeleteConfirmModal
        open={deletingCustomer !== null}
        onClose={() => setDeletingCustomer(null)}
        onConfirm={async () => {
          if (!deletingCustomer) return;
          try {
            await customersService.delete(deletingCustomer.id);
            onToast(`Archived customer ${deletingCustomer.fullName}.`);
            await loadCustomers();
          } catch (err) {
            onToast(
              err instanceof ApiError ? err.message : 'Unable to archive customer.',
              'error'
            );
          }
        }}
        isSoftDelete
        recordType="customer"
        recordLabel={
          deletingCustomer ? `${deletingCustomer.fullName} (${deletingCustomer.phone})` : ''
        }
        warningMessage="Archiving this customer removes them from active customer selection while preserving historical ledger records."
      />
    </div>
  );
};

export const SuppliersView: React.FC<ScopeProps> = ({ onToast }) => {
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.PURCHASING_MANAGE);

  const [suppliers, setSuppliers] = useState<SupplierDto[]>([]);
  const [orders, setOrders] = useState<PurchaseOrderDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<SupplierDto | null>(null);
  const [viewing, setViewing] = useState<SupplierDto | null>(null);
  const [deletingSupplier, setDeletingSupplier] = useState<SupplierDto | null>(null);

  const [form, setForm] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
    isActive: true,
  });

  const loadSuppliers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [supPage, poPage] = await Promise.all([
        purchasingService.listSuppliers({ page: 1, pageSize: 200 }),
        purchasingService.listOrders({ page: 1, pageSize: 200 }).catch(() => ({ items: [] })),
      ]);
      setSuppliers(supPage.items);
      setOrders(poPage.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load suppliers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSuppliers();
  }, [loadSuppliers]);

  const openAddSupplier = () => {
    setEditingSupplier(null);
    setForm({ name: '', contactPerson: '', phone: '', email: '', address: '', isActive: true });
    setModalOpen(true);
  };

  const openEditSupplier = (s: SupplierDto) => {
    setEditingSupplier(s);
    setForm({
      name: s.name,
      contactPerson: s.contactPerson,
      phone: s.phone,
      email: s.email,
      address: s.address,
      isActive: s.isActive,
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim() || !form.phone.trim()) return;
    setSaving(true);
    try {
      if (editingSupplier) {
        await purchasingService.updateSupplier(editingSupplier.id, {
          name: form.name.trim(),
          contactPerson: form.contactPerson.trim() || form.name.trim(),
          phone: form.phone.trim(),
          email: form.email.trim() || null,
          address: form.address.trim() || null,
          isActive: form.isActive,
        });
        onToast(`Updated supplier ${form.name.trim()}.`);
      } else {
        await purchasingService.createSupplier({
          name: form.name.trim(),
          contactPerson: form.contactPerson.trim() || form.name.trim(),
          phone: form.phone.trim(),
          email: form.email.trim() || null,
          address: form.address.trim() || null,
        });
        onToast(`Added supplier ${form.name.trim()}.`);
      }
      setModalOpen(false);
      await loadSuppliers();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Unable to save supplier.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnDef<SupplierDto>[] = [
    {
      key: 'name',
      header: 'Supplier Name',
      render: (s) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">{s.name}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{s.address || '—'}</p>
        </div>
      ),
    },
    {
      key: 'contact',
      header: 'Contact Person',
      render: (s) => (
        <div className="text-xs">
          <p className="font-medium text-slate-800 dark:text-slate-200">{s.contactPerson}</p>
          <p className="text-slate-500 dark:text-slate-400">{s.phone}</p>
        </div>
      ),
    },
    {
      key: 'payable',
      header: 'Balance Payable',
      align: 'right',
      render: (s) => (
        <span
          className={`text-xs font-semibold tabular-nums ${
            s.balancePayable > 0
              ? 'text-[#DC2626] dark:text-red-400'
              : 'text-[#16A34A] dark:text-emerald-400'
          }`}
        >
          ${s.balancePayable.toFixed(2)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (s) => <StatusLabel label={s.isActive ? 'Active' : 'Deactivated'} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (s) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setViewing(s)}
            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            title="View supplier details"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          {canManage && (
            <>
              <button
                type="button"
                onClick={() => openEditSupplier(s)}
                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-[#396BA4] dark:text-sky-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                title="Edit supplier"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDeletingSupplier(s)}
                className="p-1.5 rounded-md border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#0D1628] text-[#DC2626] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                title="Archive supplier"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  if (loading) return <LoadingPanel message="Loading suppliers..." />;
  if (error) return <ErrorRetryPanel message={error} onRetry={() => void loadSuppliers()} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Manage pharmaceutical suppliers, contact details, payable balances, and supply history.
        </p>
        {canManage && (
          <button
            type="button"
            onClick={openAddSupplier}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold"
          >
            <Plus className="h-4 w-4" />
            Add Supplier
          </button>
        )}
      </div>

      <DataTable
        data={suppliers}
        columns={columns}
        keyExtractor={(s) => s.id}
        searchPlaceholder="Search supplier, contact person, phone..."
        searchFilter={(s, q) =>
          s.name.toLowerCase().includes(q) ||
          s.contactPerson.toLowerCase().includes(q) ||
          s.phone.toLowerCase().includes(q)
        }
        emptyMessage="No suppliers registered yet."
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingSupplier ? 'Edit Supplier' : 'Add Supplier'}
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || !form.name.trim() || !form.phone.trim()}
              onClick={() => void handleSave()}
              className="px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold disabled:opacity-40"
            >
              {saving ? 'Saving...' : editingSupplier ? 'Save Changes' : 'Save Supplier'}
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Supplier Company Name *
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Contact Person
              </label>
              <input
                type="text"
                value={form.contactPerson}
                onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Phone *
              </label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Email
            </label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Warehouse / Office Address
            </label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={viewing !== null}
        onClose={() => setViewing(null)}
        title={viewing?.name || 'Supplier Details'}
        subtitle={viewing ? `${viewing.contactPerson} · ${viewing.phone}` : ''}
      >
        {viewing && (
          <div className="space-y-4 text-xs">
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-transparent dark:border-slate-800">
                <p className="text-slate-500 dark:text-slate-400">Payable Balance</p>
                <p className="text-base font-bold text-[#DC2626] dark:text-red-400 tabular-nums mt-0.5">
                  ${viewing.balancePayable.toFixed(2)}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-transparent dark:border-slate-800">
                <p className="text-slate-500 dark:text-slate-400">Email</p>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                  {viewing.email || '—'}
                </p>
              </div>
            </div>
            <div>
              <p className="font-semibold text-[#1E396A] dark:text-white mb-2">
                Purchase Order History
              </p>
              {orders.filter((p) => p.supplierId === viewing.id).length === 0 ? (
                <p className="text-slate-400">No purchase orders recorded for this supplier.</p>
              ) : (
                <div className="space-y-1.5">
                  {orders
                    .filter((p) => p.supplierId === viewing.id)
                    .map((p) => (
                      <div
                        key={p.id}
                        className="p-2.5 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-transparent dark:border-slate-800 flex items-center justify-between gap-2"
                      >
                        <span className="font-mono font-semibold text-[#1E396A] dark:text-sky-300">
                          {p.poNumber}
                        </span>
                        <span className="tabular-nums dark:text-slate-300">
                          {new Date(p.createdAtUtc).toLocaleDateString()}
                        </span>
                        <span className="font-semibold tabular-nums dark:text-white">
                          ${p.totalAmount.toFixed(2)}
                        </span>
                        <StatusLabel label={p.goodsReceived ? 'Received' : 'Pending'} />
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <DeleteConfirmModal
        open={deletingSupplier !== null}
        onClose={() => setDeletingSupplier(null)}
        onConfirm={async () => {
          if (!deletingSupplier) return;
          try {
            await purchasingService.deleteSupplier(deletingSupplier.id);
            onToast(`Archived supplier ${deletingSupplier.name}.`);
            await loadSuppliers();
          } catch (err) {
            onToast(
              err instanceof ApiError ? err.message : 'Unable to archive supplier.',
              'error'
            );
          }
        }}
        isSoftDelete
        recordType="supplier"
        recordLabel={
          deletingSupplier ? `${deletingSupplier.name} (${deletingSupplier.contactPerson})` : ''
        }
        warningMessage="Archiving this supplier hides them from new purchase orders while keeping existing order history intact."
      />
    </div>
  );
};

export const PurchasesView: React.FC<ScopeProps> = ({ onToast }) => {
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.PURCHASING_MANAGE);

  const [suppliers, setSuppliers] = useState<SupplierDto[]>([]);
  const [products, setProducts] = useState<ProductDto[]>([]);
  const [orders, setOrders] = useState<PurchaseOrderDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [viewingPurchase, setViewingPurchase] = useState<PurchaseOrderDto | null>(null);

  const [supplierId, setSupplierId] = useState('');
  const [receiveNow, setReceiveNow] = useState(true);
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<PurchaseOrderItemRequest[]>([]);

  const [draftProductId, setDraftProductId] = useState('');
  const [draftBatch, setDraftBatch] = useState('');
  const [draftExpiry, setDraftExpiry] = useState('');
  const [draftQty, setDraftQty] = useState('20');
  const [draftCost, setDraftCost] = useState('');

  const loadPurchasing = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [supPage, prodPage, ordPage] = await Promise.all([
        purchasingService.listSuppliers({ page: 1, pageSize: 200 }),
        productsService.list({ page: 1, pageSize: 200 }),
        purchasingService.listOrders({ page: 1, pageSize: 100 }),
      ]);
      setSuppliers(supPage.items);
      setProducts(prodPage.items);
      setOrders(ordPage.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load purchase orders.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPurchasing();
  }, [loadPurchasing]);

  const addDraftItem = () => {
    const prod = products.find((p) => p.id === draftProductId);
    const qty = Number(draftQty) || 0;
    const unitCost = Number(draftCost) || prod?.costPrice || 0;
    if (!prod || qty <= 0 || !draftBatch.trim() || !draftExpiry) return;
    setItems((prev) => [
      ...prev,
      {
        productId: prod.id,
        productName: prod.name,
        batchNumber: draftBatch.trim(),
        expiryDate: draftExpiry,
        quantity: qty,
        unitCost,
      },
    ]);
    setDraftBatch('');
    setDraftQty('20');
  };

  const handleRecordPurchase = async () => {
    if (!supplierId || items.length === 0) return;
    setSaving(true);
    try {
      const created = await purchasingService.createOrder({
        supplierId,
        notes: notes.trim() || null,
        items,
      });
      if (receiveNow) {
        await purchasingService.receiveOrder(created.id, 'Received upon PO creation');
        onToast(`Created and received PO ${created.poNumber}. Stock batches updated.`);
      } else {
        onToast(`Created purchase order ${created.poNumber}.`);
      }
      setModalOpen(false);
      setItems([]);
      setNotes('');
      await loadPurchasing();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Unable to save purchase order.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReceiveOrder = async (po: PurchaseOrderDto) => {
    try {
      await purchasingService.receiveOrder(po.id, 'Goods received at facility');
      onToast(`Received goods for PO ${po.poNumber}. Inventory updated.`);
      await loadPurchasing();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Unable to receive order.', 'error');
    }
  };

  const columns: ColumnDef<PurchaseOrderDto>[] = [
    {
      key: 'po',
      header: 'PO #',
      render: (p) => (
        <span className="font-mono text-xs font-semibold text-[#1E396A] dark:text-sky-300">
          {p.poNumber}
        </span>
      ),
    },
    {
      key: 'date',
      header: 'Date',
      render: (p) => (
        <span className="text-xs tabular-nums text-slate-600 dark:text-slate-300">
          {new Date(p.createdAtUtc).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: 'sup',
      header: 'Supplier',
      render: (p) => (
        <span className="font-semibold text-slate-900 dark:text-white">{p.supplierName}</span>
      ),
    },
    {
      key: 'items',
      header: 'Line Items',
      render: (p) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">
          {p.items.map((i) => `${i.productName} (${i.quantity})`).join(', ')}
        </span>
      ),
    },
    {
      key: 'total',
      header: 'Total Cost',
      align: 'right',
      render: (p) => (
        <span className="text-xs font-semibold tabular-nums text-[#1E396A] dark:text-sky-300">
          ${p.totalAmount.toFixed(2)}
        </span>
      ),
    },
    {
      key: 'rec',
      header: 'Status',
      render: (p) => <StatusLabel label={p.goodsReceived ? 'Received' : 'Pending'} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (p) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setViewingPurchase(p)}
            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            title="View purchase order"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          {canManage && !p.goodsReceived && (
            <button
              type="button"
              onClick={() => void handleReceiveOrder(p)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#16A34A] hover:bg-emerald-700 text-white text-[11px] font-semibold"
              title="Receive goods into inventory"
            >
              <CheckCircle2 className="h-3 w-3" />
              Receive
            </button>
          )}
        </div>
      ),
    },
  ];

  if (loading) return <LoadingPanel message="Loading purchase orders..." />;
  if (error) return <ErrorRetryPanel message={error} onRetry={() => void loadPurchasing()} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Record supplier purchase orders, receive batches into inventory, and track payable balances.
        </p>
        {canManage && (
          <button
            type="button"
            onClick={() => {
              const firstProd = products[0];
              setSupplierId(suppliers[0]?.id || '');
              setDraftProductId(firstProd?.id || '');
              setDraftCost(firstProd ? String(firstProd.costPrice) : '');
              setItems([]);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold"
          >
            <Plus className="h-4 w-4" />
            New Purchase Order
          </button>
        )}
      </div>

      <DataTable
        data={orders}
        columns={columns}
        keyExtractor={(p) => p.id}
        searchPlaceholder="Search PO #, supplier, or product..."
        searchFilter={(p, q) =>
          p.poNumber.toLowerCase().includes(q) ||
          p.supplierName.toLowerCase().includes(q) ||
          p.items.some((i) => i.productName.toLowerCase().includes(q))
        }
        emptyMessage="No purchase orders recorded yet."
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record New Purchase Order"
        subtitle="Receiving goods registers batches in InventoryManagement automatically."
        maxWidthClass="max-w-3xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || !supplierId || items.length === 0}
              onClick={() => void handleRecordPurchase()}
              className="px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold disabled:opacity-40"
            >
              {saving ? 'Saving...' : 'Confirm & Save Purchase'}
            </button>
          </>
        }
      >
        <div className="space-y-5">
          {suppliers.length === 0 || products.length === 0 ? (
            <p className="text-xs text-[#D97706] dark:text-amber-400">
              Please create at least one Supplier and one Product before issuing a purchase order.
            </p>
          ) : (
            <>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Supplier *
                  </label>
                  <select
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628]"
                  >
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={receiveNow}
                      onChange={(e) => setReceiveNow(e.target.checked)}
                    />
                    Receive Goods into Inventory Immediately
                  </label>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#F4F6F9] dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-3">
                <p className="text-xs font-bold text-[#1E396A] dark:text-white">
                  Add Purchase Line Item
                </p>
                <div className="grid sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Product
                    </label>
                    <select
                      value={draftProductId}
                      onChange={(e) => {
                        const prod = products.find((p) => p.id === e.target.value);
                        setDraftProductId(e.target.value);
                        setDraftCost(prod ? String(prod.costPrice) : '');
                      }}
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#111B2E]"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Batch #
                    </label>
                    <input
                      type="text"
                      value={draftBatch}
                      onChange={(e) => setDraftBatch(e.target.value)}
                      placeholder="B-001"
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg font-mono bg-white dark:bg-[#111B2E]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Expiry
                    </label>
                    <input
                      type="date"
                      value={draftExpiry}
                      onChange={(e) => setDraftExpiry(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#111B2E]"
                    />
                  </div>
                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Qty
                    </label>
                    <input
                      type="number"
                      value={draftQty}
                      onChange={(e) => setDraftQty(e.target.value)}
                      className="w-full px-2 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg tabular-nums bg-white dark:bg-[#111B2E]"
                    />
                  </div>
                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Cost
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={draftCost}
                      onChange={(e) => setDraftCost(e.target.value)}
                      className="w-full px-2 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg tabular-nums bg-white dark:bg-[#111B2E]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      onClick={addDraftItem}
                      className="w-full py-2 rounded-lg bg-[#1E396A] text-white text-xs font-semibold hover:bg-[#162b52]"
                    >
                      Add Item
                    </button>
                  </div>
                </div>
              </div>

              {items.length > 0 && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F4F6F9] dark:bg-[#0D1628] border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="px-3 py-2">Product</th>
                        <th className="px-3 py-2">Batch / Exp</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2 text-right">Total</th>
                        <th className="px-3 py-2"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 dark:text-slate-200">
                      {items.map((item, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2 font-medium">{item.productName}</td>
                          <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300">
                            {item.batchNumber} · {item.expiryDate}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">{item.quantity}</td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">
                            ${(item.quantity * item.unitCost).toFixed(2)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                              className="text-[#DC2626] dark:text-red-400 hover:underline"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="px-3 py-2.5 bg-[#F4F6F9] dark:bg-[#0D1628] border-t border-slate-200 dark:border-slate-800 flex justify-between text-xs font-bold text-[#1E396A] dark:text-white">
                    <span>Total Purchase Amount</span>
                    <span className="tabular-nums">
                      $
                      {items.reduce((sum, i) => sum + i.quantity * i.unitCost, 0).toFixed(2)}
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </Modal>

      <Modal
        open={viewingPurchase !== null}
        onClose={() => setViewingPurchase(null)}
        title={`Purchase Order ${viewingPurchase?.poNumber || ''}`}
        subtitle={
          viewingPurchase
            ? `${viewingPurchase.supplierName} · ${new Date(
                viewingPurchase.createdAtUtc
              ).toLocaleDateString()}`
            : ''
        }
      >
        {viewingPurchase && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
              <div>
                <p className="text-slate-500 dark:text-slate-400">Supplier</p>
                <p className="font-bold text-[#1E396A] dark:text-white mt-0.5">
                  {viewingPurchase.supplierName}
                </p>
              </div>
              <StatusLabel label={viewingPurchase.goodsReceived ? 'Received' : 'Pending'} />
            </div>
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F4F6F9] dark:bg-[#0D1628] border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2">Batch / Exp</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 dark:text-slate-200">
                  {viewingPurchase.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2 font-medium">{item.productName}</td>
                      <td className="px-3 py-2 font-mono">
                        {item.batchNumber} · {item.expiryDate}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{item.quantity}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">
                        ${item.lineTotal.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="px-3 py-2.5 bg-[#F4F6F9] dark:bg-[#0D1628] border-t border-slate-200 dark:border-slate-800 flex justify-between font-bold text-[#1E396A] dark:text-white">
                <span>Total PO Cost</span>
                <span className="tabular-nums">${viewingPurchase.totalAmount.toFixed(2)}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
