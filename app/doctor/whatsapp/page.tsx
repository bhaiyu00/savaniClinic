'use client';

import { RoleRoute } from '../../../src/App';
import { WhatsAppAnalyticsPage } from '../../../src/screens/doctor/WhatsAppAnalyticsPage';

export default function DoctorWhatsAppRoute() {
  return (
    <RoleRoute role="DOCTOR">
      <WhatsAppAnalyticsPage />
    </RoleRoute>
  );
}
