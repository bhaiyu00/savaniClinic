'use client';

import React, { useEffect, useState } from 'react';
import { CalendarClock, X } from 'lucide-react';
import { api, extractErrorMessage } from '../lib/api';
import type { AppointmentRecord } from '../shared/types';
import { TokenChip } from './StatusBadge';

interface RescheduleModalProps {
  appointment: AppointmentRecord | null;
  onClose: () => void;
  onRescheduled: (updated: AppointmentRecord) => void;
}

export function RescheduleModal({ appointment, onClose, onRescheduled }: RescheduleModalProps) {
  const [date, setDate] = useState('');
  const [availableSlots, setAvailableSlots] = useState<string[]>([]);
  const [timeSlot, setTimeSlot] = useState('');
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!appointment) return;
    setDate(appointment.date);
    setTimeSlot('');
    setError(null);
  }, [appointment]);

  useEffect(() => {
    if (!appointment || !date) return;
    setSlotsLoading(true);
    setError(null);
    api
      .get<{ availableSlots: string[] }>(`/appointments/slots?date=${date}`)
      .then((res) => {
        const list = res.data.availableSlots || [];
        setAvailableSlots(list);
        setTimeSlot((prev) => (list.includes(prev) ? prev : list[0] || ''));
      })
      .catch((err) => {
        setAvailableSlots([]);
        setError(extractErrorMessage(err, 'Failed to load open slots'));
      })
      .finally(() => setSlotsLoading(false));
  }, [appointment, date]);

  if (!appointment) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!timeSlot) {
      setError('Please select an available time slot');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.patch<{ appointment: AppointmentRecord }>(`/appointments/${appointment.id}/reschedule`, {
        date,
        timeSlot,
      });
      onRescheduled(res.data.appointment);
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not reschedule appointment'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#253247]/30 no-print">
      <div className="w-full max-w-md bg-white border border-[#E9EEF4] rounded-xl overflow-hidden shadow-lg">
        <div className="px-5 py-4 border-b border-[#E9EEF4] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-[#3978C5]" />
            <h3 className="text-base font-semibold text-[#253247]">Reschedule Appointment</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-[#8792A2] hover:text-[#253247]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="p-3 rounded-lg bg-[#F7F9FC] border border-[#E9EEF4] flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-[#253247]">{appointment.patientName}</p>
              <p className="text-xs font-mono text-[#8792A2]">
                Current: {appointment.date} · {appointment.timeSlot}
              </p>
            </div>
            <TokenChip token={appointment.tokenDisplay} />
          </div>

          {error && (
            <div className="p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#E16B6B]">{error}</div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#526075] mb-1">New Appointment Date</label>
            <input
              type="date"
              required
              min={new Date().toISOString().slice(0, 10)}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg font-mono focus:outline-none focus:border-[#3978C5]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#526075] mb-2">
              Open Time Slots ({slotsLoading ? 'Loading...' : `${availableSlots.length} available`})
            </label>
            {slotsLoading ? (
              <p className="text-xs text-[#8792A2]">Checking schedule availability...</p>
            ) : availableSlots.length === 0 ? (
              <p className="text-xs text-[#E16B6B]">No open slots available on {date}.</p>
            ) : (
              <div className="grid grid-cols-4 gap-2 max-h-44 overflow-y-auto p-0.5">
                {availableSlots.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setTimeSlot(slot)}
                    className={`py-2 px-2 text-xs font-mono tabular-nums rounded-lg border transition-colors ${
                      timeSlot === slot
                        ? 'bg-[#3978C5] text-white border-[#3978C5]'
                        : 'bg-white text-[#253247] border-[#E9EEF4] hover:bg-[#F7F9FC]'
                    }`}
                  >
                    {slot}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[#E9EEF4] flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium border border-[#E9EEF4] rounded-lg text-[#526075] hover:bg-[#F7F9FC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !timeSlot}
              className="px-4 py-2 text-xs font-medium bg-[#3978C5] text-white rounded-lg hover:bg-[#2F66AA] disabled:opacity-50"
            >
              {submitting ? 'Rescheduling...' : 'Confirm Reschedule'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
