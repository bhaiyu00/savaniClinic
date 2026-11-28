'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import type { UserRole } from './shared/types';
import { useAuth } from './context/AuthContext';

function LoadingView({ message }: { message: string }) {
  return (
    <div className="min-h-screen bg-[#F7F9FC] flex items-center justify-center text-sm text-[#8792A2]">
      {message}
    </div>
  );
}

export function RoleRoute({ role, children }: { role: UserRole; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace('/login');
    } else if (user.role !== role) {
      router.replace(user.role === 'DOCTOR' ? '/doctor' : '/reception');
    }
  }, [loading, role, router, user]);

  if (loading) return <LoadingView message="Verifying clinic session..." />;
  if (!user || user.role !== role) return <LoadingView message="Redirecting..." />;
  return <>{children}</>;
}

export function HomeRedirect() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    router.replace(!user ? '/login' : user.role === 'DOCTOR' ? '/doctor' : '/reception');
  }, [loading, router, user]);

  return <LoadingView message={loading ? 'Loading Savani Clinic...' : 'Redirecting...'} />;
}
