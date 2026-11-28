'use client';

import { RoleRoute } from '../../../src/App';
import { PharmacyPage } from '../../../src/screens/doctor/PharmacyPage';

export default function PharmacyRoute() {
  return (
    <RoleRoute role="DOCTOR">
      <PharmacyPage />
    </RoleRoute>
  );
}
