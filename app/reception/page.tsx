'use client';

import { RoleRoute } from '../../src/App';
import { ReceptionOverview } from '../../src/screens/reception/ReceptionOverview';

export default function ReceptionHomeRoute() {
  return (
    <RoleRoute role="RECEPTIONIST">
      <ReceptionOverview />
    </RoleRoute>
  );
}
