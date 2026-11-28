'use client';

import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useNavigate } from '../../lib/next-navigation';
import { CheckCircle2, UserCheck } from 'lucide-react';
import { ClinicShell } from '../../components/ClinicShell';
import { api, extractErrorMessage } from '../../lib/api';
import type { AppointmentType, BookingSource, Gender, PatientBasic, PatientCategory } from '../../shared/types';

export function ReceptionRegisterPage() {
  const navigate = useNavigate();
  const searchParams = useSearchParams();
  const today = new Date().toISOString().slice(0, 10);

  const [mobile, setMobile] = useState('');
  const [existingPatient, setExistingPatient] = useState<PatientBasic | null>(null);
  const [useExisting, setUseExisting] = useState(false);

  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState<Gender>('MALE');
  const [address, setAddress] = useState('');
  const [category, setCategory] = useState<PatientCategory>('GENERAL');

  const [date, setDate] = useState(today);
  const [availableSlots, setAvailableSlots] = useState<string[]>([]);
  const [timeSlot, setTimeSlot] = useState('');
  const [appointmentType, setAppointmentType] = useState<AppointmentType>('NEW_CONSULTATION');
  const [bookingSource, setBookingSource] = useState<BookingSource>('WALK_IN');
  const [notes, setNotes] = useState('');

  const [slotsLoading, setSlotsLoading] = useState(false);
  const [sendToDoctorNow, setSendToDoctorNow] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{ tokenDisplay: string; appointmentCode: string; patientName: string; sentToDoctor?: boolean } | null>(
    null
  );

  useEffect(() => {
    const pid = searchParams.get('patientId');
    if (!pid) return;
    api
      .get<{ patient: PatientBasic }>(`/patients/${encodeURIComponent(pid)}`)
      .then((res) => {
        const p = res.data.patient;
        if (p) {
          setExistingPatient(p);
          setUseExisting(true);
          setMobile(p.mobile);
          setFullName(p.fullName);
          setAge(String(p.age));
          setGender(p.gender);
          setAddress(p.address);
          setCategory(p.category);
        }
      })
      .catch(() => undefined);
  }, [searchParams]);

  useEffect(() => {
    setSlotsLoading(true);
    api
      .get<{ availableSlots: string[] }>(`/appointments/slots?date=${date}`)
      .then((res) => {
        const list = res.data.availableSlots || [];
        setAvailableSlots(list);
        setTimeSlot((prev) => (list.includes(prev) ? prev : list[0] || ''));
      })
      .catch(() => setAvailableSlots([]))
      .finally(() => setSlotsLoading(false));
  }, [date]);

  const handleLookupMobile = async (val: string) => {
    setMobile(val);
    setExistingPatient(null);
    setUseExisting(false);
    const cleaned = val.trim();
    if (cleaned.length >= 7) {
      try {
        const res = await api.get<{ patient: PatientBasic | null }>(`/patients/lookup-mobile/${encodeURIComponent(cleaned)}`);
        if (res.data.patient) {
          setExistingPatient(res.data.patient);
        }
      } catch {
        // ignore lookup errors
      }
    }
  };

  const handleSelectExisting = () => {
    if (!existingPatient) return;
    setUseExisting(true);
    setFullName(existingPatient.fullName);
    setAge(String(existingPatient.age));
    setGender(existingPatient.gender);
    setAddress(existingPatient.address);
    setCategory(existingPatient.category);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessInfo(null);
    if (!timeSlot) {
      setError('Please select an available time slot');
      return;
    }

    setSubmitting(true);
    try {
      const payload =
        useExisting && existingPatient
          ? {
              patientId: existingPatient.id,
              date,
              timeSlot,
              bookingSource,
              appointmentType,
              notes,
            }
          : {
              newPatient: {
                fullName,
                mobile,
                age: Number(age),
                gender,
                address,
                category,
              },
              date,
              timeSlot,
              bookingSource,
              appointmentType,
              notes,
            };

      const res = await api.post('/appointments', payload);
      const apt = res.data.appointment;
      let sentNow = false;
      if (sendToDoctorNow && apt?.id) {
        try {
          await api.post(`/appointments/${apt.id}/send-to-doctor`);
          sentNow = true;
        } catch {
          // appointment is still created cleanly
        }
      }
      setSuccessInfo({
        tokenDisplay: apt.tokenDisplay,
        appointmentCode: apt.appointmentCode,
        patientName: apt.patientName,
        sentToDoctor: sentNow,
      });

      // Reset form & refresh slots
      setMobile('');
      setFullName('');
      setAge('');
      setAddress('');
      setNotes('');
      setSendToDoctorNow(false);
      setExistingPatient(null);
      setUseExisting(false);

      const slotsRes = await api.get<{ availableSlots: string[] }>(`/appointments/slots?date=${date}`);
      const list = slotsRes.data.availableSlots || [];
      setAvailableSlots(list);
      setTimeSlot(list[0] || '');
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to register appointment'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ClinicShell title="Quick Patient Registration & Booking">
      <div className="max-w-3xl space-y-6">
        {successInfo && (
          <div className="p-4 rounded-xl bg-[#ECFDF5] border border-[#D1FAE5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#2DA77A] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-[#253247]">
                  Registered {successInfo.patientName} · Token {successInfo.tokenDisplay}
                </p>
                <p className="text-xs text-[#526075] font-mono tabular-nums mt-0.5">
                  Appointment ID: {successInfo.appointmentCode} ·{' '}
                  {successInfo.sentToDoctor ? 'Sent directly to Doctor screen.' : 'Added to live queue & Doctor notified.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/reception/queue')}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-[#D1FAE5] text-[#2DA77A] rounded-lg hover:bg-[#F7F9FC] whitespace-nowrap shrink-0"
            >
              View Live Queue
            </button>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#E16B6B]">{error}</div>
        )}

        <form onSubmit={handleSubmit} className="bg-white border border-[#E9EEF4] rounded-xl p-6 space-y-6">
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-[#253247]">1. Patient Information</h2>

            <div>
              <label className="block text-xs font-medium text-[#526075] mb-1">Mobile Number</label>
              <input
                type="tel"
                required
                placeholder="+91 98250 12345"
                value={mobile}
                onChange={(e) => handleLookupMobile(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg font-mono focus:outline-none focus:border-[#3978C5]"
              />
            </div>

            {existingPatient && !useExisting && (
              <div className="p-3.5 rounded-lg bg-[#EFF6FF] border border-[#DBEAFE] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs">
                  <p className="font-semibold text-[#253247]">
                    Existing Patient Found: {existingPatient.fullName} ({existingPatient.patientCode})
                  </p>
                  <p className="text-[#526075] mt-0.5">
                    {existingPatient.age} yrs · {existingPatient.gender} · Visits: {existingPatient.totalVisits}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSelectExisting}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#3978C5] text-white rounded-lg hover:bg-[#2F66AA] whitespace-nowrap shrink-0"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Use Existing Patient
                </button>
              </div>
            )}

            {useExisting && existingPatient && (
              <div className="p-3 rounded-lg bg-[#ECFDF5] border border-[#D1FAE5] flex items-center justify-between text-xs">
                <span className="font-medium text-[#2DA77A]">
                  Booking for existing patient {existingPatient.fullName} ({existingPatient.patientCode})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setUseExisting(false);
                    setFullName('');
                    setAge('');
                    setAddress('');
                  }}
                  className="text-[#526075] underline"
                >
                  Clear
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  disabled={useExisting}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg disabled:bg-[#F7F9FC] focus:outline-none focus:border-[#3978C5]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Age</label>
                  <input
                    type="number"
                    min={0}
                    max={130}
                    required
                    disabled={useExisting}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg tabular-nums disabled:bg-[#F7F9FC] focus:outline-none focus:border-[#3978C5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Gender</label>
                  <select
                    disabled={useExisting}
                    value={gender}
                    onChange={(e) => setGender(e.target.value as Gender)}
                    className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg bg-white disabled:bg-[#F7F9FC] focus:outline-none focus:border-[#3978C5]"
                  >
                    <option value="MALE">Male</option>
                    <option value="FEMALE">Female</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#526075] mb-1">Address</label>
                <input
                  type="text"
                  disabled={useExisting}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg disabled:bg-[#F7F9FC] focus:outline-none focus:border-[#3978C5]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Category</label>
                <select
                  disabled={useExisting}
                  value={category}
                  onChange={(e) => setCategory(e.target.value as PatientCategory)}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg bg-white disabled:bg-[#F7F9FC] focus:outline-none focus:border-[#3978C5]"
                >
                  <option value="GENERAL">General</option>
                  <option value="REGULAR">Regular</option>
                  <option value="SENIOR_CITIZEN">Senior Citizen</option>
                  <option value="PEDIATRIC">Pediatric</option>
                  <option value="PRIORITY">Priority</option>
                </select>
              </div>
            </div>
          </div>

          <div className="pt-5 border-t border-[#E9EEF4] space-y-4">
            <h2 className="text-base font-semibold text-[#253247]">2. Appointment Slot & Queue Assignment</h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Appointment Date</label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg font-mono focus:outline-none focus:border-[#3978C5]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Appointment Type</label>
                <select
                  value={appointmentType}
                  onChange={(e) => setAppointmentType(e.target.value as AppointmentType)}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg bg-white focus:outline-none focus:border-[#3978C5]"
                >
                  <option value="NEW_CONSULTATION">New Consultation</option>
                  <option value="FOLLOW_UP">Follow-up</option>
                  <option value="CHECKUP">Routine Checkup</option>
                  <option value="EMERGENCY">Emergency</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Booking Source</label>
                <select
                  value={bookingSource}
                  onChange={(e) => setBookingSource(e.target.value as BookingSource)}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg bg-white focus:outline-none focus:border-[#3978C5]"
                >
                  <option value="WALK_IN">Walk-in</option>
                  <option value="RECEPTIONIST">Receptionist Created</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#526075] mb-2">
                Available Time Slots ({slotsLoading ? 'Loading...' : `${availableSlots.length} open`})
              </label>
              {availableSlots.length === 0 ? (
                <p className="text-xs text-[#E16B6B]">No open slots available for this date (clinic may be closed or full).</p>
              ) : (
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-48 overflow-y-auto p-1">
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

            <div>
              <label className="block text-xs font-medium text-[#526075] mb-1">Reception Notes (Optional)</label>
              <input
                type="text"
                placeholder="Reason for visit or arrival note"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
              />
            </div>

            {date === today && (
              <label className="flex items-center gap-2.5 text-xs text-[#253247] pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={sendToDoctorNow}
                  onChange={(e) => setSendToDoctorNow(e.target.checked)}
                  className="w-4 h-4 rounded border-[#E9EEF4] text-[#3978C5]"
                />
                <span>Patient has arrived — immediately Send to Doctor console after booking</span>
              </label>
            )}
          </div>

          <div className="pt-4 border-t border-[#E9EEF4] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => navigate('/reception')}
              className="px-4 py-2 text-sm font-medium text-[#526075] bg-white border border-[#E9EEF4] rounded-lg hover:bg-[#F7F9FC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !timeSlot}
              className="px-5 py-2 text-sm font-medium bg-[#3978C5] text-white rounded-lg hover:bg-[#2F66AA] transition-colors disabled:opacity-50"
            >
              {submitting ? 'Registering...' : 'Confirm Booking & Assign Token'}
            </button>
          </div>
        </form>
      </div>
    </ClinicShell>
  );
}
