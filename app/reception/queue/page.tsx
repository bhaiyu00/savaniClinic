'use client';

import { RoleRoute } from '../../../src/App';
import { ReceptionQueuePage } from '../../../src/screens/reception/ReceptionQueuePage';

export default function ReceptionQueueRoute() {
  return (
    <RoleRoute role="RECEPTIONIST">
      <ReceptionQueuePage />
    </RoleRoute>
  );
}
