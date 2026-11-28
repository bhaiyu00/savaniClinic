'use client';

import { RoleRoute } from '../../../src/App';
import { PrescriptionsPage } from '../../../src/screens/doctor/PrescriptionsPage';

export default function PrescriptionsRoute() {
  return (
    <RoleRoute role="DOCTOR">
      <PrescriptionsPage />
    </RoleRoute>
  );
}
