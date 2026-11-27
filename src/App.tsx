import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { RealtimeProvider } from './context/RealtimeContext';
import { LoginPage } from './pages/LoginPage';
import { ConsultationWorkspace } from './pages/doctor/ConsultationWorkspace';
import { DoctorOverview } from './pages/doctor/DoctorOverview';
import { DoctorPatientsPage } from './pages/doctor/DoctorPatientsPage';
import { DoctorQueuePage } from './pages/doctor/DoctorQueuePage';
import { FinancialAnalyticsPage } from './pages/doctor/FinancialAnalyticsPage';
import { PharmacyPage } from './pages/doctor/PharmacyPage';
import { PrescriptionsPage } from './pages/doctor/PrescriptionsPage';
import { SettingsPage } from './pages/doctor/SettingsPage';
import { WhatsAppAnalyticsPage } from './pages/doctor/WhatsAppAnalyticsPage';
import { ReceptionOverview } from './pages/reception/ReceptionOverview';
import { ReceptionPatientsPage } from './pages/reception/ReceptionPatientsPage';
import { ReceptionQueuePage } from './pages/reception/ReceptionQueuePage';
import { ReceptionRegisterPage } from './pages/reception/ReceptionRegisterPage';
import { ReceptionWhatsAppPage } from './pages/reception/ReceptionWhatsAppPage';
import type { UserRole } from './shared/types';

function RoleRoute({ role, children }: { role: UserRole; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F9FC] flex items-center justify-center text-sm text-[#8792A2]">
        Verifying clinic session...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (user.role !== role) {
    return <Navigate to={user.role === 'DOCTOR' ? '/doctor' : '/reception'} replace />;
  }
  return <>{children}</>;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F9FC] flex items-center justify-center text-sm text-[#8792A2]">
        Loading Savani Clinic...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'DOCTOR' ? '/doctor' : '/reception'} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <RealtimeProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<HomeRedirect />} />

            {/* Doctor Dashboard Routes */}
            <Route
              path="/doctor"
              element={
                <RoleRoute role="DOCTOR">
                  <DoctorOverview />
                </RoleRoute>
              }
            />
            <Route
              path="/doctor/queue"
              element={
                <RoleRoute role="DOCTOR">
                  <DoctorQueuePage />
                </RoleRoute>
              }
            />
            <Route
              path="/doctor/patients"
              element={
                <RoleRoute role="DOCTOR">
                  <DoctorPatientsPage />
                </RoleRoute>
              }
            />
            <Route
              path="/doctor/consultation/:appointmentId"
              element={
                <RoleRoute role="DOCTOR">
                  <ConsultationWorkspace />
                </RoleRoute>
              }
            />
            <Route
              path="/doctor/prescriptions"
              element={
                <RoleRoute role="DOCTOR">
                  <PrescriptionsPage />
                </RoleRoute>
              }
            />
            <Route
              path="/doctor/pharmacy"
              element={
                <RoleRoute role="DOCTOR">
                  <PharmacyPage />
                </RoleRoute>
              }
            />
            <Route
              path="/doctor/analytics"
              element={
                <RoleRoute role="DOCTOR">
                  <FinancialAnalyticsPage />
                </RoleRoute>
              }
            />
            <Route
              path="/doctor/whatsapp"
              element={
                <RoleRoute role="DOCTOR">
                  <WhatsAppAnalyticsPage />
                </RoleRoute>
              }
            />
            <Route
              path="/doctor/settings"
              element={
                <RoleRoute role="DOCTOR">
                  <SettingsPage />
                </RoleRoute>
              }
            />

            {/* Receptionist Dashboard Routes */}
            <Route
              path="/reception"
              element={
                <RoleRoute role="RECEPTIONIST">
                  <ReceptionOverview />
                </RoleRoute>
              }
            />
            <Route
              path="/reception/queue"
              element={
                <RoleRoute role="RECEPTIONIST">
                  <ReceptionQueuePage />
                </RoleRoute>
              }
            />
            <Route
              path="/reception/register"
              element={
                <RoleRoute role="RECEPTIONIST">
                  <ReceptionRegisterPage />
                </RoleRoute>
              }
            />
            <Route
              path="/reception/whatsapp"
              element={
                <RoleRoute role="RECEPTIONIST">
                  <ReceptionWhatsAppPage />
                </RoleRoute>
              }
            />
            <Route
              path="/reception/patients"
              element={
                <RoleRoute role="RECEPTIONIST">
                  <ReceptionPatientsPage />
                </RoleRoute>
              }
            />

            <Route path="*" element={<HomeRedirect />} />
          </Routes>
        </BrowserRouter>
      </RealtimeProvider>
    </AuthProvider>
  );
}
