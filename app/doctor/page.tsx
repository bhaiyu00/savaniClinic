'use client';

import { RoleRoute } from '../../src/App';
import { DoctorOverview } from '../../src/screens/doctor/DoctorOverview';

export default function DoctorHomeRoute() {
  return (
    <RoleRoute role="DOCTOR">
      <DoctorOverview />
    </RoleRoute>
  );
}
