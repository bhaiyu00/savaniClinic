'use client';

import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from '../../lib/next-navigation';
import { CalendarClock, Eye, PhoneCall, Stethoscope } from 'lucide-react';
import { ClinicShell } from '../../components/ClinicShell';
import { PatientDetailsDrawer } from '../../components/PatientDetailsDrawer';
import { RescheduleModal } from '../../components/RescheduleModal';
import { AppointmentStatusLabel, BookingSourceLabel, TokenChip } from '../../components/StatusBadge';
import { useRealtime } from '../../context/RealtimeContext';
import { api, extractErrorMessage } from '../../lib/api';
import type { AppointmentRecord, AppointmentStatus } from '../../shared/types';

export function DoctorQueuePage() {
  const { subscribe } = useRealtime();
  const navigate = useNavigate();
  const today = new Date().toISOString().slice(0, 10);

  const [date, setDate] = useState(today);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drawerPatientId, setDrawerPatientId] = useState<string | null>(null);
  const [rescheduleApt, setRescheduleApt] = useState<AppointmentRecord | null>(null);

  const loadQueue = useCallback(async () => {
    try {
      const res = await api.get<{ appointments: AppointmentRecord[] }>(`/appointments?date=${date}`);
      setAppointments(res.data.appointments || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load patient queue'));
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    loadQueue();
    const unsubs = [
      subscribe('new_appointment', loadQueue),
      subscribe('appointment_updated', loadQueue),
      subscribe('appointment_status_updated', loadQueue),
      subscribe('patient_sent_to_doctor', loadQueue),
      subscribe('queue_updated', loadQueue),
      subscribe('whatsapp_booking_received', loadQueue),
      subscribe('patient_deleted', loadQueue),
    ];
    return () => unsubs.forEach((u) => u());
  }, [loadQueue, subscribe]);

  const updateStatus = async (aptId: string, status: AppointmentStatus) => {
    setBusyId(aptId);
    setError(null);
    try {
      await api.patch(`/appointments/${aptId}/status`, { status });
      await loadQueue();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to update appointment status'));
    } finally {
      setBusyId(null);
    }
  };

  const handleStartConsultation = async (aptId: string) => {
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

  const handleCallNext = async () => {
    const next =
      appointments.find((a) => a.status === 'SENT_TO_DOCTOR') || appointments.find((a) => a.status === 'WAITING');
    if (!next) return;
    await updateStatus(next.id, 'CALLED');
  };

  return (
    <ClinicShell title="Doctor Live Patient Queue">
      <div className="space-y-4">
        {error && <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#E16B6B]">{error}</div>}

        <div className="bg-white border border-[#E9EEF4] rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#E9EEF4] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#253247]">Clinic Queue</h2>
              <p className="text-xs text-[#8792A2]">Live token order synchronized with Receptionist &amp; WhatsApp Bot</p>
            </div>
            <div className="flex items-center gap-2.5">
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg font-mono focus:outline-none focus:border-[#3978C5]"
              />
              <button
                type="button"
                onClick={handleCallNext}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#64A8A0] text-white rounded-lg hover:bg-[#53948C] whitespace-nowrap"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                <span>Call Next Patient</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E9EEF4] bg-[#F7F9FC] text-[11px] font-semibold text-[#8792A2] uppercase tracking-wider">
                  <th className="py-3 px-4">Token</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Time</th>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EEF4] text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-[#8792A2]">
                      Loading queue...
                    </td>
                  </tr>
                ) : appointments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-[#8792A2]">
                      No appointments scheduled for {date}.
                    </td>
                  </tr>
                ) : (
                  appointments.map((apt) => {
                    const isDone = apt.status === 'COMPLETED' || apt.status === 'CANCELLED' || apt.status === 'NO_SHOW';
                    return (
                      <tr key={apt.id} className="hover:bg-[#F7F9FC]/70">
                        <td className="py-3 px-4">
                          <TokenChip token={apt.tokenDisplay} />
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#253247]">{apt.patientName}</div>
                          <div className="text-xs font-mono text-[#8792A2]">
                            {apt.patientCode} · {apt.patientMobile}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs">{apt.timeSlot}</td>
                        <td className="py-3 px-4">
                          <BookingSourceLabel source={apt.bookingSource} />
                        </td>
                        <td className="py-3 px-4 text-xs text-[#526075]">{apt.appointmentType.replace(/_/g, ' ')}</td>
                        <td className="py-3 px-4">
                          <AppointmentStatusLabel status={apt.status} />
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            {!isDone && (
                              <button
                                type="button"
                                disabled={busyId === apt.id}
                                onClick={() => handleStartConsultation(apt.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#3978C5] text-white rounded-md hover:bg-[#2F66AA] whitespace-nowrap"
                              >
                                <Stethoscope className="w-3.5 h-3.5" />
                                <span>{apt.status === 'IN_CONSULTATION' ? 'Open' : 'Start Consult'}</span>
                              </button>
                            )}
                            {apt.status === 'IN_CONSULTATION' && (
                              <button
                                type="button"
                                disabled={busyId === apt.id}
                                onClick={() => updateStatus(apt.id, 'COMPLETED')}
                                className="px-2.5 py-1.5 text-xs font-medium bg-[#2DA77A] text-white rounded-md hover:bg-[#248F68] whitespace-nowrap"
                              >
                                Complete
                              </button>
                            )}
                            {!isDone && (
                              <>
                                <button
                                  type="button"
                                  disabled={busyId === apt.id}
                                  onClick={() => setRescheduleApt(apt)}
                                  title="Reschedule Appointment"
                                  className="p-1.5 text-[#3978C5] hover:bg-[#EFF6FF] rounded-md"
                                >
                                  <CalendarClock className="w-4 h-4" />
                                </button>
                                <select
                                  aria-label={`Change status for ${apt.patientName}`}
                                  value={apt.status}
                                  disabled={busyId === apt.id}
                                  onChange={(e) => updateStatus(apt.id, e.target.value as AppointmentStatus)}
                                  className="px-2 py-1.5 text-xs border border-[#E9EEF4] rounded-md bg-white text-[#253247]"
                                >
                                  <option value="WAITING">Waiting</option>
                                  <option value="CALLED">Called</option>
                                  <option value="SENT_TO_DOCTOR">Sent to Doctor</option>
                                  <option value="IN_CONSULTATION">In Consultation</option>
                                  <option value="COMPLETED">Completed</option>
                                  <option value="NO_SHOW">Skip / No Show</option>
                                  <option value="CANCELLED">Cancel</option>
                                </select>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => setDrawerPatientId(apt.patientId)}
                              title="View Medical History & Profile"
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

      <PatientDetailsDrawer
        patientId={drawerPatientId}
        onClose={() => setDrawerPatientId(null)}
        onStartConsultation={(aptId) => {
          setDrawerPatientId(null);
          navigate(`/doctor/consultation/${aptId}`);
        }}
      />
      <RescheduleModal
        appointment={rescheduleApt}
        onClose={() => setRescheduleApt(null)}
        onRescheduled={() => loadQueue()}
      />
    </ClinicShell>
  );
}
