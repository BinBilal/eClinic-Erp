import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CreditCard, Download, Eye, Play, Plus, Trash2 } from 'lucide-react';
import { ApiError } from '../../core/api/apiClient';
import { financeService, reportsService, salesService } from '../../core/api/services';
import type {
  ExpenseDto,
  FinanceOverviewDto,
  LedgerEntryDto,
  ReportDefinitionDto,
  ReportExecutionLogDto,
  ReportSummaryDto,
  SaleInvoiceDto,
} from '../../core/api/services/types';
import { useAuth } from '../../core/auth/AuthContext';
import { PERMISSIONS } from '../../core/permissions/permissions';
import { TenantScope } from '../../types/erp';
import { ErrorRetryPanel, LoadingPanel } from '../ui/AsyncState';
import { DistributionBreakdown, SimpleBarChart } from '../ui/Charts';
import { ColumnDef, DataTable } from '../ui/DataTable';
import { DeleteConfirmModal } from '../ui/DeleteConfirmModal';
import { KpiCard } from '../ui/KpiCard';
import { Modal } from '../ui/Modal';
import { StatusLabel } from '../ui/StatusLabel';

interface ScopeProps {
  tenantScope: TenantScope;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export const FinanceView: React.FC<{
  tenantScope: TenantScope;
  onToast?: (msg: string, type?: 'success' | 'error') => void;
}> = ({ onToast }) => {
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.FINANCE_MANAGE);

