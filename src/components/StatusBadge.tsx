import type { AppointmentStatus, BookingSource } from '../shared/types';

const STATUS_STYLES: Record<AppointmentStatus, { label: string; colorClass: string }> = {
  WAITING: { label: 'Waiting', colorClass: 'text-[#64748B] bg-[#F1F5F9] border-[#E2E8F0]' },
  CALLED: { label: 'Called', colorClass: 'text-[#0F766E] bg-[#F0FDFA] border-[#CCFBF1]' },
  SENT_TO_DOCTOR: { label: 'Sent to Doctor', colorClass: 'text-[#3978C5] bg-[#EFF6FF] border-[#DBEAFE]' },
  IN_CONSULTATION: { label: 'In Consultation', colorClass: 'text-[#C2410C] bg-[#FFF7ED] border-[#FED7AA]' },
  COMPLETED: { label: 'Completed', colorClass: 'text-[#2DA77A] bg-[#ECFDF5] border-[#D1FAE5]' },
  CANCELLED: { label: 'Cancelled', colorClass: 'text-[#E16B6B] bg-[#FEF2F2] border-[#FECACA]' },
  NO_SHOW: { label: 'No Show', colorClass: 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]' },
};

const SOURCE_STYLES: Record<BookingSource, { label: string; colorClass: string }> = {
  WHATSAPP: { label: 'WhatsApp', colorClass: 'text-[#2DA77A]' },
  WALK_IN: { label: 'Walk-in', colorClass: 'text-[#3978C5]' },
  RECEPTIONIST: { label: 'Receptionist', colorClass: 'text-[#64748B]' },
};

export function AppointmentStatusLabel({ status }: { status: AppointmentStatus }) {
  const cfg = STATUS_STYLES[status] || STATUS_STYLES.WAITING;
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap shrink-0 ${cfg.colorClass}`}
    >
      {cfg.label}
    </span>
  );
}

export function BookingSourceLabel({ source }: { source: BookingSource }) {
  const cfg = SOURCE_STYLES[source] || SOURCE_STYLES.RECEPTIONIST;
  return <span className={`text-xs font-medium whitespace-nowrap shrink-0 ${cfg.colorClass}`}>{cfg.label}</span>;
}

export function TokenChip({ token }: { token: string }) {
  return (
    <span className="font-mono tabular-nums text-xs font-semibold text-[#253247] bg-[#F7F9FC] border border-[#E9EEF4] px-2 py-0.5 rounded whitespace-nowrap shrink-0">
      {token}
    </span>
  );
}
