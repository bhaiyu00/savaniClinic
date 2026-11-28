'use client';

import { RoleRoute } from '../../../src/App';
import { SettingsPage } from '../../../src/screens/doctor/SettingsPage';

export default function DoctorSettingsRoute() {
  return (
    <RoleRoute role="DOCTOR">
      <SettingsPage />
    </RoleRoute>
  );
}