  const [overview, setOverview] = useState<FinanceOverviewDto | null>(null);
  const [ledger, setLedger] = useState<LedgerEntryDto[]>([]);
  const [sales, setSales] = useState<SaleInvoiceDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [viewingEntry, setViewingEntry] = useState<LedgerEntryDto | null>(null);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [savingPayment, setSavingPayment] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    paymentDirection: 'CustomerPayment' as 'CustomerPayment' | 'SupplierPayment',
    counterparty: '',
    amount: '',
    paymentMethod: 'Bank Transfer',
    referenceNumber: '',
    notes: '',
  });

  const loadFinance = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ov, led, sl] = await Promise.all([
        financeService.getOverview('monthly'),
        financeService.listLedger({ page: 1, pageSize: 100 }),
        salesService.list({ page: 1, pageSize: 100 }).catch(() => ({ items: [] as SaleInvoiceDto[] })),
      ]);
      setOverview(ov);
      setLedger(led.items);
      setSales(sl.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load financial overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFinance();
  }, [loadFinance]);

  const handleRecordPayment = async () => {
    if (
      !paymentForm.counterparty.trim() ||
      !(Number(paymentForm.amount) > 0) ||
      !paymentForm.referenceNumber.trim()
    ) {
      return;
    }
    setSavingPayment(true);
    try {
      await financeService.recordPayment({
        paymentDirection: paymentForm.paymentDirection,
        counterparty: paymentForm.counterparty.trim(),
        amount: Number(paymentForm.amount),
        paymentMethod: paymentForm.paymentMethod,
        referenceNumber: paymentForm.referenceNumber.trim(),
        notes: paymentForm.notes.trim() || null,
      });
      onToast?.(`Recorded ${paymentForm.paymentDirection} (${paymentForm.referenceNumber}).`);
      setPaymentModalOpen(false);
      await loadFinance();
    } catch (err) {
      onToast?.(
        err instanceof ApiError ? err.message : 'Unable to record finance payment.',
        'error'
      );
    } finally {
      setSavingPayment(false);
    }
  };

  const cashflowChart = useMemo(
    () =>
      (overview?.series || []).map((pt) => ({
        label: pt.label,
        value: pt.revenue,
        secondaryValue: pt.expenses,
      })),
    [overview]
  );

  const columns: ColumnDef<LedgerEntryDto>[] = [
    {
      key: 'date',
      header: 'Timestamp',
      render: (r) => (
        <span className="text-xs tabular-nums text-slate-600 dark:text-slate-300">
          {new Date(r.occurredAtUtc).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: 'ref',
      header: 'Reference',
      render: (r) => (
        <span className="font-mono text-xs font-semibold text-[#1E396A] dark:text-sky-300">
          {r.referenceNumber}
        </span>
      ),
    },
    {
      key: 'type',
      header: 'Entry Type',
      render: (r) => (
        <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
          {r.entryType}
        </span>
      ),
    },
    {
      key: 'party',
      header: 'Counterparty',
      render: (r) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">{r.counterparty}</span>
      ),
    },
    {
      key: 'method',
      header: 'Method',
      render: (r) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">{r.paymentMethod}</span>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (r) => {
        const isOutflow =
          r.entryType.toLowerCase().includes('expense') ||
          r.entryType.toLowerCase().includes('purchase') ||
          r.entryType.toLowerCase().includes('supplier');
        return (
          <span
            className={`text-xs font-bold tabular-nums ${
              isOutflow
                ? 'text-[#DC2626] dark:text-red-400'
                : 'text-[#16A34A] dark:text-emerald-400'
            }`}
          >
            {isOutflow ? `-$${Math.abs(r.amount).toFixed(2)}` : `+$${Math.abs(r.amount).toFixed(2)}`}
          </span>
        );
      },
    },
    {
      key: 'actions',
      header: 'Details',
      align: 'right',
      render: (r) => (
        <button
          type="button"
          onClick={() => setViewingEntry(r)}
          className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          title="View entry"
        >
          <Eye className="h-3.5 w-3.5" />
        </button>
      ),
    },
  ];

  if (loading) return <LoadingPanel message="Loading financial ledger and metrics..." />;
  if (error) return <ErrorRetryPanel message={error} onRetry={() => void loadFinance()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Real-time revenue, expenses, receivables, payables, and ledger records from FinanceManagement.
        </p>
        {canManage && (
          <button
            type="button"
            onClick={() => {
              setPaymentForm({
                paymentDirection: 'CustomerPayment',
                counterparty: '',
                amount: '',
                paymentMethod: 'Bank Transfer',
                referenceNumber: `FIN-${Date.now().toString().slice(-6)}`,
                notes: '',
              });
              setPaymentModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E396A] hover:bg-[#162b52] text-white text-xs font-semibold"
          >
            <CreditCard className="h-4 w-4" />
            Record Payment
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Recorded Revenue (Monthly)"
          value={`$${(overview?.totalRevenue ?? 0).toFixed(2)}`}
          tone="navy"
        />
        <KpiCard
          label="Customer Receivables"
          value={`$${(overview?.totalReceivables ?? 0).toFixed(2)}`}
          tone="warning"
        />
        <KpiCard
          label="Supplier Payables"
          value={`$${(overview?.totalPayables ?? 0).toFixed(2)}`}
          tone="error"
        />
        <KpiCard
          label="Operating Expenses"
          value={`$${(overview?.totalExpenses ?? 0).toFixed(2)}`}
          tone="blue"
        />
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="text-sm font-bold text-[#1E396A] dark:text-white mb-1">
            Revenue vs Operating Expenses
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Period trend from real ledger records (USD)
          </p>
          {cashflowChart.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">
              No financial series data recorded yet.
            </p>
          ) : (
            <SimpleBarChart
              data={cashflowChart}
              primaryColor="#1E396A"
              secondaryColor="#F05D21"
              primaryLabel="Revenue"
              secondaryLabel="Expenses"
              formatValue={(v) => `$${v}`}
            />
          )}
        </div>
        <div className="lg:col-span-5 bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="text-sm font-bold text-[#1E396A] dark:text-white mb-1">
            Payment Channel Mix
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
            Recorded sales distribution by payment method
          </p>
          <DistributionBreakdown
            formatValue={(v) => `$${v.toFixed(2)}`}
            items={[
              {
                label: 'Bank Transfer',
                value: sales
                  .filter((s) => s.paymentMethod === 'Bank Transfer')
                  .reduce((a, b) => a + b.grandTotal, 0),
                color: '#1E396A',
              },
              {
                label: 'EVC Plus / Zaad',
                value: sales
                  .filter((s) => s.paymentMethod === 'EVC Plus' || s.paymentMethod === 'Zaad')
                  .reduce((a, b) => a + b.grandTotal, 0),
                color: '#F05D21',
              },
              {
                label: 'Cash',
                value: sales
                  .filter((s) => s.paymentMethod === 'Cash')
                  .reduce((a, b) => a + b.grandTotal, 0),
                color: '#16A34A',
              },
              {
                label: 'Credit Terms',
                value: sales
                  .filter((s) => s.paymentMethod === 'Credit')
                  .reduce((a, b) => a + b.grandTotal, 0),
                color: '#396BA4',
              },
            ]}
          />
        </div>
      </div>

      <DataTable
        data={ledger}
        columns={columns}
        keyExtractor={(r) => r.id}
        searchPlaceholder="Search transaction reference or counterparty..."
        searchFilter={(r, q) =>
          r.referenceNumber.toLowerCase().includes(q) ||
          r.counterparty.toLowerCase().includes(q) ||
          r.entryType.toLowerCase().includes(q)
        }
        emptyMessage="No financial ledger entries recorded yet."
      />

      <Modal
        open={viewingEntry !== null}
        onClose={() => setViewingEntry(null)}
        title={`Financial Entry ${viewingEntry?.referenceNumber || ''}`}
        subtitle={
          viewingEntry
            ? `${viewingEntry.entryType} · ${new Date(
                viewingEntry.occurredAtUtc
              ).toLocaleString()}`
            : ''
        }
        maxWidthClass="max-w-lg"
      >
        {viewingEntry && (
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
              <p className="text-slate-500 dark:text-slate-400">Counterparty</p>
              <p className="font-bold text-[#1E396A] dark:text-white mt-0.5">
                {viewingEntry.counterparty}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
                <p className="text-slate-500 dark:text-slate-400">Payment Method</p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {viewingEntry.paymentMethod}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
                <p className="text-slate-500 dark:text-slate-400">Amount / Paid</p>
                <p className="font-bold text-sm tabular-nums text-[#1E396A] dark:text-sky-300 mt-0.5">
                  ${viewingEntry.amount.toFixed(2)} (${viewingEntry.paidAmount.toFixed(2)} paid)
                </p>
              </div>
            </div>
            {viewingEntry.notes && (
              <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
                <p className="text-slate-500 dark:text-slate-400">Notes</p>
                <p className="text-slate-800 dark:text-slate-200 mt-0.5">{viewingEntry.notes}</p>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        title="Record Receivable or Payable Payment"
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPaymentModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0D1628]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                savingPayment ||
                !paymentForm.counterparty.trim() ||
                !(Number(paymentForm.amount) > 0) ||
                !paymentForm.referenceNumber.trim()
              }
              onClick={() => void handleRecordPayment()}
              className="px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold disabled:opacity-40"
            >
              {savingPayment ? 'Recording...' : 'Save Payment'}
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Direction
            </label>
            <select
              value={paymentForm.paymentDirection}
              onChange={(e) =>
                setPaymentForm({
                  ...paymentForm,
                  paymentDirection: e.target.value as 'CustomerPayment' | 'SupplierPayment',
                })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628]"
            >
              <option value="CustomerPayment">Customer Payment (Inflow)</option>
              <option value="SupplierPayment">Supplier Payment (Outflow)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Counterparty Name *
            </label>
            <input
              type="text"
              value={paymentForm.counterparty}
              onChange={(e) => setPaymentForm({ ...paymentForm, counterparty: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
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
                Method
              </label>
              <select
                value={paymentForm.paymentMethod}
                onChange={(e) => setPaymentForm({ ...paymentForm, paymentMethod: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628]"
              >
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="EVC Plus">EVC Plus</option>
                <option value="Zaad">Zaad</option>
                <option value="Cash">Cash</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Reference # *
            </label>
            <input
              type="text"
              value={paymentForm.referenceNumber}
              onChange={(e) => setPaymentForm({ ...paymentForm, referenceNumber: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg font-mono"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
};

export const ExpensesView: React.FC<ScopeProps> = ({ tenantScope, onToast }) => {
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.FINANCE_MANAGE);

  const [expenses, setExpenses] = useState<ExpenseDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [catFilter, setCatFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [viewingExpense, setViewingExpense] = useState<ExpenseDto | null>(null);
  const [deletingExpense, setDeletingExpense] = useState<ExpenseDto | null>(null);

  const todayStr = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    expenseDate: todayStr,
    category:
      tenantScope === 'pharmacy'
        ? 'Utilities & Cold Chain Power'
        : 'Fleet & Distribution Logistics',
    description: '',
    amount: '',
    paymentMethod: 'Bank Transfer',
  });

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const page = await financeService.listExpenses({ page: 1, pageSize: 200 });
      setExpenses(page.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load operating expenses.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadExpenses();
  }, [loadExpenses]);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(expenses.map((e) => e.category).filter(Boolean)))],
    [expenses]
  );

  const filtered = useMemo(
    () => expenses.filter((e) => catFilter === 'All' || e.category === catFilter),
    [expenses, catFilter]
  );

  const totalAmount = filtered.reduce((sum, e) => sum + e.amount, 0);

  const handleCreate = async () => {
    if (!form.description.trim() || !(Number(form.amount) > 0)) return;
    setSaving(true);
    try {
      await financeService.createExpense({
        category: form.category.trim() || 'Operations',
        description: form.description.trim(),
        amount: Number(form.amount),
        paymentMethod: form.paymentMethod,
        expenseDate: form.expenseDate,
      });
      onToast(`Recorded expense ($${Number(form.amount).toFixed(2)}).`);
      setModalOpen(false);
      setForm({ ...form, description: '', amount: '' });
      await loadExpenses();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Unable to record expense.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnDef<ExpenseDto>[] = [
    {
      key: 'ref',
      header: 'Ref #',
      render: (e) => (
        <span className="font-mono text-xs font-semibold text-[#1E396A] dark:text-sky-300">
          {e.referenceNumber}
        </span>
      ),
    },
    {
      key: 'date',
      header: 'Date',
      render: (e) => (
        <span className="text-xs tabular-nums text-slate-600 dark:text-slate-300">
          {e.expenseDate}
        </span>
      ),
    },
    {
      key: 'cat',
      header: 'Category',
      render: (e) => (
        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
          {e.category}
        </span>
      ),
    },
    {
      key: 'desc',
      header: 'Description',
      render: (e) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">{e.description}</span>
      ),
    },
    {
      key: 'method',
      header: 'Payment Method',
      render: (e) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">{e.paymentMethod}</span>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (e) => (
        <span className="text-xs font-bold tabular-nums text-[#DC2626] dark:text-red-400">
          ${e.amount.toFixed(2)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (e) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setViewingExpense(e)}
            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1628] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            title="View expense"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => setDeletingExpense(e)}
              className="p-1.5 rounded-md border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#0D1628] text-[#DC2626] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
              title="Archive expense"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  if (loading) return <LoadingPanel message="Loading operating expenses..." />;
  if (error) return <ErrorRetryPanel message={error} onRetry={() => void loadExpenses()} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-2 text-xs dark:text-slate-300">
          Total Filtered Expenses:{' '}
          <span className="font-bold text-[#1E396A] dark:text-sky-300 tabular-nums">
            ${totalAmount.toFixed(2)}
          </span>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold"
          >
            <Plus className="h-4 w-4" />
            Record Expense
          </button>
        )}
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        keyExtractor={(e) => e.id}
        searchPlaceholder="Search expense reference, category, description..."
        searchFilter={(e, q) =>
          e.referenceNumber.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q)
        }
        emptyMessage="No expenses recorded yet."
        toolbarExtra={
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628] text-slate-700 dark:text-slate-200"
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c === 'All' ? 'All Expense Categories' : c}
              </option>
            ))}
          </select>
        }
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record Operating Expense"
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
              disabled={saving || !form.description.trim() || !(Number(form.amount) > 0)}
              onClick={() => void handleCreate()}
              className="px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] text-white text-xs font-semibold disabled:opacity-40"
            >
              {saving ? 'Saving...' : 'Save Expense'}
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Date
              </label>
              <input
                type="date"
                value={form.expenseDate}
                onChange={(e) => setForm({ ...form, expenseDate: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Amount ($) *
              </label>
              <input
                type="number"
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Category
            </label>
            <input
              type="text"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Payment Method
            </label>
            <select
              value={form.paymentMethod}
              onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0D1628]"
            >
              <option value="Cash">Cash</option>
              <option value="EVC Plus">EVC Plus</option>
              <option value="Zaad">Zaad</option>
              <option value="Bank Transfer">Bank Transfer</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Description *
            </label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={viewingExpense !== null}
        onClose={() => setViewingExpense(null)}
        title={`Expense ${viewingExpense?.referenceNumber || ''}`}
        subtitle={
          viewingExpense ? `${viewingExpense.category} · ${viewingExpense.expenseDate}` : ''
        }
        maxWidthClass="max-w-md"
      >
        {viewingExpense && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
                <p className="text-slate-500 dark:text-slate-400">Amount</p>
                <p className="font-bold text-base text-[#DC2626] dark:text-red-400 tabular-nums mt-0.5">
                  ${viewingExpense.amount.toFixed(2)}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
                <p className="text-slate-500 dark:text-slate-400">Payment Method</p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {viewingExpense.paymentMethod}
                </p>
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628]">
              <p className="text-slate-500 dark:text-slate-400">Description</p>
              <p className="text-slate-800 dark:text-slate-200 mt-0.5">
                {viewingExpense.description}
              </p>
            </div>
          </div>
        )}
      </Modal>

      <DeleteConfirmModal
        open={deletingExpense !== null}
        onClose={() => setDeletingExpense(null)}
        onConfirm={async () => {
          if (!deletingExpense) return;
          try {
            await financeService.deleteExpense(deletingExpense.id);
            onToast(`Deleted expense ${deletingExpense.referenceNumber}.`);
            await loadExpenses();
          } catch (err) {
            onToast(
              err instanceof ApiError ? err.message : 'Unable to delete expense.',
              'error'
            );
          }
        }}
        isSoftDelete
        recordType="operating expense"
        recordLabel={
          deletingExpense
            ? `${deletingExpense.referenceNumber} — ${deletingExpense.category} ($${deletingExpense.amount.toFixed(
                2
              )})`
            : ''
        }
        warningMessage="Deleting this expense updates operating totals and financial charts immediately."
      />
    </div>
  );
};

