'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useNavigate } from '../../lib/next-navigation';
import { CheckCircle2, Download, Plus, Printer, Trash2 } from 'lucide-react';
import { ClinicShell } from '../../components/ClinicShell';
import { AppointmentStatusLabel, TokenChip } from '../../components/StatusBadge';
import { api, extractErrorMessage } from '../../lib/api';
import { downloadPrescriptionPdf } from '../../lib/pdf';
import type {
  AppointmentRecord,
  ClinicSettingsRecord,
  ConsultationRecord,
  MedicineRecord,
  PatientBasic,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  PrescribedMedicine,
  PrescriptionRecord,
} from '../../shared/types';

export function ConsultationWorkspace() {
  const { appointmentId } = useParams<{ appointmentId: string }>();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [appointment, setAppointment] = useState<AppointmentRecord | null>(null);
  const [patient, setPatient] = useState<PatientBasic | null>(null);
  const [prevConsultations, setPrevConsultations] = useState<ConsultationRecord[]>([]);
  const [prevPrescriptions, setPrevPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [inventoryMeds, setInventoryMeds] = useState<MedicineRecord[]>([]);
  const [clinicSettings, setClinicSettings] = useState<ClinicSettingsRecord | undefined>(undefined);

  const [symptoms, setSymptoms] = useState('');
  const [observations, setObservations] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [treatmentPlan, setTreatmentPlan] = useState('');
  const [medicines, setMedicines] = useState<PrescribedMedicine[]>([]);
  const [followUpDate, setFollowUpDate] = useState('');
  const [doctorPrivateNotes, setDoctorPrivateNotes] = useState('');
  const [consultationFee, setConsultationFee] = useState('500');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('PAID');

  const [generatedRx, setGeneratedRx] = useState<PrescriptionRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadWorkspace = useCallback(async () => {
    if (!appointmentId) return;
    setLoading(true);
    try {
      const [wsRes, medsRes] = await Promise.all([
        api.get(`/consultations/appointment/${appointmentId}`),
        api.get<{ medicines: MedicineRecord[] }>('/pharmacy/medicines').catch(() => ({ data: { medicines: [] } })),
      ]);

      const d = wsRes.data;
      setAppointment(d.appointment);
      setPatient(d.patient);
      setPrevConsultations(d.previousConsultations || []);
      setPrevPrescriptions(d.previousPrescriptions || []);
      setInventoryMeds(medsRes.data.medicines || []);
      if (d.clinicSettings) setClinicSettings(d.clinicSettings);

      if (d.payment) {
        const pay: PaymentRecord = d.payment;
        setPaymentMethod(pay.method);
        if (pay.status === 'PAID' || pay.status === 'PENDING') {
          setPaymentStatus(pay.status);
        }
      }

      if (d.consultation) {
        const c: ConsultationRecord = d.consultation;
        setSymptoms(c.symptoms);
        setObservations(c.observations);
        setDiagnosis(c.diagnosis);
        setTreatmentPlan(c.treatmentPlan);
        setMedicines(c.medicines || []);
        setFollowUpDate(c.followUpDate || '');
        setDoctorPrivateNotes(c.doctorPrivateNotes);
        setConsultationFee(String(c.consultationFee ?? d.defaultConsultationFee ?? 500));

        const matchingRx = (d.previousPrescriptions || []).find((rx: PrescriptionRecord) => rx.consultationId === c.id);
        if (matchingRx) setGeneratedRx(matchingRx);
      } else {
        setConsultationFee(String(d.defaultConsultationFee ?? 500));
      }
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Failed to load consultation workspace') });
    } finally {
      setLoading(false);
    }
  }, [appointmentId]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const addMedicineRow = () => {
    setMedicines((prev) => [
      ...prev,
      { medicineName: '', dosage: '1 tab', frequency: '1-0-1 (After Food)', duration: '5 days', instructions: '' },
    ]);
  };

  const updateMedRow = (idx: number, patch: Partial<PrescribedMedicine>) => {
    setMedicines((prev) => prev.map((m, i) => (i === idx ? { ...m, ...patch } : m)));
  };

  const removeMedRow = (idx: number) => {
    setMedicines((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = async (status: 'DRAFT' | 'COMPLETED') => {
    if (!appointment || !patient) return;
    if (status === 'COMPLETED' && !diagnosis.trim()) {
      setFeedback({ type: 'error', text: 'Please enter a diagnosis before completing the consultation.' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const cleanMeds = medicines.filter((m) => m.medicineName.trim().length > 0);
      const res = await api.post('/consultations', {
        appointmentId: appointment.id,
        patientId: patient.id,
        symptoms,
        observations,
        diagnosis,
        treatmentPlan,
        medicines: cleanMeds,
        followUpDate: followUpDate || undefined,
        doctorPrivateNotes,
        consultationFee: Number(consultationFee) || 0,
        status,
        paymentMethod,
        paymentStatus,
      });

      setAppointment(res.data.appointment);
      if (res.data.prescription) {
        setGeneratedRx(res.data.prescription);
      }

      setFeedback({
        type: 'success',
        text:
          status === 'COMPLETED'
            ? 'Consultation completed, digital prescription generated, and Receptionist notified.'
            : 'Consultation draft saved.',
      });
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Failed to save consultation') });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <ClinicShell title="Consultation Workspace">
        <p className="text-sm text-[#8792A2]">Loading consultation workspace...</p>
      </ClinicShell>
    );
  }

  if (!appointment || !patient) {
    return (
      <ClinicShell title="Consultation Workspace">
        <div className="bg-white border border-[#E9EEF4] rounded-xl p-6 space-y-3">
          <p className="text-sm text-[#E16B6B]">Appointment not found.</p>
          <button
            type="button"
            onClick={() => navigate('/doctor/queue')}
            className="px-4 py-2 text-xs font-medium bg-[#3978C5] text-white rounded-lg"
          >
            Back to Queue
          </button>
        </div>
      </ClinicShell>
    );
  }

  return (
    <ClinicShell title={`Consultation · ${patient.fullName}`}>
      <div className="space-y-6 no-print">
        {feedback && (
          <div
            className={`px-4 py-3 rounded-lg border text-sm flex flex-wrap items-center justify-between gap-3 ${
              feedback.type === 'success'
                ? 'bg-[#ECFDF5] border-[#D1FAE5] text-[#2DA77A]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#E16B6B]'
            }`}
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {feedback.text}
            </span>
            {generatedRx && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadPrescriptionPdf(generatedRx, clinicSettings)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#D1FAE5] text-[#2DA77A] rounded-md"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Rx PDF
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#D1FAE5] text-[#253247] rounded-md"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
          {/* Left Column: Patient Info & Chronological Medical History */}
          <div className="space-y-5">
            <div className="bg-white border border-[#E9EEF4] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <TokenChip token={appointment.tokenDisplay} />
                <AppointmentStatusLabel status={appointment.status} />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-[#253247]">{patient.fullName}</h2>
                <p className="text-xs font-mono tabular-nums text-[#8792A2]">
                  {patient.patientCode} · {patient.age} yrs · {patient.gender} · {patient.mobile}
                </p>
              </div>
              <div className="pt-2 border-t border-[#E9EEF4] text-xs text-[#526075] space-y-1">
                <p>Appointment: {appointment.date} at {appointment.timeSlot}</p>
                <p>Type: {appointment.appointmentType.replace(/_/g, ' ')} · Total Visits: {patient.totalVisits}</p>
                {appointment.notes && <p>Note: {appointment.notes}</p>}
              </div>
            </div>

            <div className="bg-white border border-[#E9EEF4] rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#253247]">Previous Medical History ({prevConsultations.length})</h3>
              {prevConsultations.length === 0 ? (
                <p className="text-xs text-[#8792A2]">No prior consultations recorded.</p>
              ) : (
                <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                  {prevConsultations.map((c) => (
                    <div key={c.id} className="pb-3 border-b border-[#E9EEF4] last:border-b-0 space-y-1">
                      <p className="text-xs font-mono tabular-nums text-[#8792A2]">{c.date}</p>
                      <p className="text-xs font-semibold text-[#253247]">{c.diagnosis || 'Consultation'}</p>
                      {c.symptoms && <p className="text-xs text-[#526075]">Symptoms: {c.symptoms}</p>}
                      {c.treatmentPlan && <p className="text-xs text-[#526075]">Plan: {c.treatmentPlan}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E9EEF4] rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#253247]">Previous Prescriptions ({prevPrescriptions.length})</h3>
              {prevPrescriptions.length === 0 ? (
                <p className="text-xs text-[#8792A2]">No prior prescriptions.</p>
              ) : (
                <div className="space-y-2.5 max-h-60 overflow-y-auto">
                  {prevPrescriptions.map((rx) => (
                    <div key={rx.id} className="pb-2.5 border-b border-[#E9EEF4] last:border-b-0 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-mono font-semibold text-[#3978C5]">{rx.prescriptionCode}</p>
                        <p className="text-xs text-[#526075]">{rx.date} · {rx.diagnosis}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => downloadPrescriptionPdf(rx, clinicSettings)}
                        className="p-1.5 text-[#8792A2] hover:text-[#253247] border border-[#E9EEF4] rounded-md"
                        title="Download PDF"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right 2 Columns: Clinical Notes, Diagnosis & Prescription Builder */}
          <div className="xl:col-span-2 bg-white border border-[#E9EEF4] rounded-xl p-6 space-y-5">
            <h2 className="text-base font-semibold text-[#253247]">Clinical Examination &amp; Prescription</h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Current Symptoms</label>
                <textarea
                  rows={3}
                  value={symptoms}
                  onChange={(e) => setSymptoms(e.target.value)}
                  placeholder="Fever for 2 days, mild headache..."
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Doctor&apos;s Observations / Vitals</label>
                <textarea
                  rows={3}
                  value={observations}
                  onChange={(e) => setObservations(e.target.value)}
                  placeholder="BP 120/80, Temp 99.4°F, SpO2 98%..."
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Diagnosis</label>
                <input
                  type="text"
                  value={diagnosis}
                  onChange={(e) => setDiagnosis(e.target.value)}
                  placeholder="Primary clinical diagnosis"
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Follow-up Date (Optional)</label>
                <input
                  type="date"
                  value={followUpDate}
                  onChange={(e) => setFollowUpDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg font-mono focus:outline-none focus:border-[#3978C5]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#526075] mb-1">Treatment Plan &amp; Advice</label>
              <textarea
                rows={2}
                value={treatmentPlan}
                onChange={(e) => setTreatmentPlan(e.target.value)}
                placeholder="Hydration, rest, dietary guidance..."
                className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
              />
            </div>

            {/* Prescribed Medicines */}
            <div className="pt-3 border-t border-[#E9EEF4] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#253247]">Medicines Prescribed</h3>
                <button
                  type="button"
                  onClick={addMedicineRow}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-[#F7F9FC] border border-[#E9EEF4] text-[#253247] rounded-lg hover:bg-[#EFF4FA]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Medicine</span>
                </button>
              </div>

              {medicines.length === 0 ? (
                <p className="text-xs text-[#8792A2]">No medicines added yet. Click &ldquo;Add Medicine&rdquo; to prescribe.</p>
              ) : (
                <div className="space-y-3">
                  {medicines.map((med, idx) => (
                    <div key={idx} className="p-3 rounded-lg border border-[#E9EEF4] bg-[#F7F9FC]/60 space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <div className="sm:col-span-2">
                          <input
                            type="text"
                            list={`med-list-${idx}`}
                            placeholder="Medicine name"
                            value={med.medicineName}
                            onChange={(e) => {
                              const match = inventoryMeds.find((im) => im.name === e.target.value);
                              updateMedRow(idx, { medicineName: e.target.value, medicineId: match?.id });
                            }}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#E9EEF4] rounded-md"
                          />
                          <datalist id={`med-list-${idx}`}>
                            {inventoryMeds.map((im) => (
                              <option key={im.id} value={im.name} />
                            ))}
                          </datalist>
                        </div>
                        <input
                          type="text"
                          placeholder="Dosage (e.g. 500mg)"
                          value={med.dosage}
                          onChange={(e) => updateMedRow(idx, { dosage: e.target.value })}
                          className="px-2.5 py-1.5 text-xs bg-white border border-[#E9EEF4] rounded-md"
                        />
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            placeholder="Duration (e.g. 5 days)"
                            value={med.duration}
                            onChange={(e) => updateMedRow(idx, { duration: e.target.value })}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#E9EEF4] rounded-md"
                          />
                          <button
                            type="button"
                            onClick={() => removeMedRow(idx)}
                            className="p-1.5 text-[#E16B6B] hover:bg-[#FEF2F2] rounded-md"
                            aria-label="Remove medicine"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          placeholder="Frequency (e.g. 1-0-1)"
                          value={med.frequency}
                          onChange={(e) => updateMedRow(idx, { frequency: e.target.value })}
                          className="px-2.5 py-1.5 text-xs bg-white border border-[#E9EEF4] rounded-md"
                        />
                        <input
                          type="text"
                          placeholder="Instructions (e.g. After meals)"
                          value={med.instructions || ''}
                          onChange={(e) => updateMedRow(idx, { instructions: e.target.value })}
                          className="px-2.5 py-1.5 text-xs bg-white border border-[#E9EEF4] rounded-md"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#526075] mb-1">Doctor&apos;s Private Notes (Never visible to Reception)</label>
              <textarea
                rows={2}
                value={doctorPrivateNotes}
                onChange={(e) => setDoctorPrivateNotes(e.target.value)}
                placeholder="Confidential clinical notes..."
                className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#E9EEF4]">
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Consultation Fee (INR)</label>
                <input
                  type="number"
                  min={0}
                  value={consultationFee}
                  onChange={(e) => setConsultationFee(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg bg-white"
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">Card</option>
                  <option value="NET_BANKING">Net Banking</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Payment Status</label>
                <select
                  value={paymentStatus}
                  onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg bg-white"
                >
                  <option value="PAID">Paid</option>
                  <option value="PENDING">Pending</option>
                </select>
              </div>
            </div>

            <div className="pt-4 border-t border-[#E9EEF4] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => navigate('/doctor/queue')}
                className="px-4 py-2 text-xs font-medium border border-[#E9EEF4] rounded-lg text-[#526075] hover:bg-[#F7F9FC]"
              >
                Back to Queue
              </button>

              <div className="flex flex-wrap items-center gap-2.5">
                {generatedRx && (
                  <>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E9EEF4] rounded-lg hover:bg-[#F7F9FC]"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print Rx
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadPrescriptionPdf(generatedRx, clinicSettings)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E9EEF4] rounded-lg hover:bg-[#F7F9FC]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download PDF
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave('DRAFT')}
                  className="px-4 py-2 text-xs font-medium bg-white border border-[#E9EEF4] text-[#253247] rounded-lg hover:bg-[#F7F9FC]"
                >
                  Save as Draft
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave('COMPLETED')}
                  className="px-5 py-2 text-xs font-medium bg-[#2DA77A] text-white rounded-lg hover:bg-[#248F68] transition-colors disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Complete Consultation & Generate Rx'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Print-Only Prescription Sheet */}
      {generatedRx && (
        <div className="print-only p-8 bg-white text-[#253247] space-y-6">
          <div className="flex items-start justify-between border-b-2 border-[#3978C5] pb-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#3978C5]">
                {clinicSettings?.clinicName || 'Savani Clinic'}
              </h1>
              <p className="text-xs text-[#526075] mt-0.5">
                {clinicSettings?.clinicAddress || '204 Health Arcade, CG Road, Ahmedabad'} ·{' '}
                {clinicSettings?.clinicPhone || '+91 98250 11223'}
              </p>
              <p className="text-sm font-semibold text-[#253247] mt-2">
                {generatedRx.doctorName} · {generatedRx.doctorQualification || 'MBBS, MD'}
              </p>
              {generatedRx.doctorRegistrationNumber && (
                <p className="text-xs font-mono text-[#8792A2]">Reg. No: {generatedRx.doctorRegistrationNumber}</p>
              )}
            </div>
            <div className="text-right text-xs font-mono">
              <p className="font-bold text-sm">{generatedRx.prescriptionCode}</p>
              <p className="mt-1">Date: {generatedRx.date}</p>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-4 text-xs border-b border-[#E9EEF4] pb-4">
            <div>
              <p className="text-[#8792A2]">Patient Name</p>
              <p className="font-semibold text-sm">{generatedRx.patientName}</p>
            </div>
            <div>
              <p className="text-[#8792A2]">Patient ID</p>
              <p className="font-mono font-medium">{generatedRx.patientCode}</p>
            </div>
            <div>
              <p className="text-[#8792A2]">Age / Gender</p>
              <p>
                {generatedRx.patientAge}Y / {generatedRx.patientGender}
              </p>
            </div>
            <div>
              <p className="text-[#8792A2]">Mobile</p>
              <p className="font-mono">{generatedRx.patientMobile}</p>
            </div>
          </div>

          <div>
            <p className="text-xs uppercase tracking-wider text-[#8792A2]">Diagnosis</p>
            <p className="text-base font-semibold mt-1">{generatedRx.diagnosis}</p>
          </div>

          <div>
            <p className="text-sm font-bold text-[#3978C5] mb-2">Rx — Prescribed Medicines</p>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#253247]/20 text-[#526075]">
                  <th className="py-2 pr-3">#</th>
                  <th className="py-2 pr-3">Medicine</th>
                  <th className="py-2 pr-3">Dosage</th>
                  <th className="py-2 pr-3">Frequency</th>
                  <th className="py-2 pr-3">Duration</th>
                  <th className="py-2">Instructions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EEF4]">
                {generatedRx.medicines.map((m, i) => (
                  <tr key={i}>
                    <td className="py-2 pr-3 font-mono">{i + 1}</td>
                    <td className="py-2 pr-3 font-semibold">{m.medicineName}</td>
                    <td className="py-2 pr-3 font-mono">{m.dosage}</td>
                    <td className="py-2 pr-3 font-mono">{m.frequency}</td>
                    <td className="py-2 pr-3 font-mono">{m.duration}</td>
                    <td className="py-2 text-[#526075]">{m.instructions || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {generatedRx.treatmentPlan && (
            <div>
              <p className="text-xs uppercase tracking-wider text-[#8792A2]">Advice / Treatment Plan</p>
              <p className="text-sm mt-1">{generatedRx.treatmentPlan}</p>
            </div>
          )}

          {generatedRx.followUpDate && (
            <p className="text-xs font-semibold text-[#2DA77A]">Follow-up Date: {generatedRx.followUpDate}</p>
          )}

          <div className="pt-10 border-t border-[#E9EEF4] flex items-center justify-between text-xs text-[#8792A2]">
            <span>Authorized Digital Prescription · {clinicSettings?.clinicName || 'Savani Clinic'}</span>
            <span className="font-semibold text-[#253247]">{generatedRx.doctorName}</span>
          </div>
        </div>
      )}
    </ClinicShell>
  );
}
