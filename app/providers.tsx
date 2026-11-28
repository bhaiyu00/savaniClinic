'use client';

import type { ReactNode } from 'react';
import { AuthProvider } from '../src/context/AuthContext';
import { RealtimeProvider } from '../src/context/RealtimeContext';

export default function AppProviders({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <RealtimeProvider>{children}</RealtimeProvider>
    </AuthProvider>
  );
}