export const ReportsView: React.FC<ScopeProps> = ({ tenantScope, onToast }) => {
  const [period, setPeriod] = useState<'weekly' | 'monthly' | 'yearly'>('monthly');
  const [summary, setSummary] = useState<ReportSummaryDto | null>(null);
  const [catalog, setCatalog] = useState<ReportDefinitionDto[]>([]);
  const [executions, setExecutions] = useState<ReportExecutionLogDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [executingCode, setExecutingCode] = useState<string | null>(null);

  const loadReports = useCallback(async (selectedPeriod: 'weekly' | 'monthly' | 'yearly') => {
    setLoading(true);
    setError('');
    try {
      const [sum, cat, exec] = await Promise.all([
        reportsService.getSummary(selectedPeriod),
        reportsService.getCatalog(),
        reportsService.getExecutions({ page: 1, pageSize: 20 }),
      ]);
      setSummary(sum);
      setCatalog(cat);
      setExecutions(exec.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load reports.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReports(period);
  }, [loadReports, period]);

  const handleRunReport = async (rep: ReportDefinitionDto) => {
    setExecutingCode(rep.code);
    try {
      const updated = await reportsService.execute(rep.code, period);
      setSummary(updated);
      const exec = await reportsService.getExecutions({ page: 1, pageSize: 20 });
      setExecutions(exec.items);
      onToast(`Executed report ${rep.title} (${period}).`);
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Unable to run report.', 'error');
    } finally {
      setExecutingCode(null);
    }
  };

  const exportCsv = () => {
    const t = summary?.tenant;
    const rows = [
      ['Metric', 'Value'],
      ['Scope', tenantScope],
      ['Period', period],
      ['Generated At (UTC)', summary?.generatedAtUtc || new Date().toISOString()],
      ['Total Revenue', String(t?.totalRevenue ?? 0)],
      ['Total Expenses', String(t?.totalExpenses ?? 0)],
      ['Net Profit', String(t?.netProfit ?? 0)],
      ['Total Receivables', String(t?.totalReceivables ?? 0)],
      ['Total Payables', String(t?.totalPayables ?? 0)],
      ['Products In Stock', String(t?.totalProductsInStock ?? 0)],
      ['Low Stock Alerts', String(t?.lowStockCount ?? 0)],
      ['Expiring Soon Batches', String(t?.expiringSoonCount ?? 0)],
      ['Expired Batches', String(t?.expiredCount ?? 0)],
      ['Recent Sales Count', String(t?.recentSalesCount ?? 0)],
      ['Recent Sales Total', String(t?.recentSalesTotal ?? 0)],
      ...(tenantScope === 'pharmacy'
        ? [
            ['Lab Total Tests', String(t?.labTotalTests ?? 0)],
            ['Lab Completed Tests', String(t?.labCompletedTests ?? 0)],
            ['Lab Pending Tests', String(t?.labPendingTests ?? 0)],
          ]
        : []),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tenantScope}_summary_${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onToast(`Exported ${period} CSV report summary.`);
  };

  if (loading) return <LoadingPanel message="Aggregating cross-service analytical reports..." />;
  if (error) return <ErrorRetryPanel message={error} onRetry={() => void loadReports(period)} />;

  const t = summary?.tenant;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700">
          {(['weekly', 'monthly', 'yearly'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize transition-colors ${
                period === p
                  ? 'bg-[#1E396A] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#1E396A]'
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#396BA4] hover:bg-[#2d588a] text-white text-xs font-semibold"
        >
          <Download className="h-3.5 w-3.5" />
          Export Summary CSV
        </button>
      </div>

      {/* Live Aggregated Metrics Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Total Revenue" value={`$${(t?.totalRevenue ?? 0).toFixed(2)}`} tone="navy" />
        <KpiCard label="Net Profit" value={`$${(t?.netProfit ?? 0).toFixed(2)}`} tone="success" />
        <KpiCard label="Low Stock Items" value={t?.lowStockCount ?? 0} tone="warning" />
        <KpiCard
          label={tenantScope === 'pharmacy' ? 'Completed Lab Tests' : 'Expiring Soon Batches'}
          value={
            tenantScope === 'pharmacy' ? t?.labCompletedTests ?? 0 : t?.expiringSoonCount ?? 0
          }
          tone="blue"
        />
      </div>

      {/* Report Catalog */}
      <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#1E396A] dark:text-white">
          Available Analytical Reports ({catalog.length})
        </h2>
        {catalog.length === 0 ? (
          <p className="text-xs text-slate-400">No report definitions returned by ReportingManagement.</p>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {catalog.map((rep) => (
              <div
                key={rep.code}
                className="p-4 rounded-xl bg-[#F4F6F9] dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3"
              >
                <div>
                  <span className="text-[10px] font-mono font-semibold text-[#396BA4] dark:text-sky-400">
                    {rep.category} · {rep.code}
                  </span>
                  <h3 className="text-sm font-bold text-[#1E396A] dark:text-white mt-0.5">
                    {rep.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    {rep.description}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={executingCode === rep.code}
                  onClick={() => void handleRunReport(rep)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E396A] hover:bg-[#162b52] disabled:opacity-50 text-white text-xs font-semibold"
                >
                  <Play className="h-3 w-3" />
                  {executingCode === rep.code ? 'Executing...' : 'Run & Log Execution'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recent Execution Logs */}
      <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#1E396A] dark:text-white">
            Report Execution Audit History
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {executions.length} executions
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F4F6F9] dark:bg-[#0D1628] border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3">Report Code</th>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Period</th>
                <th className="px-4 py-3">Requested By</th>
                <th className="px-4 py-3">Executed At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 dark:text-slate-200">
              {executions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                    No report executions logged yet.
                  </td>
                </tr>
              ) : (
                executions.map((ex) => (
                  <tr key={ex.id}>
                    <td className="px-4 py-3 font-mono font-semibold text-[#1E396A] dark:text-sky-300">
                      {ex.reportCode}
                    </td>
                    <td className="px-4 py-3 font-medium">{ex.reportTitle}</td>
                    <td className="px-4 py-3">
                      <StatusLabel label={ex.periodFilter} />
                    </td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                      {ex.requestedByEmail}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-500 dark:text-slate-400">
                      {new Date(ex.executedAtUtc).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
