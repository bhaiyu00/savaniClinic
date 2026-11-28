'use client';

import { useCallback, useEffect, useState } from 'react';
import { Download, Eye, Printer, Search, X } from 'lucide-react';
import { ClinicShell } from '../../components/ClinicShell';
import { useRealtime } from '../../context/RealtimeContext';
import { api, extractErrorMessage } from '../../lib/api';
import { downloadPrescriptionPdf } from '../../lib/pdf';
import type { ClinicSettingsRecord, PrescriptionRecord } from '../../shared/types';

export function PrescriptionsPage() {
  const { subscribe } = useRealtime();
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [clinicSettings, setClinicSettings] = useState<ClinicSettingsRecord | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [previewRx, setPreviewRx] = useState<PrescriptionRecord | null>(null);

  const loadPrescriptions = useCallback(async () => {
    try {
      const res = await api.get<{ prescriptions: PrescriptionRecord[]; clinicSettings?: ClinicSettingsRecord }>(
        `/prescriptions?search=${encodeURIComponent(search)}`
      );
      setPrescriptions(res.data.prescriptions || []);
      if (res.data.clinicSettings) setClinicSettings(res.data.clinicSettings);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load prescriptions'));
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadPrescriptions();
    return subscribe('consultation_completed', loadPrescriptions);
  }, [loadPrescriptions, subscribe]);

  return (
    <ClinicShell title="Digital Prescriptions">
      <div className="space-y-4 no-print">
        {error && <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#E16B6B]">{error}</div>}

        <div className="bg-white border border-[#E9EEF4] rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#E9EEF4] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#253247]">Prescription Archive</h2>
              <p className="text-xs text-[#8792A2]">View, reprint, or export PDF prescriptions</p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-[#8792A2] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search Rx code, patient, diagnosis..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E9EEF4] bg-[#F7F9FC] text-[11px] font-semibold text-[#8792A2] uppercase tracking-wider">
                  <th className="py-3 px-4">Rx Code</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Diagnosis</th>
                  <th className="py-3 px-4">Medicines</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EEF4] text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-[#8792A2]">
                      Loading prescriptions...
                    </td>
                  </tr>
                ) : prescriptions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-[#8792A2]">
                      No digital prescriptions generated yet.
                    </td>
                  </tr>
                ) : (
                  prescriptions.map((rx) => (
                    <tr key={rx.id} className="hover:bg-[#F7F9FC]/70">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs font-semibold text-[#3978C5]">
                        {rx.prescriptionCode}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs">{rx.date}</td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#253247]">{rx.patientName}</div>
                        <div className="text-xs font-mono text-[#8792A2]">{rx.patientCode}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#253247]">{rx.diagnosis}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#526075]">
                        {rx.medicines.length} item{rx.medicines.length === 1 ? '' : 's'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewRx(rx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#E9EEF4] rounded-md hover:bg-[#F7F9FC]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadPrescriptionPdf(rx, clinicSettings)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#3978C5] text-white rounded-md hover:bg-[#2F66AA]"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>PDF</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Printable Prescription Preview Modal */}
      {previewRx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#253247]/30 print-modal-root">
          <div className="w-full max-w-2xl bg-white border border-[#E9EEF4] rounded-xl overflow-hidden max-h-[90vh] flex flex-col print-modal-card">
            <div className="px-6 py-4 border-b border-[#E9EEF4] flex items-center justify-between no-print">
              <span className="text-sm font-semibold text-[#253247]">Prescription Preview · {previewRx.prescriptionCode}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#E9EEF4] rounded-lg hover:bg-[#F7F9FC]"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
                <button
                  type="button"
                  onClick={() => downloadPrescriptionPdf(previewRx, clinicSettings)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#3978C5] text-white rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF
                </button>
                <button type="button" onClick={() => setPreviewRx(null)} className="p-1.5 text-[#8792A2]">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              <div className="flex items-start justify-between border-b border-[#E9EEF4] pb-4">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#3978C5]">
                    {clinicSettings?.clinicName || 'Savani Clinic'}
                  </h3>
                  {clinicSettings?.clinicAddress && (
                    <p className="text-[11px] text-[#8792A2]">
                      {clinicSettings.clinicAddress} · {clinicSettings.clinicPhone}
                    </p>
                  )}
                  <p className="text-xs text-[#526075] mt-1">
                    {previewRx.doctorName} · {previewRx.doctorQualification || 'MBBS, MD'}
                  </p>
                  {previewRx.doctorRegistrationNumber && (
                    <p className="text-xs font-mono text-[#8792A2]">Reg: {previewRx.doctorRegistrationNumber}</p>
                  )}
                </div>
                <div className="text-right text-xs font-mono tabular-nums text-[#526075]">
                  <p className="font-semibold text-[#253247]">{previewRx.prescriptionCode}</p>
                  <p>Date: {previewRx.date}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-b border-[#E9EEF4] pb-4">
                <div>
                  <p className="text-[#8792A2]">Patient</p>
                  <p className="font-semibold text-[#253247]">{previewRx.patientName}</p>
                </div>
                <div>
                  <p className="text-[#8792A2]">Patient ID</p>
                  <p className="font-mono">{previewRx.patientCode}</p>
                </div>
                <div>
                  <p className="text-[#8792A2]">Age / Gender</p>
                  <p>{previewRx.patientAge}Y / {previewRx.patientGender}</p>
                </div>
                <div>
                  <p className="text-[#8792A2]">Mobile</p>
                  <p className="font-mono">{previewRx.patientMobile}</p>
                </div>
              </div>

              <div>
                <p className="text-xs text-[#8792A2]">Diagnosis</p>
                <p className="text-sm font-semibold text-[#253247] mt-0.5">{previewRx.diagnosis}</p>
              </div>

              <div>
                <p className="text-xs font-semibold text-[#3978C5] mb-2">Rx — Prescribed Medicines</p>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E9EEF4] text-[#8792A2]">
                      <th className="py-2 pr-3">Medicine</th>
                      <th className="py-2 pr-3">Dosage</th>
                      <th className="py-2 pr-3">Frequency</th>
                      <th className="py-2 pr-3">Duration</th>
                      <th className="py-2">Instructions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E9EEF4]">
                    {previewRx.medicines.map((m, i) => (
                      <tr key={i}>
                        <td className="py-2 pr-3 font-medium text-[#253247]">{m.medicineName}</td>
                        <td className="py-2 pr-3 font-mono">{m.dosage}</td>
                        <td className="py-2 pr-3 font-mono">{m.frequency}</td>
                        <td className="py-2 pr-3 font-mono">{m.duration}</td>
                        <td className="py-2 text-[#526075]">{m.instructions || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {previewRx.treatmentPlan && (
                <div>
                  <p className="text-xs text-[#8792A2]">Advice / Treatment Plan</p>
                  <p className="text-sm text-[#253247] mt-0.5">{previewRx.treatmentPlan}</p>
                </div>
              )}

              {previewRx.followUpDate && (
                <p className="text-xs font-medium text-[#2DA77A]">Follow-up Date: {previewRx.followUpDate}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </ClinicShell>
  );
}
