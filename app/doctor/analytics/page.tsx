'use client';

import { RoleRoute } from '../../../src/App';
import { FinancialAnalyticsPage } from '../../../src/screens/doctor/FinancialAnalyticsPage';

export default function FinancialAnalyticsRoute() {
  return (
    <RoleRoute role="DOCTOR">
      <FinancialAnalyticsPage />
    </RoleRoute>
  );
}
