'use client';

import { RoleRoute } from '../../../src/App';
import { ReceptionPatientsPage } from '../../../src/screens/reception/ReceptionPatientsPage';

export default function ReceptionPatientsRoute() {
  return (
    <RoleRoute role="RECEPTIONIST">
      <ReceptionPatientsPage />
    </RoleRoute>
  );
}
