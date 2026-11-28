'use client';

import React, { useState } from 'react';
import { useNavigate } from '../lib/next-navigation';
import { Stethoscope } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { extractErrorMessage } from '../lib/api';

export function LoginPage() {
  const { initialized, configurationError, login, bootstrap, refreshSession } = useAuth();
  const navigate = useNavigate();

  // Login form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // First-run setup state
  const [doctorName, setDoctorName] = useState('Dr. Savani');
  const [doctorEmail, setDoctorEmail] = useState('');
  const [doctorPassword, setDoctorPassword] = useState('');
  const [qualification, setQualification] = useState('MBBS, MD (General Medicine)');
  const [registrationNumber, setRegistrationNumber] = useState('G-24819');
  const [includeReceptionist, setIncludeReceptionist] = useState(true);
  const [receptionistName, setReceptionistName] = useState('Front Desk Receptionist');
  const [receptionistEmail, setReceptionistEmail] = useState('');
  const [receptionistPassword, setReceptionistPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const u = await login(email, password);
      navigate(u.role === 'DOCTOR' ? '/doctor' : '/reception', { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err, 'Invalid credentials'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const payload = {
        doctorName,
        doctorEmail,
        doctorPassword,
        qualification,
        registrationNumber,
        ...(includeReceptionist && receptionistEmail && receptionistPassword
          ? { receptionistName, receptionistEmail, receptionistPassword }
          : {}),
      };
      const u = await bootstrap(payload);
      navigate(u.role === 'DOCTOR' ? '/doctor' : '/reception', { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to initialize clinic accounts'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F9FC] flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-[#E9EEF4] rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#3978C5] flex items-center justify-center text-white shrink-0">
            <Stethoscope className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-[#253247]">Savani Clinic</h1>
            <p className="text-xs text-[#8792A2]">
              {initialized === false ? 'Initial Clinic Account Setup' : 'Clinic Management Workstation'}
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#E16B6B]">
            {error}
          </div>
        )}

        {initialized === null ? (
          <div className="space-y-3">
            {configurationError ? (
              <>
                <p role="alert" className="text-sm text-[#E16B6B]">{configurationError}</p>
                <button
                  type="button"
                  onClick={() => void refreshSession()}
                  className="w-full py-2.5 rounded-lg text-sm font-semibold text-white bg-[#3978C5] hover:bg-[#2F68AD] transition-colors"
                >
                  Retry connection
                </button>
              </>
            ) : (
              <p className="text-sm text-[#8792A2]">Checking clinic configuration...</p>
            )}
          </div>
        ) : initialized === false ? (
          <form onSubmit={handleBootstrap} className="space-y-4">
            <div className="p-3 rounded-lg bg-[#F7F9FC] border border-[#E9EEF4] text-xs text-[#526075]">
              Create the primary Doctor administrator account to begin using Savani Clinic. You can also create a Receptionist account now or manage staff later from Doctor Settings.
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold text-[#253247]">Doctor Administrator</p>
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Doctor Name</label>
                <input
                  type="text"
                  required
                  value={doctorName}
                  onChange={(e) => setDoctorName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Qualification</label>
                  <input
                    type="text"
                    value={qualification}
                    onChange={(e) => setQualification(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Reg. Number</label>
                  <input
                    type="text"
                    value={registrationNumber}
                    onChange={(e) => setRegistrationNumber(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Doctor Email</label>
                <input
                  type="email"
                  required
                  placeholder="doctor@savaniclinic.com"
                  value={doctorEmail}
                  onChange={(e) => setDoctorEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Doctor Password (min 8 chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={doctorPassword}
                  onChange={(e) => setDoctorPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-[#E9EEF4] space-y-3">
              <label className="flex items-center gap-2 text-xs font-semibold text-[#253247] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeReceptionist}
                  onChange={(e) => setIncludeReceptionist(e.target.checked)}
                  className="rounded border-[#E9EEF4]"
                />
                Also create initial Receptionist account
              </label>

              {includeReceptionist && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-[#526075] mb-1">Receptionist Name</label>
                    <input
                      type="text"
                      required={includeReceptionist}
                      value={receptionistName}
                      onChange={(e) => setReceptionistName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#526075] mb-1">Receptionist Email</label>
                    <input
                      type="email"
                      required={includeReceptionist}
                      placeholder="reception@savaniclinic.com"
                      value={receptionistEmail}
                      onChange={(e) => setReceptionistEmail(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#526075] mb-1">Receptionist Password (min 8 chars)</label>
                    <input
                      type="password"
                      required={includeReceptionist}
                      minLength={8}
                      value={receptionistPassword}
                      onChange={(e) => setReceptionistPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
                    />
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 bg-[#3978C5] text-white text-sm font-medium rounded-lg hover:bg-[#2F66AA] transition-colors disabled:opacity-60"
            >
              {submitting ? 'Setting up clinic...' : 'Complete Setup & Enter Dashboard'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#526075] mb-1">Email Address</label>
              <input
                type="email"
                required
                autoComplete="email"
                placeholder="name@savaniclinic.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#526075] mb-1">Password</label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 bg-[#3978C5] text-white text-sm font-medium rounded-lg hover:bg-[#2F66AA] transition-colors disabled:opacity-60"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>

            <p className="text-xs text-center text-[#8792A2]">
              Role-based access routes you automatically to Doctor or Receptionist Console.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
