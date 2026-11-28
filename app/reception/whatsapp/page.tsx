'use client';

import { RoleRoute } from '../../../src/App';
import { ReceptionWhatsAppPage } from '../../../src/screens/reception/ReceptionWhatsAppPage';

export default function ReceptionWhatsAppRoute() {
  return (
    <RoleRoute role="RECEPTIONIST">
      <ReceptionWhatsAppPage />
    </RoleRoute>
  );
}
