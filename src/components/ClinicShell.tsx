'use client';

import React, { useState } from 'react';
import { NavLink, useNavigate } from '../lib/next-navigation';
import {
  Activity,
  BarChart3,
  Bell,
  CalendarCheck,
  ClipboardList,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Pill,
  Settings,
  Stethoscope,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { api } from '../lib/api';
import { PatientDetailsDrawer } from './PatientDetailsDrawer';
import { BookingSourceLabel, TokenChip } from './StatusBadge';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

const DOCTOR_NAV: NavItem[] = [
  { to: '/doctor', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/doctor/queue', label: 'Live Queue', icon: ClipboardList },
  { to: '/doctor/patients', label: 'Patients', icon: Users },
  { to: '/doctor/prescriptions', label: 'Prescriptions', icon: FileText },
  { to: '/doctor/pharmacy', label: 'Pharmacy', icon: Pill },
  { to: '/doctor/analytics', label: 'Financials', icon: BarChart3 },
  { to: '/doctor/whatsapp', label: 'WhatsApp Bot', icon: MessageSquare },
  { to: '/doctor/settings', label: 'Settings', icon: Settings },
];

const RECEPTION_NAV: NavItem[] = [
  { to: '/reception', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/reception/queue', label: 'Live Queue', icon: ClipboardList },
  { to: '/reception/register', label: 'Register Patient', icon: UserPlus },
  { to: '/reception/whatsapp', label: 'WhatsApp Bookings', icon: CalendarCheck },
  { to: '/reception/patients', label: 'Patients', icon: Users },
];

export function ClinicShell({ title, children }: { title: string; children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const { connected, notifications, pendingArrivals, unreadCount, acknowledgeArrival, markAllRead } = useRealtime();
  const navigate = useNavigate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [activeArrivalIdx, setActiveArrivalIdx] = useState(0);
  const [profileDrawerPatientId, setProfileDrawerPatientId] = useState<string | null>(null);
  const [startingConsult, setStartingConsult] = useState(false);

  const navItems = user?.role === 'DOCTOR' ? DOCTOR_NAV : RECEPTION_NAV;
  const safeArrivalIdx = activeArrivalIdx < pendingArrivals.length ? activeArrivalIdx : 0;
  const currentArrival = user?.role === 'DOCTOR' && pendingArrivals.length > 0 ? pendingArrivals[safeArrivalIdx] : null;

  const handleStartConsultationFromPopup = async () => {
    if (!currentArrival || !currentArrival.appointmentId) return;
    setStartingConsult(true);
    try {
      await api.patch(`/appointments/${currentArrival.appointmentId}/status`, { status: 'IN_CONSULTATION' });
      await acknowledgeArrival(currentArrival.id);
      navigate(`/doctor/consultation/${currentArrival.appointmentId}`);
    } catch {
      // Fallback navigate so doctor can still inspect
      navigate(`/doctor/consultation/${currentArrival.appointmentId}`);
    } finally {
      setStartingConsult(false);
    }
  };

  const handleOpenProfileFromPopup = async () => {
    if (!currentArrival?.patientId) return;
    setProfileDrawerPatientId(currentArrival.patientId);
  };

  const handleNotificationClick = (type: string) => {
    setNotifOpen(false);
    if (user?.role === 'DOCTOR') {
      if (type === 'LOW_STOCK' || type === 'EXPIRY_WARNING') return navigate('/doctor/pharmacy');
      if (type === 'WHATSAPP_BOOKING') return navigate('/doctor/whatsapp');
      return navigate('/doctor/queue');
    }
    if (type === 'WHATSAPP_BOOKING') return navigate('/reception/whatsapp');
    return navigate('/reception/queue');
  };

  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#253247] flex">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-[#E9EEF4] z-30 no-print">
        <div className="h-16 px-6 flex items-center gap-3 border-b border-[#E9EEF4]">
          <div className="w-8 h-8 rounded-lg bg-[#3978C5] flex items-center justify-center text-white shrink-0">
            <Stethoscope className="w-4 h-4" />
          </div>
          <span className="font-display text-base font-bold tracking-tight text-[#253247] whitespace-nowrap">
            Savani Clinic
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#EFF6FF] text-[#3978C5]'
                      : 'text-[#526075] hover:bg-[#F7F9FC] hover:text-[#253247]'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E9EEF4] space-y-3">
          <div className="flex items-center justify-between text-xs text-[#8792A2]">
            <span>Sync</span>
            <span className={`font-medium ${connected ? 'text-[#2DA77A]' : 'text-[#E9A23B]'}`}>
              {connected ? 'Live Connected' : 'Reconnecting'}
            </span>
          </div>
          <div className="pt-2 border-t border-[#E9EEF4]">
            <p className="text-sm font-semibold text-[#253247] truncate">{user?.name}</p>
            <p className="text-xs text-[#8792A2]">
              {user?.role === 'DOCTOR' ? 'Doctor Console' : 'Reception Desk'}
            </p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#526075] bg-[#F7F9FC] border border-[#E9EEF4] rounded-lg hover:text-[#E16B6B] hover:border-[#FECACA] transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-[#253247]/30" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full border-r border-[#E9EEF4] flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-[#E9EEF4]">
              <span className="font-display text-base font-bold text-[#253247]">Savani Clinic</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
                className="p-2 rounded-lg text-[#8792A2] hover:text-[#253247]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3 py-3 rounded-lg text-sm font-medium transition-colors ${
                        isActive ? 'bg-[#EFF6FF] text-[#3978C5]' : 'text-[#526075] hover:bg-[#F7F9FC]'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#E9EEF4]">
              <button
                type="button"
                onClick={logout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium text-[#526075] bg-[#F7F9FC] border border-[#E9EEF4] rounded-lg"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 print-main-content">
        <header className="h-16 bg-white border-b border-[#E9EEF4] px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg text-[#526075] hover:bg-[#F7F9FC]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-semibold text-[#253247] truncate">{title}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {user?.role === 'DOCTOR' && pendingArrivals.length > 0 && (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#3978C5] bg-[#EFF6FF] border border-[#DBEAFE] rounded-md tabular-nums whitespace-nowrap">
                <Activity className="w-3.5 h-3.5" />
                {pendingArrivals.length} Waiting Arrival{pendingArrivals.length > 1 ? 's' : ''}
              </span>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next && unreadCount > 0) markAllRead();
                }}
                aria-label="Notifications"
                className="relative p-2 rounded-lg border border-[#E9EEF4] bg-white text-[#526075] hover:text-[#253247] hover:bg-[#F7F9FC] transition-colors"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#3978C5] text-white text-[10px] font-mono font-semibold flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-[#E9EEF4] rounded-xl shadow-lg z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#E9EEF4] flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#253247]">Clinic Notifications</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-[#8792A2] hover:text-[#253247]"
                    >
                      Close
                    </button>
                  </div>
                  <div className="max-h-96 overflow-y-auto divide-y divide-[#E9EEF4]">
                    {notifications.length === 0 ? (
                      <p className="p-6 text-xs text-center text-[#8792A2]">No notifications yet.</p>
                    ) : (
                      notifications.slice(0, 20).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => handleNotificationClick(n.type)}
                          className="w-full text-left p-3.5 hover:bg-[#F7F9FC] transition-colors space-y-1 block"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#253247]">{n.title}</span>
                            <span className="text-[11px] font-mono tabular-nums text-[#8792A2]">
                              {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          <p className="text-xs text-[#526075]">{n.message}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Automatic Doctor Screen Arrival Popup — persists across all pages & survives refresh */}
      {currentArrival && (
        <div
          role="dialog"
          aria-label="New Patient Arrived"
          className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-md bg-white border border-[#3978C5]/40 rounded-xl shadow-xl overflow-hidden no-print"
        >
          <div className="px-5 py-3.5 bg-[#EFF6FF] border-b border-[#DBEAFE] flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-[#253247]">New Patient Arrived</p>
              <p className="text-xs text-[#3978C5]">
                Sent by {currentArrival.sentByName || 'Receptionist'}
              </p>
            </div>
            {pendingArrivals.length > 1 && (
              <div className="flex items-center gap-1.5 text-xs font-mono tabular-nums text-[#3978C5]">
                <button
                  type="button"
                  onClick={() => setActiveArrivalIdx((i) => (i - 1 + pendingArrivals.length) % pendingArrivals.length)}
                  className="px-1.5 py-0.5 rounded border border-[#DBEAFE] bg-white hover:bg-[#F7F9FC]"
                >
                  Prev
                </button>
                <span>
                  {safeArrivalIdx + 1}/{pendingArrivals.length}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveArrivalIdx((i) => (i + 1) % pendingArrivals.length)}
                  className="px-1.5 py-0.5 rounded border border-[#DBEAFE] bg-white hover:bg-[#F7F9FC]"
                >
                  Next
                </button>
              </div>
            )}
          </div>

          <div className="p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[#253247]">{currentArrival.patientName}</h3>
                <p className="text-xs font-mono tabular-nums text-[#8792A2] mt-0.5">
                  {currentArrival.patientCode} · {currentArrival.patientMobile}
                </p>
              </div>
              {currentArrival.tokenDisplay && <TokenChip token={currentArrival.tokenDisplay} />}
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E9EEF4] text-xs">
              <div>
                <p className="text-[#8792A2]">Slot</p>
                <p className="font-mono tabular-nums font-medium text-[#253247]">{currentArrival.appointmentTime || '—'}</p>
              </div>
              <div>
                <p className="text-[#8792A2]">Source</p>
                <div className="mt-0.5">
                  {currentArrival.bookingSource ? <BookingSourceLabel source={currentArrival.bookingSource} /> : '—'}
                </div>
              </div>
              <div>
                <p className="text-[#8792A2]">Sent At</p>
                <p className="font-mono tabular-nums font-medium text-[#253247]">
                  {currentArrival.sentAt
                    ? new Date(currentArrival.sentAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    : 'Just now'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="button"
                onClick={handleStartConsultationFromPopup}
                disabled={startingConsult}
                className="flex-1 px-3 py-2 text-xs font-medium bg-[#3978C5] text-white rounded-lg hover:bg-[#2F66AA] transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {startingConsult ? 'Opening...' : 'Start Consultation'}
              </button>
              <button
                type="button"
                onClick={handleOpenProfileFromPopup}
                className="px-3 py-2 text-xs font-medium bg-white border border-[#E9EEF4] text-[#253247] rounded-lg hover:bg-[#F7F9FC] transition-colors whitespace-nowrap"
              >
                Open Patient Profile
              </button>
              <button
                type="button"
                onClick={() => acknowledgeArrival(currentArrival.id)}
                className="px-3 py-2 text-xs font-medium text-[#8792A2] hover:text-[#253247] transition-colors whitespace-nowrap"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      <PatientDetailsDrawer
        patientId={profileDrawerPatientId}
        onClose={() => setProfileDrawerPatientId(null)}
        onStartConsultation={(aptId) => {
          setProfileDrawerPatientId(null);
          navigate(`/doctor/consultation/${aptId}`);
        }}
      />
    </div>
  );
}
