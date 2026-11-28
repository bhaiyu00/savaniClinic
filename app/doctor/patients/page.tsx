'use client';

import { RoleRoute } from '../../../src/App';
import { DoctorPatientsPage } from '../../../src/screens/doctor/DoctorPatientsPage';

export default function DoctorPatientsRoute() {
  return (
    <RoleRoute role="DOCTOR">
      <DoctorPatientsPage />
    </RoleRoute>
  );
}
