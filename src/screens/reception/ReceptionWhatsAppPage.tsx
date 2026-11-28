'use client';

import { useCallback, useEffect, useState } from 'react';
import { BellRing, CalendarClock, Eye, Search, Send } from 'lucide-react';
import { ClinicShell } from '../../components/ClinicShell';
import { PatientDetailsDrawer } from '../../components/PatientDetailsDrawer';
import { RescheduleModal } from '../../components/RescheduleModal';
import { AppointmentStatusLabel, TokenChip } from '../../components/StatusBadge';
import { useRealtime } from '../../context/RealtimeContext';
import { api, extractErrorMessage } from '../../lib/api';
import type { AppointmentRecord } from '../../shared/types';

export function ReceptionWhatsAppPage() {
  const { subscribe } = useRealtime();
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [drawerPatientId, setDrawerPatientId] = useState<string | null>(null);
  const [rescheduleApt, setRescheduleApt] = useState<AppointmentRecord | null>(null);

  const loadBookings = useCallback(async () => {
    try {
      const res = await api.get<{ appointments: AppointmentRecord[] }>('/appointments?source=WHATSAPP');
      setAppointments(res.data.appointments || []);
    } catch (err) {
      setMsg({ type: 'error', text: extractErrorMessage(err, 'Failed to load WhatsApp bookings') });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBookings();
    const unsubs = [
      subscribe('whatsapp_booking_received', loadBookings),
      subscribe('appointment_updated', loadBookings),
      subscribe('appointment_status_updated', loadBookings),
      subscribe('appointment_cancelled', loadBookings),
      subscribe('patient_deleted', loadBookings),
    ];
    return () => unsubs.forEach((u) => u());
  }, [loadBookings, subscribe]);

  const handleSendToDoctor = async (apt: AppointmentRecord) => {
    setBusyId(apt.id);
    setMsg(null);
    try {
      await api.post(`/appointments/${apt.id}/send-to-doctor`);
      setMsg({ type: 'success', text: `Patient ${apt.patientName} (${apt.tokenDisplay}) marked arrived and sent to Doctor.` });
      await loadBookings();
    } catch (err) {
      setMsg({ type: 'error', text: extractErrorMessage(err, 'Failed to send patient to doctor') });
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (apt: AppointmentRecord) => {
    setBusyId(apt.id);
    setMsg(null);
    try {
      await api.patch(`/appointments/${apt.id}/status`, { status: 'CANCELLED' });
      await loadBookings();
    } catch (err) {
      setMsg({ type: 'error', text: extractErrorMessage(err, 'Failed to cancel booking') });
    } finally {
      setBusyId(null);
    }
  };

  const handleReminder = async (apt: AppointmentRecord) => {
    setBusyId(apt.id);
    try {
      const res = await api.post(`/whatsapp/send-reminder/${apt.id}`);
      const status = res.data?.message?.deliveryStatus;
      setMsg({
        type: status === 'FAILED' ? 'error' : 'success',
        text:
          status === 'FAILED'
            ? `Reminder queued (${res.data?.message?.errorMessage || 'Check WhatsApp API settings'}).`
            : `WhatsApp confirmation reminder sent to ${apt.patientMobile}.`,
      });
    } catch (err) {
      setMsg({ type: 'error', text: extractErrorMessage(err, 'Failed to send reminder') });
    } finally {
      setBusyId(null);
    }
  };

  const filtered = appointments.filter((a) => {
    if (dateFilter && a.date !== dateFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        a.patientName.toLowerCase().includes(q) ||
        a.patientMobile.toLowerCase().includes(q) ||
        a.tokenDisplay.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <ClinicShell title="WhatsApp Appointments">
      <div className="space-y-6">
        {msg && (
          <div
            className={`px-4 py-3 rounded-lg border text-sm ${
              msg.type === 'success'
                ? 'bg-[#ECFDF5] border-[#D1FAE5] text-[#2DA77A]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#E16B6B]'
            }`}
          >
            {msg.text}
          </div>
        )}

        <div className="bg-white border border-[#E9EEF4] rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#E9EEF4] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#253247]">Savani Clinic WhatsApp Bookings</h2>
              <p className="text-xs text-[#8792A2] mt-0.5">
                Live appointments booked via the clinic WhatsApp assistant
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-56">
                <Search className="w-4 h-4 text-[#8792A2] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search name, phone, token..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
                />
              </div>
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg font-mono focus:outline-none focus:border-[#3978C5]"
              />
              {dateFilter && (
                <button type="button" onClick={() => setDateFilter('')} className="text-xs text-[#3978C5] underline">
                  All Dates
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E9EEF4] bg-[#F7F9FC] text-[11px] font-semibold text-[#8792A2] uppercase tracking-wider">
                  <th className="py-3 px-4">Token</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">WhatsApp Mobile</th>
                  <th className="py-3 px-4">Date &amp; Slot</th>
                  <th className="py-3 px-4">Booked At</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EEF4] text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-[#8792A2]">
                      Loading WhatsApp appointments...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-[#8792A2]">
                      No WhatsApp bookings found.
                    </td>
                  </tr>
                ) : (
                  filtered.map((apt) => {
                    const canSend = apt.status === 'WAITING' || apt.status === 'CALLED';
                    return (
                      <tr key={apt.id} className="hover:bg-[#F7F9FC]/70">
                        <td className="py-3 px-4">
                          <TokenChip token={apt.tokenDisplay} />
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#253247]">{apt.patientName}</div>
                          <div className="text-xs text-[#2DA77A]">WhatsApp</div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs">{apt.patientMobile}</td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs">
                          {apt.date} · {apt.timeSlot}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#8792A2]">
                          {new Date(apt.createdAt).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="py-3 px-4">
                          <AppointmentStatusLabel status={apt.status} />
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            {canSend && (
                              <button
                                type="button"
                                disabled={busyId === apt.id}
                                onClick={() => handleSendToDoctor(apt)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#3978C5] text-white rounded-md hover:bg-[#2F66AA] whitespace-nowrap"
                              >
                                <Send className="w-3 h-3" />
                                <span>Send to Doctor</span>
                              </button>
                            )}
                            {canSend && (
                              <button
                                type="button"
                                disabled={busyId === apt.id}
                                onClick={() => setRescheduleApt(apt)}
                                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#3978C5] hover:bg-[#EFF6FF] rounded-md"
                              >
                                <CalendarClock className="w-3.5 h-3.5" />
                                <span>Reschedule</span>
                              </button>
                            )}
                            {canSend && (
                              <button
                                type="button"
                                disabled={busyId === apt.id}
                                onClick={() => handleCancel(apt)}
                                className="px-2 py-1.5 text-xs font-medium text-[#E16B6B] hover:bg-[#FEF2F2] rounded-md"
                              >
                                Cancel
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleReminder(apt)}
                              title="Send WhatsApp Reminder"
                              className="p-1.5 text-[#8792A2] hover:text-[#64A8A0] rounded-md"
                            >
                              <BellRing className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDrawerPatientId(apt.patientId)}
                              title="View Basic Details"
                              className="p-1.5 text-[#8792A2] hover:text-[#3978C5] rounded-md"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <PatientDetailsDrawer patientId={drawerPatientId} onClose={() => setDrawerPatientId(null)} />
      <RescheduleModal
        appointment={rescheduleApt}
        onClose={() => setRescheduleApt(null)}
        onRescheduled={(updated) => {
          setMsg({
            type: 'success',
            text: `Rescheduled ${updated.patientName} to ${updated.date} at ${updated.timeSlot} (${updated.tokenDisplay}).`,
          });
          loadBookings();
        }}
      />
    </ClinicShell>
  );
}
