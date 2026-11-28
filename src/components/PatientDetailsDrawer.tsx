'use client';

import { useEffect, useState } from 'react';
import { Calendar, Download, FileText, Phone, MapPin, X } from 'lucide-react';
import { api, extractErrorMessage } from '../lib/api';
import { downloadPrescriptionPdf } from '../lib/pdf';
import { useAuth } from '../context/AuthContext';
import type { AppointmentRecord, ConsultationRecord, PatientBasic, PrescriptionRecord } from '../shared/types';
import { AppointmentStatusLabel, BookingSourceLabel, TokenChip } from './StatusBadge';

interface PatientDetailsDrawerProps {
  patientId: string | null;
  onClose: () => void;
  onStartConsultation?: (appointmentId: string) => void;
}

export function PatientDetailsDrawer({ patientId, onClose, onStartConsultation }: PatientDetailsDrawerProps) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [patient, setPatient] = useState<PatientBasic | null>(null);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [consultations, setConsultations] = useState<ConsultationRecord[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [tab, setTab] = useState<'appointments' | 'medical' | 'prescriptions'>('appointments');

  useEffect(() => {
    if (!patientId) return;
    setLoading(true);
    setError(null);
    setTab('appointments');
    api
      .get(`/patients/${patientId}`)
      .then((res) => {
        setPatient(res.data.patient);
        setAppointments(res.data.appointments || []);
        setConsultations(res.data.consultations || []);
        setPrescriptions(res.data.prescriptions || []);
      })
      .catch((err) => setError(extractErrorMessage(err, 'Failed to load patient profile')))
      .finally(() => setLoading(false));
  }, [patientId]);

  if (!patientId) return null;

  const isDoctor = user?.role === 'DOCTOR';

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#253247]/30 backdrop-blur-[1px] no-print">
      <div className="w-full max-w-2xl bg-white h-full border-l border-[#E9EEF4] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E9EEF4]">
          <div>
            <h2 className="text-lg font-semibold text-[#253247]">
              {patient ? patient.fullName : 'Patient Profile'}
            </h2>
            {patient && (
              <p className="text-xs text-[#8792A2] mt-0.5 font-mono tabular-nums">
                {patient.patientCode} · Registered {patient.registrationDate}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close patient profile"
            className="p-2 rounded-lg text-[#8792A2] hover:text-[#253247] hover:bg-[#F7F9FC] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading && <p className="text-sm text-[#8792A2]">Loading patient record...</p>}
          {error && (
            <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#E16B6B]">{error}</div>
          )}

          {!loading && patient && (
            <>
              {/* Basic Patient Details */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-[#E9EEF4]">
                <div>
                  <p className="text-xs text-[#8792A2]">Mobile</p>
                  <p className="text-sm font-medium text-[#253247] font-mono tabular-nums mt-0.5 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-[#8792A2]" />
                    {patient.mobile}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#8792A2]">Age / Gender</p>
                  <p className="text-sm font-medium text-[#253247] tabular-nums mt-0.5">
                    {patient.age} yrs · {patient.gender}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#8792A2]">Category</p>
                  <p className="text-sm font-medium text-[#253247] mt-0.5">{patient.category.replace(/_/g, ' ')}</p>
                </div>
                <div>
                  <p className="text-xs text-[#8792A2]">Total Visits</p>
                  <p className="text-sm font-semibold text-[#3978C5] tabular-nums mt-0.5">{patient.totalVisits}</p>
                </div>
                <div className="col-span-2 sm:col-span-4">
                  <p className="text-xs text-[#8792A2]">Address</p>
                  <p className="text-sm text-[#253247] mt-0.5 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#8792A2] shrink-0" />
                    {patient.address || 'Not provided'}
                  </p>
                </div>
              </div>

              {/* Tabs */}
              <div className="flex items-center gap-1 p-1 bg-[#F7F9FC] border border-[#E9EEF4] rounded-lg w-fit">
                <button
                  type="button"
                  onClick={() => setTab('appointments')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    tab === 'appointments' ? 'bg-white text-[#253247] border border-[#E9EEF4]' : 'text-[#8792A2] hover:text-[#253247]'
                  }`}
                >
                  Appointments ({appointments.length})
                </button>
                {isDoctor && (
                  <>
                    <button
                      type="button"
                      onClick={() => setTab('medical')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        tab === 'medical' ? 'bg-white text-[#253247] border border-[#E9EEF4]' : 'text-[#8792A2] hover:text-[#253247]'
                      }`}
                    >
                      Medical History ({consultations.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('prescriptions')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        tab === 'prescriptions' ? 'bg-white text-[#253247] border border-[#E9EEF4]' : 'text-[#8792A2] hover:text-[#253247]'
                      }`}
                    >
                      Prescriptions ({prescriptions.length})
                    </button>
                  </>
                )}
              </div>

              {tab === 'appointments' && (
                <div className="space-y-3">
                  {appointments.length === 0 ? (
                    <p className="text-sm text-[#8792A2] py-6 text-center">No appointments recorded for this patient yet.</p>
                  ) : (
                    appointments.map((apt) => (
                      <div
                        key={apt.id}
                        className="p-4 rounded-lg border border-[#E9EEF4] bg-white flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <TokenChip token={apt.tokenDisplay} />
                            <span className="text-sm font-medium text-[#253247] font-mono tabular-nums">
                              {apt.date} · {apt.timeSlot}
                            </span>
                            <BookingSourceLabel source={apt.bookingSource} />
                          </div>
                          <p className="text-xs text-[#8792A2]">
                            {apt.appointmentCode} · {apt.appointmentType.replace(/_/g, ' ')} · {apt.doctorName}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <AppointmentStatusLabel status={apt.status} />
                          {isDoctor &&
                            onStartConsultation &&
                            ['WAITING', 'CALLED', 'SENT_TO_DOCTOR', 'IN_CONSULTATION'].includes(apt.status) && (
                              <button
                                type="button"
                                onClick={() => onStartConsultation(apt.id)}
                                className="px-3 py-1.5 text-xs font-medium bg-[#3978C5] text-white rounded-md hover:bg-[#2F66AA] transition-colors whitespace-nowrap shrink-0"
                              >
                                Open Consultation
                              </button>
                            )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {isDoctor && tab === 'medical' && (
                <div className="space-y-4">
                  {consultations.length === 0 ? (
                    <p className="text-sm text-[#8792A2] py-6 text-center">No clinical consultations recorded yet.</p>
                  ) : (
                    consultations.map((con) => (
                      <div key={con.id} className="p-4 rounded-lg border border-[#E9EEF4] bg-white space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-mono tabular-nums text-[#8792A2] flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5" />
                            {con.date} · {con.doctorName}
                          </span>
                          <span className="text-xs font-medium text-[#2DA77A]">{con.status}</span>
                        </div>
                        <div>
                          <p className="text-xs font-medium text-[#8792A2]">Diagnosis</p>
                          <p className="text-sm font-semibold text-[#253247]">{con.diagnosis || '—'}</p>
                        </div>
                        {con.symptoms && (
                          <div>
                            <p className="text-xs font-medium text-[#8792A2]">Symptoms & Observations</p>
                            <p className="text-sm text-[#253247]">
                              {con.symptoms}
                              {con.observations ? ` · ${con.observations}` : ''}
                            </p>
                          </div>
                        )}
                        {con.treatmentPlan && (
                          <div>
                            <p className="text-xs font-medium text-[#8792A2]">Treatment Plan</p>
                            <p className="text-sm text-[#253247]">{con.treatmentPlan}</p>
                          </div>
                        )}
                        {con.doctorPrivateNotes && (
                          <div className="pt-2 border-t border-[#E9EEF4]">
                            <p className="text-xs font-medium text-[#8792A2]">Doctor Private Notes</p>
                            <p className="text-xs text-[#253247]">{con.doctorPrivateNotes}</p>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {isDoctor && tab === 'prescriptions' && (
                <div className="space-y-3">
                  {prescriptions.length === 0 ? (
                    <p className="text-sm text-[#8792A2] py-6 text-center">No prescriptions generated yet.</p>
                  ) : (
                    prescriptions.map((rx) => (
                      <div key={rx.id} className="p-4 rounded-lg border border-[#E9EEF4] bg-white space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-[#253247] flex items-center gap-1.5">
                              <FileText className="w-4 h-4 text-[#3978C5]" />
                              {rx.prescriptionCode}
                            </p>
                            <p className="text-xs text-[#8792A2] font-mono tabular-nums">
                              {rx.date} · {rx.diagnosis}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => downloadPrescriptionPdf(rx)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#F7F9FC] border border-[#E9EEF4] text-[#253247] rounded-md hover:bg-[#EFF4FA] transition-colors whitespace-nowrap shrink-0"
                          >
                            <Download className="w-3.5 h-3.5" />
                            PDF
                          </button>
                        </div>
                        <ul className="text-xs text-[#253247] space-y-1 pt-2 border-t border-[#E9EEF4]">
                          {rx.medicines.map((m, i) => (
                            <li key={i} className="font-mono tabular-nums">
                              {m.medicineName} — {m.dosage} · {m.frequency} · {m.duration}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
