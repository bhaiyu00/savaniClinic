'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Database, KeyRound, Plus, Save, UserCheck, UserX } from 'lucide-react';
import { ClinicShell } from '../../components/ClinicShell';
import { api, extractErrorMessage } from '../../lib/api';
import type { AuditLogRecord, ClinicSettingsRecord, UserDTO } from '../../shared/types';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function SettingsPage() {
  const [settings, setSettings] = useState<ClinicSettingsRecord | null>(null);
  const [staff, setStaff] = useState<UserDTO[]>([]);
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [tab, setTab] = useState<'clinic' | 'staff' | 'audit'>('clinic');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // New Receptionist Form
  const [recName, setRecName] = useState('');
  const [recEmail, setRecEmail] = useState('');
  const [recPassword, setRecPassword] = useState('');
  const [recPhone, setRecPhone] = useState('');

  // Reset Password
  const [resetTarget, setResetTarget] = useState<UserDTO | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [auditSearch, setAuditSearch] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [sRes, staffRes, logRes] = await Promise.all([
        api.get<{ settings: ClinicSettingsRecord }>('/settings'),
        api.get<{ staff: UserDTO[] }>('/settings/staff'),
        api.get<{ logs: AuditLogRecord[] }>('/settings/audit-logs?limit=80'),
      ]);
      setSettings(sRes.data.settings);
      setStaff(staffRes.data.staff || []);
      setLogs(logRes.data.logs || []);
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Failed to load settings') });
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await api.patch<{ settings: ClinicSettingsRecord }>('/settings', settings);
      setSettings(res.data.settings);
      setFeedback({ type: 'success', text: 'Clinic configuration saved.' });
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Failed to save settings') });
    } finally {
      setSaving(false);
    }
  };

  const toggleWorkingDay = (dayIdx: number) => {
    if (!settings) return;
    const exists = settings.workingDays.includes(dayIdx);
    const next = exists ? settings.workingDays.filter((d) => d !== dayIdx) : [...settings.workingDays, dayIdx].sort();
    setSettings({ ...settings, workingDays: next });
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await api.post('/settings/staff', {
        name: recName,
        email: recEmail,
        password: recPassword,
        phone: recPhone || undefined,
      });
      setRecName('');
      setRecEmail('');
      setRecPassword('');
      setRecPhone('');
      setFeedback({ type: 'success', text: 'Receptionist account created.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Failed to create receptionist account') });
    }
  };

  const handleToggleStaff = async (u: UserDTO) => {
    try {
      await api.patch(`/settings/staff/${u.id}/toggle-active`);
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Failed to update receptionist status') });
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await api.post(`/settings/staff/${resetTarget.id}/reset-password`, { password: newPassword });
      setResetTarget(null);
      setNewPassword('');
      setFeedback({ type: 'success', text: `Password reset for ${resetTarget.email}.` });
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Failed to reset password') });
    }
  };

  const handleSeedSampleData = async () => {
    setFeedback(null);
    try {
      const res = await api.post('/settings/seed-sample-data');
      setFeedback({ type: 'success', text: res.data.message || 'Sample clinic records loaded.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Could not load sample data') });
    }
  };

  return (
    <ClinicShell title="Clinic Settings & Administration">
      <div className="space-y-6">
        {feedback && (
          <div
            className={`px-4 py-3 rounded-lg border text-sm ${
              feedback.type === 'success'
                ? 'bg-[#ECFDF5] border-[#D1FAE5] text-[#2DA77A]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#E16B6B]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-white border border-[#E9EEF4] rounded-lg">
            {(['clinic', 'staff', 'audit'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${
                  tab === t ? 'bg-[#3978C5] text-white' : 'text-[#526075] hover:text-[#253247]'
                }`}
              >
                {t === 'clinic' ? 'Clinic & Schedule' : t === 'staff' ? 'Receptionist Accounts' : 'Audit Logs'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleSeedSampleData}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E9EEF4] text-[#253247] rounded-lg hover:bg-[#F7F9FC]"
          >
            <Database className="w-3.5 h-3.5 text-[#64A8A0]" />
            <span>Load Sample Clinic Data</span>
          </button>
        </div>

        {tab === 'clinic' && settings && (
          <form onSubmit={handleSaveSettings} className="bg-white border border-[#E9EEF4] rounded-xl p-6 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Clinic Name</label>
                <input
                  value={settings.clinicName}
                  onChange={(e) => setSettings({ ...settings, clinicName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Clinic Phone</label>
                <input
                  value={settings.clinicPhone}
                  onChange={(e) => setSettings({ ...settings, clinicPhone: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Clinic Email</label>
                <input
                  type="email"
                  value={settings.clinicEmail}
                  onChange={(e) => setSettings({ ...settings, clinicEmail: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Clinic Address</label>
                <input
                  value={settings.clinicAddress}
                  onChange={(e) => setSettings({ ...settings, clinicAddress: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-[#E9EEF4] grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Doctor Display Name</label>
                <input
                  value={settings.doctorDisplayName}
                  onChange={(e) => setSettings({ ...settings, doctorDisplayName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Qualification</label>
                <input
                  value={settings.doctorQualification}
                  onChange={(e) => setSettings({ ...settings, doctorQualification: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Medical Reg. Number</label>
                <input
                  value={settings.doctorRegistrationNumber}
                  onChange={(e) => setSettings({ ...settings, doctorRegistrationNumber: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-[#E9EEF4] space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Morning Start</label>
                  <input
                    type="time"
                    value={settings.morningStart}
                    onChange={(e) => setSettings({ ...settings, morningStart: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Morning End</label>
                  <input
                    type="time"
                    value={settings.morningEnd}
                    onChange={(e) => setSettings({ ...settings, morningEnd: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Evening Start</label>
                  <input
                    type="time"
                    value={settings.eveningStart}
                    onChange={(e) => setSettings({ ...settings, eveningStart: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Evening End</label>
                  <input
                    type="time"
                    value={settings.eveningEnd}
                    onChange={(e) => setSettings({ ...settings, eveningEnd: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#526075] mb-2">Weekly Working Days</label>
                <div className="flex flex-wrap gap-2">
                  {DAY_NAMES.map((day, idx) => {
                    const active = settings.workingDays.includes(idx);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleWorkingDay(idx)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${
                          active ? 'bg-[#3978C5] text-white border-[#3978C5]' : 'bg-white text-[#526075] border-[#E9EEF4]'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Slot Duration (min)</label>
                  <input
                    type="number"
                    min={5}
                    max={60}
                    value={settings.slotDurationMinutes}
                    onChange={(e) => setSettings({ ...settings, slotDurationMinutes: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Daily Capacity</label>
                  <input
                    type="number"
                    min={1}
                    value={settings.dailyCapacity}
                    onChange={(e) => setSettings({ ...settings, dailyCapacity: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Token Prefix</label>
                  <input
                    maxLength={6}
                    value={settings.tokenPrefix}
                    onChange={(e) => setSettings({ ...settings, tokenPrefix: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Default Fee (INR)</label>
                  <input
                    type="number"
                    min={0}
                    value={settings.defaultConsultationFee}
                    onChange={(e) => setSettings({ ...settings, defaultConsultationFee: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#E9EEF4]">
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Default Low Stock Threshold</label>
                  <input
                    type="number"
                    min={1}
                    value={settings.lowStockThresholdDefault}
                    onChange={(e) => setSettings({ ...settings, lowStockThresholdDefault: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Medicine Expiry Warning Window (days)</label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={settings.expiryWarningDays}
                    onChange={(e) => setSettings({ ...settings, expiryWarningDays: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <label className="flex items-center gap-2.5 p-3 rounded-lg border border-[#E9EEF4] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={settings.whatsappAutoReplyEnabled}
                    onChange={(e) => setSettings({ ...settings, whatsappAutoReplyEnabled: e.target.checked })}
                    className="w-4 h-4 rounded border-[#E9EEF4] text-[#3978C5]"
                  />
                  <div>
                    <p className="text-xs font-semibold text-[#253247]">WhatsApp Auto-Reply</p>
                    <p className="text-[11px] text-[#8792A2]">Automatically respond &amp; book slots for patient messages</p>
                  </div>
                </label>

                <label className="flex items-center gap-2.5 p-3 rounded-lg border border-[#E9EEF4] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={settings.whatsappReminderEnabled}
                    onChange={(e) => setSettings({ ...settings, whatsappReminderEnabled: e.target.checked })}
                    className="w-4 h-4 rounded border-[#E9EEF4] text-[#3978C5]"
                  />
                  <div>
                    <p className="text-xs font-semibold text-[#253247]">WhatsApp Appointment Reminders</p>
                    <p className="text-[11px] text-[#8792A2]">Allow sending confirmation &amp; queue reminders via WhatsApp</p>
                  </div>
                </label>
              </div>
            </div>

            <div className="pt-4 border-t border-[#E9EEF4] flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium bg-[#3978C5] text-white rounded-lg hover:bg-[#2F66AA]"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save Configuration'}</span>
              </button>
            </div>
          </form>
        )}

        {tab === 'staff' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white border border-[#E9EEF4] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E9EEF4]">
                <h2 className="text-base font-semibold text-[#253247]">Receptionist Accounts</h2>
              </div>
              <div className="divide-y divide-[#E9EEF4]">
                {staff.length === 0 ? (
                  <p className="p-8 text-center text-sm text-[#8792A2]">No receptionist accounts created yet.</p>
                ) : (
                  staff.map((u) => (
                    <div key={u.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-[#253247]">{u.name}</p>
                        <p className="text-xs font-mono text-[#8792A2]">
                          {u.email} {u.phone ? `· ${u.phone}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`text-xs font-medium ${u.active ? 'text-[#2DA77A]' : 'text-[#E16B6B]'}`}>
                          {u.active ? 'Active' : 'Disabled'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleStaff(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[#E9EEF4] rounded-md hover:bg-[#F7F9FC]"
                        >
                          {u.active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                          <span>{u.active ? 'Disable' : 'Enable'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(u);
                            setNewPassword('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[#E9EEF4] rounded-md hover:bg-[#F7F9FC]"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Reset Password</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-white border border-[#E9EEF4] rounded-xl p-5 space-y-4">
              <h3 className="text-base font-semibold text-[#253247]">Add Receptionist</h3>
              <form onSubmit={handleCreateStaff} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Full Name</label>
                  <input
                    required
                    value={recName}
                    onChange={(e) => setRecName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={recEmail}
                    onChange={(e) => setRecEmail(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Password (min 8 chars)</label>
                  <input
                    type="password"
                    minLength={8}
                    required
                    value={recPassword}
                    onChange={(e) => setRecPassword(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Phone (Optional)</label>
                  <input
                    value={recPhone}
                    onChange={(e) => setRecPhone(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg font-mono"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#3978C5] text-white rounded-lg hover:bg-[#2F66AA]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Account</span>
                </button>
              </form>

              {resetTarget && (
                <form onSubmit={handleResetPassword} className="pt-4 border-t border-[#E9EEF4] space-y-2.5">
                  <p className="text-xs font-semibold text-[#253247]">Reset password for {resetTarget.name}</p>
                  <input
                    type="password"
                    minLength={8}
                    required
                    placeholder="New password (min 8 chars)"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg"
                  />
                  <div className="flex gap-2">
                    <button type="submit" className="px-3 py-1.5 text-xs bg-[#2DA77A] text-white rounded-md">
                      Save Password
                    </button>
                    <button type="button" onClick={() => setResetTarget(null)} className="px-3 py-1.5 text-xs border border-[#E9EEF4] rounded-md">
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

        {tab === 'audit' && (
          <div className="bg-white border border-[#E9EEF4] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E9EEF4] flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-[#253247]">System Security &amp; Activity Audit Logs</h2>
              <input
                type="text"
                placeholder="Filter by actor, action, or details..."
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                className="w-64 px-3 py-1.5 text-xs border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E9EEF4] bg-[#F7F9FC] text-[11px] font-semibold text-[#8792A2] uppercase tracking-wider">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Actor</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9EEF4] text-xs">
                  {logs
                    .filter((l) => {
                      if (!auditSearch.trim()) return true;
                      const q = auditSearch.toLowerCase();
                      return (
                        l.action.toLowerCase().includes(q) ||
                        l.details.toLowerCase().includes(q) ||
                        (l.userName || '').toLowerCase().includes(q)
                      );
                    })
                    .map((l) => (
                      <tr key={l.id}>
                        <td className="py-3 px-4 font-mono tabular-nums text-[#8792A2]">
                          {new Date(l.createdAt).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 font-medium text-[#253247]">
                          {l.userName || 'System'} {l.userRole ? `(${l.userRole})` : ''}
                        </td>
                        <td className="py-3 px-4 font-mono text-[#3978C5]">{l.action}</td>
                        <td className="py-3 px-4 text-[#526075]">{l.details}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </ClinicShell>
  );
}
