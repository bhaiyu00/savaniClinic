'use client';

import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Eye, Send } from 'lucide-react';
import { ClinicShell } from '../../components/ClinicShell';
import { PatientDetailsDrawer } from '../../components/PatientDetailsDrawer';
import { RescheduleModal } from '../../components/RescheduleModal';
import { AppointmentStatusLabel, BookingSourceLabel, TokenChip } from '../../components/StatusBadge';
import { useRealtime } from '../../context/RealtimeContext';
import { api, extractErrorMessage } from '../../lib/api';
import type { AppointmentRecord, AppointmentStatus } from '../../shared/types';

export function ReceptionQueuePage() {
  const { subscribe } = useRealtime();
  const today = new Date().toISOString().slice(0, 10);

  const [queue, setQueue] = useState<AppointmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [drawerPatientId, setDrawerPatientId] = useState<string | null>(null);
  const [rescheduleApt, setRescheduleApt] = useState<AppointmentRecord | null>(null);

  const loadQueue = useCallback(async () => {
    try {
      const res = await api.get<{ appointments: AppointmentRecord[] }>(`/appointments?date=${today}`);
      setQueue(res.data.appointments || []);
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Failed to load queue') });
    } finally {
      setLoading(false);
    }
  }, [today]);

  useEffect(() => {
    loadQueue();
    const unsubs = [
      subscribe('new_appointment', loadQueue),
      subscribe('appointment_updated', loadQueue),
      subscribe('appointment_status_updated', loadQueue),
      subscribe('queue_updated', loadQueue),
      subscribe('doctor_consultation_started', loadQueue),
      subscribe('doctor_consultation_completed', loadQueue),
      subscribe('patient_called', loadQueue),
      subscribe('patient_deleted', loadQueue),
    ];
    return () => unsubs.forEach((u) => u());
  }, [loadQueue, subscribe]);

  const handleSendToDoctor = async (apt: AppointmentRecord) => {
    setBusyId(apt.id);
    setFeedback(null);
    try {
      await api.post(`/appointments/${apt.id}/send-to-doctor`);
      setFeedback({ type: 'success', text: `${apt.patientName} (${apt.tokenDisplay}) sent to Doctor.` });
      await loadQueue();
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Could not send patient to doctor') });
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusChange = async (apt: AppointmentRecord, status: AppointmentStatus) => {
    setBusyId(apt.id);
    setFeedback(null);
    try {
      await api.patch(`/appointments/${apt.id}/status`, { status });
      await loadQueue();
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Failed to update status') });
    } finally {
      setBusyId(null);
    }
  };

  const currentPatient = queue.find((a) => a.status === 'IN_CONSULTATION') || queue.find((a) => a.status === 'SENT_TO_DOCTOR');
  const waitingList = queue.filter((a) => a.status === 'WAITING' || a.status === 'CALLED');
  const nextPatient = waitingList[0] || null;
  const completedList = queue.filter((a) => a.status === 'COMPLETED');
  const notArrivedList = queue.filter((a) => a.status === 'NO_SHOW' || a.status === 'CANCELLED');

  return (
    <ClinicShell title="Live Patient Queue">
      <div className="space-y-6">
        {feedback && (
          <div
            className={`px-4 py-3 rounded-lg border text-sm flex items-center justify-between ${
              feedback.type === 'success'
                ? 'bg-[#ECFDF5] border-[#D1FAE5] text-[#2DA77A]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#E16B6B]'
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} className="text-xs underline ml-4">
              Dismiss
            </button>
          </div>
        )}

        {/* Queue Highlights */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Currently Attended</p>
            {currentPatient ? (
              <div className="mt-2 space-y-1">
                <div className="flex items-center gap-2">
                  <TokenChip token={currentPatient.tokenDisplay} />
                  <AppointmentStatusLabel status={currentPatient.status} />
                </div>
                <p className="text-sm font-semibold text-[#253247]">{currentPatient.patientName}</p>
              </div>
            ) : (
              <p className="text-sm text-[#8792A2] mt-2">Cabin currently idle</p>
            )}
          </div>

          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Next in Queue</p>
            {nextPatient ? (
              <div className="mt-2 space-y-1">
                <div className="flex items-center gap-2">
                  <TokenChip token={nextPatient.tokenDisplay} />
                  <span className="text-xs font-mono text-[#8792A2]">{nextPatient.timeSlot}</span>
                </div>
                <p className="text-sm font-semibold text-[#253247]">{nextPatient.patientName}</p>
              </div>
            ) : (
              <p className="text-sm text-[#8792A2] mt-2">No waiting patients</p>
            )}
          </div>

          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Waiting Patients</p>
            <p className="text-2xl font-semibold text-[#253247] tabular-nums mt-1">{waitingList.length}</p>
            <p className="text-xs text-[#8792A2] mt-1 tabular-nums">Not Arrived / Cancelled: {notArrivedList.length}</p>
          </div>

          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Completed Today</p>
            <p className="text-2xl font-semibold text-[#2DA77A] tabular-nums mt-1">{completedList.length}</p>
            <p className="text-xs text-[#8792A2] mt-1">Updates live in real time</p>
          </div>
        </div>

        {/* Ordered Token List */}
        <div className="bg-white border border-[#E9EEF4] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E9EEF4] flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#253247]">Queue in Token Order</h2>
            <span className="text-xs font-mono tabular-nums text-[#8792A2]">{today}</span>
          </div>

          <div className="divide-y divide-[#E9EEF4]">
            {loading ? (
              <p className="p-8 text-center text-sm text-[#8792A2]">Loading queue...</p>
            ) : queue.length === 0 ? (
              <p className="p-8 text-center text-sm text-[#8792A2]">No patients in today&apos;s queue yet.</p>
            ) : (
              queue.map((apt) => {
                const canSend = apt.status === 'WAITING' || apt.status === 'CALLED';
                const canModify = apt.status === 'WAITING' || apt.status === 'CALLED' || apt.status === 'SENT_TO_DOCTOR';
                return (
                  <div
                    key={apt.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F7F9FC]/60"
                  >
                    <div className="flex items-center gap-3 flex-wrap">
                      <TokenChip token={apt.tokenDisplay} />
                      <span className="font-medium text-sm text-[#253247]">{apt.patientName}</span>
                      <span className="text-xs font-mono tabular-nums text-[#8792A2]">{apt.timeSlot}</span>
                      <BookingSourceLabel source={apt.bookingSource} />
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <AppointmentStatusLabel status={apt.status} />
                      {canSend && (
                        <button
                          type="button"
                          disabled={busyId === apt.id}
                          onClick={() => handleSendToDoctor(apt)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#3978C5] text-white rounded-md hover:bg-[#2F66AA] transition-colors whitespace-nowrap disabled:opacity-50"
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
                          className="px-2.5 py-1.5 text-xs font-medium border border-[#E9EEF4] bg-white text-[#253247] rounded-md hover:bg-[#F7F9FC]"
                        >
                          Call
                        </button>
                      )}
                      {canModify && (
                        <>
                          <button
                            type="button"
                            disabled={busyId === apt.id}
                            onClick={() => setRescheduleApt(apt)}
                            title="Reschedule Appointment"
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#3978C5] hover:bg-[#EFF6FF] rounded-md"
                          >
                            <CalendarClock className="w-3.5 h-3.5" />
                            <span>Reschedule</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyId === apt.id}
                            onClick={() => handleStatusChange(apt, 'NO_SHOW')}
                            className="px-2 py-1.5 text-xs font-medium text-[#B45309] hover:bg-[#FFFBEB] rounded-md"
                          >
                            No Show
                          </button>
                          <button
                            type="button"
                            disabled={busyId === apt.id}
                            onClick={() => handleStatusChange(apt, 'CANCELLED')}
                            className="px-2 py-1.5 text-xs font-medium text-[#E16B6B] hover:bg-[#FEF2F2] rounded-md"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setDrawerPatientId(apt.patientId)}
                        title="View Basic Details"
                        className="p-1.5 text-[#8792A2] hover:text-[#3978C5] rounded-md hover:bg-[#F7F9FC]"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <PatientDetailsDrawer patientId={drawerPatientId} onClose={() => setDrawerPatientId(null)} />
      <RescheduleModal
        appointment={rescheduleApt}
        onClose={() => setRescheduleApt(null)}
        onRescheduled={(updated) => {
          setFeedback({
            type: 'success',
            text: `Rescheduled ${updated.patientName} to ${updated.date} at ${updated.timeSlot} (${updated.tokenDisplay}).`,
          });
          loadQueue();
        }}
      />
    </ClinicShell>
  );
}
