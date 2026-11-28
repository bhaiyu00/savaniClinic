'use client';

import { Suspense } from 'react';
import { RoleRoute } from '../../../src/App';
import { ReceptionRegisterPage } from '../../../src/screens/reception/ReceptionRegisterPage';

export default function ReceptionRegisterRoute() {
  return (
    <RoleRoute role="RECEPTIONIST">
      <Suspense fallback={<div className="p-8 text-sm text-[#8792A2]">Loading registration form...</div>}>
        <ReceptionRegisterPage />
      </Suspense>
    </RoleRoute>
  );
}
