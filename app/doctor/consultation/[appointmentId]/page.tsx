'use client';

import { RoleRoute } from '../../../../src/App';
import { ConsultationWorkspace } from '../../../../src/screens/doctor/ConsultationWorkspace';

export default function ConsultationRoute() {
  return (
    <RoleRoute role="DOCTOR">
      <ConsultationWorkspace />
    </RoleRoute>
  );
}
