import { jsPDF } from 'jspdf';
import type { ClinicSettingsRecord, PaymentRecord, PrescriptionRecord } from '../shared/types';

export function downloadPrescriptionPdf(rx: PrescriptionRecord, clinic?: Partial<ClinicSettingsRecord>): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const clinicName = clinic?.clinicName || 'Savani Clinic';
  const clinicAddress = clinic?.clinicAddress || '204 Health Arcade, CG Road, Ahmedabad';
  const clinicPhone = clinic?.clinicPhone || '+91 98250 11223';

  // Header
  doc.setFillColor(57, 120, 197);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(clinicName.toUpperCase(), 15, 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`${clinicAddress}  |  Ph: ${clinicPhone}`, 15, 20);
  doc.text(`Rx ID: ${rx.prescriptionCode}`, 195, 13, { align: 'right' });
  doc.text(`Date: ${rx.date}`, 195, 20, { align: 'right' });

  // Doctor & Patient Box
  doc.setTextColor(37, 50, 71);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(rx.doctorName, 15, 38);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `${rx.doctorQualification || 'MBBS, MD'}  ${rx.doctorRegistrationNumber ? `| Reg: ${rx.doctorRegistrationNumber}` : ''}`,
    15,
    43
  );

  doc.setDrawColor(233, 238, 244);
  doc.line(15, 48, 195, 48);

  doc.setTextColor(37, 50, 71);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(`Patient: ${rx.patientName}`, 15, 56);
  doc.setFont('helvetica', 'normal');
  doc.text(`Patient ID: ${rx.patientCode}  |  Age/Sex: ${rx.patientAge}Y / ${rx.patientGender}  |  Mobile: ${rx.patientMobile}`, 15, 62);

  doc.line(15, 67, 195, 67);

  // Diagnosis
  let y = 76;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Diagnosis:', 15, y);
  doc.setFont('helvetica', 'normal');
  const diagLines = doc.splitTextToSize(rx.diagnosis || 'General Consultation', 150);
  doc.text(diagLines, 42, y);
  y += Math.max(8, diagLines.length * 5 + 4);

  // Rx Table Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(57, 120, 197);
  doc.text('Rx — Prescribed Medicines', 15, y);
  y += 6;

  doc.setFillColor(247, 249, 252);
  doc.rect(15, y, 180, 8, 'F');
  doc.setTextColor(37, 50, 71);
  doc.setFontSize(9);
  doc.text('#', 18, y + 5.5);
  doc.text('Medicine', 26, y + 5.5);
  doc.text('Dosage', 90, y + 5.5);
  doc.text('Frequency', 120, y + 5.5);
  doc.text('Duration', 156, y + 5.5);
  y += 10;

  doc.setFont('helvetica', 'normal');
  if (rx.medicines.length === 0) {
    doc.text('No medicines prescribed.', 18, y + 4);
    y += 10;
  } else {
    rx.medicines.forEach((m, idx) => {
      if (y > 250) {
        doc.addPage();
        y = 20;
      }
      doc.setFont('helvetica', 'bold');
      doc.text(String(idx + 1), 18, y + 4);
      doc.text(m.medicineName.slice(0, 34), 26, y + 4);
      doc.setFont('helvetica', 'normal');
      doc.text(m.dosage.slice(0, 16), 90, y + 4);
      doc.text(m.frequency.slice(0, 18), 120, y + 4);
      doc.text(m.duration.slice(0, 18), 156, y + 4);
      y += 6;
      if (m.instructions) {
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(`Instructions: ${m.instructions}`, 26, y + 3);
        doc.setFontSize(9);
        doc.setTextColor(37, 50, 71);
        y += 5;
      }
      doc.setDrawColor(233, 238, 244);
      doc.line(15, y + 1, 195, y + 1);
      y += 4;
    });
  }

  if (rx.treatmentPlan) {
    y += 4;
    doc.setFont('helvetica', 'bold');
    doc.text('Advice / Treatment Plan:', 15, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    const planLines = doc.splitTextToSize(rx.treatmentPlan, 180);
    doc.text(planLines, 15, y);
    y += planLines.length * 5 + 4;
  }

  if (rx.followUpDate) {
    y += 2;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(45, 167, 122);
    doc.text(`Follow-up Visit: ${rx.followUpDate}`, 15, y);
    doc.setTextColor(37, 50, 71);
  }

  // Footer Signature
  doc.setDrawColor(233, 238, 244);
  doc.line(15, 270, 195, 270);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(rx.doctorName, 195, 278, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(135, 146, 162);
  doc.text('Authorized Digital Prescription · Savani Clinic', 15, 278);

  doc.save(`${rx.prescriptionCode}_${rx.patientName.replace(/\s+/g, '_')}.pdf`);
}

export function downloadFinancialReportPdf(
  summary: {
    totalRevenue: number;
    consultationRevenue: number;
    pharmacyRevenue: number;
    pendingAmount: number;
  },
  payments: PaymentRecord[],
  clinicName = 'Savani Clinic',
  dateLabel = 'All Dates'
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setFillColor(37, 50, 71);
  doc.rect(0, 0, 210, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(`${clinicName} — Financial Report`, 15, 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Period: ${dateLabel}  |  Generated: ${new Date().toISOString().slice(0, 10)}`, 15, 19);

  doc.setTextColor(37, 50, 71);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(`Total Collected Revenue: INR ${summary.totalRevenue.toFixed(2)}`, 15, 34);
  doc.text(`Consultation Revenue: INR ${summary.consultationRevenue.toFixed(2)}`, 15, 41);
  doc.text(`Pharmacy Revenue: INR ${summary.pharmacyRevenue.toFixed(2)}`, 110, 34);
  doc.text(`Pending Receivables: INR ${summary.pendingAmount.toFixed(2)}`, 110, 41);

  let y = 52;
  doc.setFillColor(247, 249, 252);
  doc.rect(15, y, 180, 8, 'F');
  doc.setFontSize(8.5);
  doc.text('Receipt', 17, y + 5.5);
  doc.text('Date', 52, y + 5.5);
  doc.text('Category', 76, y + 5.5);
  doc.text('Patient', 106, y + 5.5);
  doc.text('Method', 145, y + 5.5);
  doc.text('Status', 166, y + 5.5);
  doc.text('Amount', 193, y + 5.5, { align: 'right' });
  y += 11;

  doc.setFont('helvetica', 'normal');
  for (const p of payments.slice(0, 45)) {
    if (y > 275) {
      doc.addPage();
      y = 20;
    }
    doc.text(p.receiptNumber, 17, y);
    doc.text(p.date, 52, y);
    doc.text(p.category, 76, y);
    doc.text((p.patientName || 'Walk-in').slice(0, 20), 106, y);
    doc.text(p.method, 145, y);
    doc.text(p.status, 166, y);
    doc.text(p.amount.toFixed(2), 193, y, { align: 'right' });
    y += 6;
  }

  doc.save(`Savani_Clinic_Financial_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function downloadPaymentsCsv(payments: PaymentRecord[]): void {
  const headers = ['Receipt Number', 'Date', 'Category', 'Patient Name', 'Method', 'Status', 'Amount', 'Notes'];
  const escapeCsv = (val: string | number | undefined) => {
    const s = String(val ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };
  const rows = payments.map((p) =>
    [p.receiptNumber, p.date, p.category, p.patientName || 'Walk-in', p.method, p.status, p.amount.toFixed(2), p.notes || '']
      .map(escapeCsv)
      .join(',')
  );
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Savani_Clinic_Transactions_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
