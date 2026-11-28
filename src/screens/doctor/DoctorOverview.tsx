'use client';

import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from '../../lib/next-navigation';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, PhoneCall, Stethoscope } from 'lucide-react';
import { ClinicShell } from '../../components/ClinicShell';
import { AppointmentStatusLabel, BookingSourceLabel, TokenChip } from '../../components/StatusBadge';
import { useRealtime } from '../../context/RealtimeContext';
import { api, extractErrorMessage } from '../../lib/api';
import type { AppointmentRecord, DailyStatsSummary } from '../../shared/types';

interface ComparisonPoint {
  date: string;
  whatsapp: number;
  walkIn: number;
  receptionist: number;
}

export function DoctorOverview() {
  const { subscribe } = useRealtime();
  const navigate = useNavigate();
  const today = new Date().toISOString().slice(0, 10);

  const [stats, setStats] = useState<DailyStatsSummary | null>(null);
  const [queue, setQueue] = useState<AppointmentRecord[]>([]);
  const [comparisonSeries, setComparisonSeries] = useState<ComparisonPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const [statsRes, aptRes, waRes] = await Promise.all([
        api.get<{ stats: DailyStatsSummary }>(`/appointments/stats?date=${today}`),
        api.get<{ appointments: AppointmentRecord[] }>(`/appointments?date=${today}`),
        api.get<{ comparisonSeries: ComparisonPoint[] }>('/analytics/whatsapp'),
      ]);
      setStats(statsRes.data.stats);
      setQueue(aptRes.data.appointments || []);
      setComparisonSeries(waRes.data.comparisonSeries || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load doctor overview'));
    } finally {
      setLoading(false);
    }
  }, [today]);

  useEffect(() => {
    loadOverview();
    const unsubs = [
      subscribe('new_appointment', loadOverview),
      subscribe('appointment_updated', loadOverview),
      subscribe('appointment_status_updated', loadOverview),
      subscribe('patient_sent_to_doctor', loadOverview),
      subscribe('whatsapp_booking_received', loadOverview),
      subscribe('queue_updated', loadOverview),
      subscribe('consultation_completed', loadOverview),
      subscribe('patient_deleted', loadOverview),
    ];
    return () => unsubs.forEach((u) => u());
  }, [loadOverview, subscribe]);

  const handleCallNext = async () => {
    const next = queue.find((a) => a.status === 'SENT_TO_DOCTOR') || queue.find((a) => a.status === 'WAITING');
    if (!next) return;
    setBusyId(next.id);
    try {
      await api.patch(`/appointments/${next.id}/status`, { status: 'CALLED' });
      await loadOverview();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to call next patient'));
    } finally {
      setBusyId(null);
    }
  };

  const handleStartConsult = async (aptId: string) => {
    setBusyId(aptId);
    try {
      await api.patch(`/appointments/${aptId}/status`, { status: 'IN_CONSULTATION' });
      navigate(`/doctor/consultation/${aptId}`);
    } catch {
      navigate(`/doctor/consultation/${aptId}`);
    } finally {
      setBusyId(null);
    }
  };

  const activeQueue = queue.filter((a) => ['SENT_TO_DOCTOR', 'IN_CONSULTATION', 'CALLED', 'WAITING'].includes(a.status));

  return (
    <ClinicShell title="Doctor Control Overview">
      <div className="space-y-6">
        {error && <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#E16B6B]">{error}</div>}

        {/* 8 Core Live Statistics */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Total Patients</p>
            <p className="text-2xl font-semibold text-[#253247] tabular-nums mt-1">{stats?.totalPatients ?? 0}</p>
          </div>
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Today&apos;s Appointments</p>
            <p className="text-2xl font-semibold text-[#253247] tabular-nums mt-1">{stats?.todayAppointments ?? 0}</p>
          </div>
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Completed Consultations</p>
            <p className="text-2xl font-semibold text-[#2DA77A] tabular-nums mt-1">{stats?.completedConsultations ?? 0}</p>
          </div>
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Pending Appointments</p>
            <p className="text-2xl font-semibold text-[#3978C5] tabular-nums mt-1">{stats?.pendingAppointments ?? 0}</p>
          </div>
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Waiting Patients</p>
            <p className="text-2xl font-semibold text-[#253247] tabular-nums mt-1">{stats?.waitingPatients ?? 0}</p>
          </div>
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">WhatsApp Bookings Today</p>
            <p className="text-2xl font-semibold text-[#2DA77A] tabular-nums mt-1">{stats?.whatsappBookingsToday ?? 0}</p>
          </div>
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Walk-in Patients Today</p>
            <p className="text-2xl font-semibold text-[#3978C5] tabular-nums mt-1">{stats?.walkInBookingsToday ?? 0}</p>
          </div>
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Cancelled Appointments</p>
            <p className="text-2xl font-semibold text-[#E16B6B] tabular-nums mt-1">{stats?.cancelledAppointments ?? 0}</p>
          </div>
        </div>

        {/* Dedicated WhatsApp Booking Card + Chart */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-5 flex flex-col justify-between space-y-5">
            <div>
              <h2 className="text-base font-semibold text-[#253247]">Booking Channel Breakdown</h2>
              <p className="text-xs text-[#8792A2] mt-0.5">Calculated live from today&apos;s active bookings</p>
            </div>

            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-[#ECFDF5]/60 border border-[#D1FAE5]">
                <p className="text-xs font-medium text-[#2DA77A]">WhatsApp Appointments</p>
                <p className="text-2xl font-semibold text-[#253247] tabular-nums mt-1">
                  {stats?.whatsappBookingsToday ?? 0} appointments today
                </p>
                <p className="text-xs text-[#526075] tabular-nums mt-0.5">
                  {stats?.whatsappSharePercent ?? 0}% of today&apos;s active bookings
                </p>
              </div>

              <div className="p-4 rounded-lg bg-[#EFF6FF]/60 border border-[#DBEAFE]">
                <p className="text-xs font-medium text-[#3978C5]">Walk-in Appointments</p>
                <p className="text-2xl font-semibold text-[#253247] tabular-nums mt-1">
                  {stats?.walkInBookingsToday ?? 0} appointments today
                </p>
                <p className="text-xs text-[#526075] tabular-nums mt-0.5">
                  Receptionist Scheduled: {stats?.receptionistBookingsToday ?? 0}
                </p>
              </div>
            </div>

            <Link
              to="/doctor/whatsapp"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3978C5] hover:underline"
            >
              <span>View WhatsApp Bot Analytics</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="lg:col-span-2 bg-white border border-[#E9EEF4] rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold text-[#253247]">7-Day Booking Source Trend</h2>
                <p className="text-xs text-[#8792A2]">WhatsApp vs Walk-in vs Receptionist</p>
              </div>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={comparisonSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E9EEF4" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#8792A2' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#8792A2' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="whatsapp" name="WhatsApp" fill="#2DA77A" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="walkIn" name="Walk-in" fill="#3978C5" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="receptionist" name="Receptionist" fill="#64A8A0" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Active Patient Queue Snapshot */}
        <div className="bg-white border border-[#E9EEF4] rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#E9EEF4] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#253247]">Active Consultation Queue</h2>
              <p className="text-xs text-[#8792A2]">Real-time synchronized queue for {today}</p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleCallNext}
                disabled={activeQueue.length === 0 || busyId !== null}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E9EEF4] text-[#253247] rounded-lg hover:bg-[#F7F9FC] disabled:opacity-50"
              >
                <PhoneCall className="w-3.5 h-3.5 text-[#64A8A0]" />
                <span>Call Next Patient</span>
              </button>
              <Link
                to="/doctor/queue"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#3978C5] text-white rounded-lg hover:bg-[#2F66AA]"
              >
                <span>Open Full Queue</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          <div className="divide-y divide-[#E9EEF4]">
            {loading ? (
              <p className="p-8 text-center text-sm text-[#8792A2]">Loading active queue...</p>
            ) : activeQueue.length === 0 ? (
              <p className="p-8 text-center text-sm text-[#8792A2]">No active patients waiting in the queue today.</p>
            ) : (
              activeQueue.slice(0, 8).map((apt) => (
                <div key={apt.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-wrap">
                    <TokenChip token={apt.tokenDisplay} />
                    <div>
                      <span className="font-medium text-sm text-[#253247]">{apt.patientName}</span>
                      <span className="text-xs font-mono text-[#8792A2] ml-2">{apt.patientCode}</span>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[#8792A2]">{apt.timeSlot}</span>
                    <BookingSourceLabel source={apt.bookingSource} />
                  </div>
                  <div className="flex items-center gap-2.5">
                    <AppointmentStatusLabel status={apt.status} />
                    <button
                      type="button"
                      disabled={busyId === apt.id}
                      onClick={() => handleStartConsult(apt.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#3978C5] text-white rounded-md hover:bg-[#2F66AA] whitespace-nowrap"
                    >
                      <Stethoscope className="w-3.5 h-3.5" />
                      <span>{apt.status === 'IN_CONSULTATION' ? 'Resume Consultation' : 'Start Consultation'}</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </ClinicShell>
  );
}
