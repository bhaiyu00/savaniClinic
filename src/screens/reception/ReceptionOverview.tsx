'use client';

import { useCallback, useEffect, useState } from 'react';
import { Link } from '../../lib/next-navigation';
import { BellRing, CalendarClock, Eye, Search, Send, UserPlus } from 'lucide-react';
import { ClinicShell } from '../../components/ClinicShell';
import { PatientDetailsDrawer } from '../../components/PatientDetailsDrawer';
import { RescheduleModal } from '../../components/RescheduleModal';
import { AppointmentStatusLabel, BookingSourceLabel, TokenChip } from '../../components/StatusBadge';
import { useRealtime } from '../../context/RealtimeContext';
import { api, extractErrorMessage } from '../../lib/api';
import type { AppointmentRecord, AppointmentStatus, BookingSource, DailyStatsSummary } from '../../shared/types';

export function ReceptionOverview() {
  const { subscribe } = useRealtime();
  const today = new Date().toISOString().slice(0, 10);

  const [stats, setStats] = useState<DailyStatsSummary | null>(null);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | BookingSource>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AppointmentStatus>('ALL');
  const [bannerMsg, setBannerMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [drawerPatientId, setDrawerPatientId] = useState<string | null>(null);
  const [rescheduleApt, setRescheduleApt] = useState<AppointmentRecord | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [statsRes, aptRes] = await Promise.all([
        api.get<{ stats: DailyStatsSummary }>(`/appointments/stats?date=${today}`),
        api.get<{ appointments: AppointmentRecord[] }>(`/appointments?date=${today}`),
      ]);
      setStats(statsRes.data.stats);
      setAppointments(aptRes.data.appointments || []);
    } catch (err) {
      setBannerMsg({ type: 'error', text: extractErrorMessage(err, 'Failed to load reception overview') });
    } finally {
      setLoading(false);
    }
  }, [today]);

  useEffect(() => {
    loadData();
    const unsubs = [
      subscribe('new_appointment', loadData),
      subscribe('appointment_updated', loadData),
      subscribe('appointment_status_updated', loadData),
      subscribe('appointment_cancelled', loadData),
      subscribe('queue_updated', loadData),
      subscribe('whatsapp_booking_received', loadData),
      subscribe('doctor_consultation_started', loadData),
      subscribe('doctor_consultation_completed', loadData),
      subscribe('patient_deleted', loadData),
    ];
    return () => unsubs.forEach((u) => u());
  }, [loadData, subscribe]);

  const handleSendToDoctor = async (apt: AppointmentRecord) => {
    setBusyId(apt.id);
    setBannerMsg(null);
    try {
      await api.post(`/appointments/${apt.id}/send-to-doctor`);
      setBannerMsg({
        type: 'success',
        text: `Sent ${apt.patientName} (${apt.tokenDisplay}) to the Doctor's console.`,
      });
      await loadData();
    } catch (err) {
      setBannerMsg({ type: 'error', text: extractErrorMessage(err, 'Could not send patient to doctor') });
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusChange = async (apt: AppointmentRecord, status: AppointmentStatus) => {
    setBusyId(apt.id);
    setBannerMsg(null);
    try {
      await api.patch(`/appointments/${apt.id}/status`, { status });
      await loadData();
    } catch (err) {
      setBannerMsg({ type: 'error', text: extractErrorMessage(err, 'Failed to update status') });
    } finally {
      setBusyId(null);
    }
  };

  const handleSendReminder = async (apt: AppointmentRecord) => {
    setBusyId(apt.id);
    try {
      const res = await api.post(`/whatsapp/send-reminder/${apt.id}`);
      const delivery = res.data?.message?.deliveryStatus;
      setBannerMsg({
        type: delivery === 'FAILED' ? 'error' : 'success',
        text:
          delivery === 'FAILED'
            ? `Reminder logged (${res.data?.message?.errorMessage || 'WhatsApp credentials not set'}).`
            : `WhatsApp reminder sent to ${apt.patientName}.`,
      });
    } catch (err) {
      setBannerMsg({ type: 'error', text: extractErrorMessage(err, 'Failed to trigger reminder') });
    } finally {
      setBusyId(null);
    }
  };

  const filtered = appointments.filter((a) => {
    if (sourceFilter !== 'ALL' && a.bookingSource !== sourceFilter) return false;
    if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        a.patientName.toLowerCase().includes(q) ||
        a.patientMobile.toLowerCase().includes(q) ||
        a.tokenDisplay.toLowerCase().includes(q) ||
        a.patientCode.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const currentlyAttended = (stats?.sentToDoctorCount || 0) + (stats?.inConsultationCount || 0) + (stats?.calledCount || 0);

  return (
    <ClinicShell title="Receptionist Dashboard">
      <div className="space-y-6">
        {bannerMsg && (
          <div
            className={`px-4 py-3 rounded-lg border text-sm flex items-center justify-between ${
              bannerMsg.type === 'success'
                ? 'bg-[#ECFDF5] border-[#D1FAE5] text-[#2DA77A]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#E16B6B]'
            }`}
          >
            <span>{bannerMsg.text}</span>
            <button type="button" onClick={() => setBannerMsg(null)} className="text-xs underline ml-4">
              Dismiss
            </button>
          </div>
        )}

        {/* Top Stats Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Total Appointments Today</p>
            <p className="text-2xl font-semibold text-[#253247] tabular-nums mt-1">{stats?.todayAppointments ?? 0}</p>
            <p className="text-xs text-[#8792A2] mt-1 tabular-nums">
              Total Clinic Patients: {stats?.totalPatients ?? 0}
            </p>
          </div>
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Waiting Patients</p>
            <p className="text-2xl font-semibold text-[#3978C5] tabular-nums mt-1">{stats?.waitingPatients ?? 0}</p>
            <p className="text-xs text-[#8792A2] mt-1 tabular-nums">Currently Attended: {currentlyAttended}</p>
          </div>
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Completed Today</p>
            <p className="text-2xl font-semibold text-[#2DA77A] tabular-nums mt-1">{stats?.completedConsultations ?? 0}</p>
            <p className="text-xs text-[#8792A2] mt-1 tabular-nums">
              Cancelled: {stats?.cancelledAppointments ?? 0}
            </p>
          </div>
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Booking Sources Today</p>
            <div className="mt-1 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#2DA77A] font-medium">WhatsApp Bookings</span>
                <span className="font-mono font-semibold tabular-nums text-[#253247]">
                  {stats?.whatsappBookingsToday ?? 0}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#3978C5] font-medium">Walk-in Bookings</span>
                <span className="font-mono font-semibold tabular-nums text-[#253247]">
                  {stats?.walkInBookingsToday ?? 0}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#64748B] font-medium">Receptionist</span>
                <span className="font-mono font-semibold tabular-nums text-[#253247]">
                  {stats?.receptionistBookingsToday ?? 0}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Today's Appointment Table */}
        <div className="bg-white border border-[#E9EEF4] rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#E9EEF4] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#253247]">Today&apos;s Appointment List</h2>
              <p className="text-xs text-[#8792A2] font-mono tabular-nums mt-0.5">{today}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 sm:w-60">
                <Search className="w-4 h-4 text-[#8792A2] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search patient, mobile, token..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
                />
              </div>

              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value as any)}
                className="px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg bg-white text-[#253247] focus:outline-none focus:border-[#3978C5]"
              >
                <option value="ALL">All Sources</option>
                <option value="WHATSAPP">WhatsApp</option>
                <option value="WALK_IN">Walk-in</option>
                <option value="RECEPTIONIST">Receptionist</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg bg-white text-[#253247] focus:outline-none focus:border-[#3978C5]"
              >
                <option value="ALL">All Statuses</option>
                <option value="WAITING">Waiting</option>
                <option value="CALLED">Called</option>
                <option value="SENT_TO_DOCTOR">Sent to Doctor</option>
                <option value="IN_CONSULTATION">In Consultation</option>
                <option value="COMPLETED">Completed</option>
                <option value="NO_SHOW">No Show</option>
                <option value="CANCELLED">Cancelled</option>
              </select>

              <Link
                to="/reception/register"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#3978C5] text-white rounded-lg hover:bg-[#2F66AA] transition-colors whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Register Walk-in</span>
              </Link>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E9EEF4] bg-[#F7F9FC] text-[11px] font-semibold text-[#8792A2] uppercase tracking-wider">
                  <th className="py-3 px-4">Token</th>
                  <th className="py-3 px-4">Patient Name</th>
                  <th className="py-3 px-4">Mobile Number</th>
                  <th className="py-3 px-4">Time</th>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EEF4] text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-[#8792A2]">
                      Loading today&apos;s appointments...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-[#8792A2]">
                      No appointments match your current filter.
                    </td>
                  </tr>
                ) : (
                  filtered.map((apt) => {
                    const canSendToDoctor = apt.status === 'WAITING' || apt.status === 'CALLED';
                    const canModifyStatus = apt.status === 'WAITING' || apt.status === 'CALLED' || apt.status === 'SENT_TO_DOCTOR';
                    return (
                      <tr key={apt.id} className="hover:bg-[#F7F9FC]/70 transition-colors">
                        <td className="py-3 px-4">
                          <TokenChip token={apt.tokenDisplay} />
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#253247]">{apt.patientName}</div>
                          <div className="text-xs font-mono text-[#8792A2]">{apt.patientCode}</div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#253247]">{apt.patientMobile}</td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#253247]">{apt.timeSlot}</td>
                        <td className="py-3 px-4">
                          <BookingSourceLabel source={apt.bookingSource} />
                        </td>
                        <td className="py-3 px-4">
                          <AppointmentStatusLabel status={apt.status} />
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            {canSendToDoctor && (
                              <button
                                type="button"
                                disabled={busyId === apt.id}
                                onClick={() => handleSendToDoctor(apt)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#3978C5] text-white rounded-md hover:bg-[#2F66AA] transition-colors whitespace-nowrap disabled:opacity-50"
                              >
                                <Send className="w-3 h-3" />
                                <span>Send to Doctor</span>
                              </button>
                            )}
                            {apt.status === 'WAITING' && (
                              <button
                                type="button"
                                disabled={busyId === apt.id}
                                onClick={() => handleStatusChange(apt, 'CALLED')}
                                className="px-2.5 py-1.5 text-xs font-medium border border-[#E9EEF4] bg-white text-[#253247] rounded-md hover:bg-[#F7F9FC] transition-colors whitespace-nowrap"
                              >
                                Call
                              </button>
                            )}
                            {canModifyStatus && (
                              <>
                                <button
                                  type="button"
                                  disabled={busyId === apt.id}
                                  onClick={() => setRescheduleApt(apt)}
                                  title="Reschedule Appointment"
                                  className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#3978C5] hover:bg-[#EFF6FF] rounded-md transition-colors whitespace-nowrap"
                                >
                                  <CalendarClock className="w-3.5 h-3.5" />
                                  <span>Reschedule</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === apt.id}
                                  onClick={() => handleStatusChange(apt, 'NO_SHOW')}
                                  className="px-2 py-1.5 text-xs font-medium text-[#B45309] hover:bg-[#FFFBEB] rounded-md transition-colors whitespace-nowrap"
                                >
                                  No Show
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === apt.id}
                                  onClick={() => handleStatusChange(apt, 'CANCELLED')}
                                  className="px-2 py-1.5 text-xs font-medium text-[#E16B6B] hover:bg-[#FEF2F2] rounded-md transition-colors whitespace-nowrap"
                                >
                                  Cancel
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => handleSendReminder(apt)}
                              title="Send WhatsApp Reminder"
                              className="p-1.5 text-[#8792A2] hover:text-[#64A8A0] rounded-md hover:bg-[#F7F9FC]"
                            >
                              <BellRing className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDrawerPatientId(apt.patientId)}
                              title="View Basic Patient Details"
                              className="p-1.5 text-[#8792A2] hover:text-[#3978C5] rounded-md hover:bg-[#F7F9FC]"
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
          setBannerMsg({
            type: 'success',
            text: `Rescheduled ${updated.patientName} to ${updated.date} at ${updated.timeSlot} (${updated.tokenDisplay}).`,
          });
          loadData();
        }}
      />
    </ClinicShell>
  );
}
