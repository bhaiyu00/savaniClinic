'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from '../../lib/next-navigation';
import { CalendarPlus, Eye, Pencil, Plus, Search, X } from 'lucide-react';
import { ClinicShell } from '../../components/ClinicShell';
import { PatientDetailsDrawer } from '../../components/PatientDetailsDrawer';
import { useRealtime } from '../../context/RealtimeContext';
import { api, extractErrorMessage } from '../../lib/api';
import type { Gender, PatientBasic, PatientCategory } from '../../shared/types';

export function ReceptionPatientsPage() {
  const { subscribe } = useRealtime();
  const navigate = useNavigate();

  const [patients, setPatients] = useState<PatientBasic[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [drawerPatientId, setDrawerPatientId] = useState<string | null>(null);

  // Add / Edit modal (strictly basic non-medical demographic/contact details)
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PatientBasic | null>(null);
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState<Gender>('MALE');
  const [address, setAddress] = useState('');
  const [category, setCategory] = useState<PatientCategory>('GENERAL');
  const [saving, setSaving] = useState(false);

  const loadPatients = useCallback(async () => {
    try {
      const res = await api.get<{ patients: PatientBasic[] }>(
        `/patients?search=${encodeURIComponent(search)}&category=${encodeURIComponent(categoryFilter)}`
      );
      setPatients(res.data.patients || []);
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Failed to load patients') });
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter]);

  useEffect(() => {
    loadPatients();
    const unsubscribeRegistered = subscribe('patient_registered', loadPatients);
    const unsubscribeDeleted = subscribe('patient_deleted', loadPatients);
    return () => {
      unsubscribeRegistered();
      unsubscribeDeleted();
    };
  }, [loadPatients, subscribe]);

  const openCreateModal = () => {
    setEditing(null);
    setFullName('');
    setMobile('');
    setAge('');
    setGender('MALE');
    setAddress('');
    setCategory('GENERAL');
    setFormOpen(true);
  };

  const openEditModal = (p: PatientBasic) => {
    setEditing(p);
    setFullName(p.fullName);
    setMobile(p.mobile);
    setAge(String(p.age));
    setGender(p.gender);
    setAddress(p.address);
    setCategory(p.category);
    setFormOpen(true);
  };

  const handleSavePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const payload = { fullName, mobile, age: Number(age), gender, address, category };
      if (editing) {
        await api.patch(`/patients/${editing.id}`, payload);
        setFeedback({ type: 'success', text: `Updated basic details for ${fullName}.` });
      } else {
        await api.post('/patients', payload);
        setFeedback({ type: 'success', text: `Registered patient ${fullName}.` });
      }
      setFormOpen(false);
      await loadPatients();
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Failed to save patient') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <ClinicShell title="Patient Directory">
      <div className="space-y-4">
        {feedback && (
          <div
            className={`px-4 py-3 rounded-lg border text-sm flex items-center justify-between ${
              feedback.type === 'success'
                ? 'bg-[#ECFDF5] border-[#D1FAE5] text-[#2DA77A]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#E16B6B]'
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} className="text-xs underline ml-4">
              Dismiss
            </button>
          </div>
        )}

        <div className="bg-white border border-[#E9EEF4] rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#E9EEF4] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#253247]">Registered Patients</h2>
              <p className="text-xs text-[#8792A2]">Basic contact details and appointment history</p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-[#8792A2] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search by name, ID, or mobile..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
                />
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg bg-white text-[#253247]"
              >
                <option value="">All Categories</option>
                <option value="GENERAL">General</option>
                <option value="REGULAR">Regular</option>
                <option value="SENIOR_CITIZEN">Senior Citizen</option>
                <option value="PEDIATRIC">Pediatric</option>
                <option value="PRIORITY">Priority</option>
              </select>

              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#3978C5] text-white rounded-lg hover:bg-[#2F66AA] whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Patient</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E9EEF4] bg-[#F7F9FC] text-[11px] font-semibold text-[#8792A2] uppercase tracking-wider">
                  <th className="py-3 px-4">Patient ID</th>
                  <th className="py-3 px-4">Full Name</th>
                  <th className="py-3 px-4">Mobile</th>
                  <th className="py-3 px-4">Age / Gender</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Visits</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EEF4] text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-[#8792A2]">
                      Loading patients...
                    </td>
                  </tr>
                ) : patients.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-[#8792A2]">
                      No patients registered yet.
                    </td>
                  </tr>
                ) : (
                  patients.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F7F9FC]/70">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs font-semibold text-[#3978C5]">
                        {p.patientCode}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#253247]">{p.fullName}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs">{p.mobile}</td>
                      <td className="py-3 px-4 text-xs text-[#526075] tabular-nums">
                        {p.age} yrs · {p.gender}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#526075]">{p.category.replace(/_/g, ' ')}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs">{p.totalVisits}</td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => navigate(`/reception/register?patientId=${encodeURIComponent(p.id)}`)}
                            title="Book Appointment"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#EFF6FF] text-[#3978C5] rounded-md hover:bg-[#DBEAFE] whitespace-nowrap"
                          >
                            <CalendarPlus className="w-3.5 h-3.5" />
                            <span>Book</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            title="Edit Basic Details"
                            className="p-1.5 text-[#8792A2] hover:text-[#253247] rounded-md hover:bg-[#F7F9FC]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDrawerPatientId(p.id)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-[#E9EEF4] bg-white rounded-md hover:bg-[#F7F9FC] text-[#253247]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Details</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Add / Edit Basic Patient Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#253247]/30 no-print">
          <div className="w-full max-w-lg bg-white border border-[#E9EEF4] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E9EEF4] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#253247]">
                {editing ? 'Edit Basic Patient Details' : 'Register New Patient'}
              </h3>
              <button type="button" onClick={() => setFormOpen(false)} className="p-1 text-[#8792A2] hover:text-[#253247]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSavePatient} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Mobile Number</label>
                  <input
                    type="tel"
                    required
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Age</label>
                  <input
                    type="number"
                    required
                    min={0}
                    max={130}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Gender</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as Gender)}
                    className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg bg-white"
                  >
                    <option value="MALE">Male</option>
                    <option value="FEMALE">Female</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as PatientCategory)}
                    className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg bg-white"
                  >
                    <option value="GENERAL">General</option>
                    <option value="REGULAR">Regular</option>
                    <option value="SENIOR_CITIZEN">Senior Citizen</option>
                    <option value="PEDIATRIC">Pediatric</option>
                    <option value="PRIORITY">Priority</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E9EEF4] rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-xs font-medium border border-[#E9EEF4] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-medium bg-[#3978C5] text-white rounded-lg hover:bg-[#2F66AA]"
                >
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Register Patient'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PatientDetailsDrawer patientId={drawerPatientId} onClose={() => setDrawerPatientId(null)} />
    </ClinicShell>
  );
}
