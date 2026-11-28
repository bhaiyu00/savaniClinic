'use client';

import { RoleRoute } from '../../../src/App';
import { DoctorQueuePage } from '../../../src/screens/doctor/DoctorQueuePage';

export default function DoctorQueueRoute() {
  return (
    <RoleRoute role="DOCTOR">
      <DoctorQueuePage />
    </RoleRoute>
  );
}
