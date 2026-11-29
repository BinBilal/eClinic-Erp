import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, KeyRound, Monitor, ShieldCheck, Trash2 } from 'lucide-react';
import { ApiClientError } from '../../core/api/apiClient';
import { identityService, SessionDto } from '../../core/api/services';
import { Modal } from './Modal';

interface AccountSecurityModalProps {
  open: boolean;
  onClose: () => void;
  userEmail: string;
}

export const AccountSecurityModal: React.FC<AccountSecurityModalProps> = ({
  open,
  onClose,
  userEmail,
}) => {
  const [tab, setTab] = useState<'password' | 'sessions'>('password');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const [sessions, setSessions] = useState<SessionDto[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [sessionError, setSessionError] = useState('');
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const loadSessions = async () => {
    setLoadingSessions(true);
    setSessionError('');
    try {
      const list = await identityService.getMySessions();
      setSessions(list);
    } catch (err) {
      setSessionError(
        err instanceof ApiClientError ? err.message : 'Unable to load active sessions.'
      );
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    if (open && tab === 'sessions') {
      void loadSessions();
    }
  }, [open, tab]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    setPwSuccess('');

    if (!currentPassword || !newPassword) {
      setPwError('Enter your current password and a new password.');
      return;
    }
    if (newPassword.length < 8) {
      setPwError('New password must be at least 8 characters with uppercase, lowercase, and digit.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('Password confirmation does not match.');
      return;
    }

    setSavingPw(true);
    try {
      await identityService.changePassword({ currentPassword, newPassword });
      setPwSuccess('Password updated successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPwError(err instanceof ApiClientError ? err.message : 'Failed to update password.');
    } finally {
      setSavingPw(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setRevokingId(sessionId);
    setSessionError('');
    try {
      await identityService.revokeSession(sessionId);
      await loadSessions();
    } catch (err) {
      setSessionError(
        err instanceof ApiClientError ? err.message : 'Failed to revoke session.'
      );
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Account Security & Active Sessions"
      subtitle={`Authenticated user: ${userEmail}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <button
            type="button"
            onClick={() => setTab('password')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'password'
                ? 'bg-[#1E396A] text-white'
                : 'bg-[#F4F6F9] dark:bg-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            Change Password
          </button>
          <button
            type="button"
            onClick={() => setTab('sessions')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'sessions'
                ? 'bg-[#1E396A] text-white'
                : 'bg-[#F4F6F9] dark:bg-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Monitor className="h-3.5 w-3.5" />
            Active Sessions
          </button>
        </div>

        {tab === 'password' ? (
          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            {pwError && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 flex items-start gap-2 text-xs text-[#DC2626] dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{pwError}</span>
              </div>
            )}
            {pwSuccess && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 flex items-start gap-2 text-xs text-[#16A34A] dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{pwSuccess}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Current Password
              </label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#396BA4]"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  New Password
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 8 chars, A-Z, a-z, 0-9"
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#396BA4]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#396BA4]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={savingPw}
                className="px-4 py-2 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] disabled:opacity-60 text-white text-xs font-semibold"
              >
                {savingPw ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            {sessionError && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-xs text-[#DC2626] dark:text-red-300">
                {sessionError}
              </div>
            )}

            {loadingSessions ? (
              <p className="py-6 text-center text-xs text-slate-500">Loading active sessions...</p>
            ) : sessions.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                No active sessions returned for this account.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className="p-3.5 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#0D1628]"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-[#396BA4] shrink-0" />
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {s.userAgent || 'Web Client'}
                        </span>
                        {s.isRevoked && (
                          <span className="text-[11px] font-semibold text-[#DC2626]">Revoked</span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        IP: {s.ipAddress || '—'} · Started:{' '}
                        {new Date(s.startedAtUtc).toLocaleString()} · Last Active:{' '}
                        {new Date(s.lastActivityAtUtc).toLocaleString()}
                      </p>
                    </div>
                    {!s.isRevoked && (
                      <button
                        type="button"
                        disabled={revokingId === s.id}
                        onClick={() => void handleRevokeSession(s.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-[#DC2626] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 text-xs font-semibold disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {revokingId === s.id ? 'Revoking...' : 'Revoke'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
