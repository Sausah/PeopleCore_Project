'use client';

import React, { use, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, ApiError } from '@/lib/api-client';

interface EmployeeDetail {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  jobTitle: string;
  phone: string | null;
  location: string | null;
  employmentStatus: string;
  hireDate: string;
  department: { name: string; code: string };
  user: { email: string; role: string };
  manager: { firstName: string; lastName: string; jobTitle: string } | null;
}

export default function EmployeeProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const qc = useQueryClient();
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const profileQ = useQuery({
    queryKey: ['employee', id],
    queryFn: () => apiFetch<{ data: EmployeeDetail }>(`/employees/${id}`),
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/employees/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          phone: phone || profileQ.data?.data.phone,
          location: location || profileQ.data?.data.location,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['employee', id] });
      setMsg('Profile updated.');
    },
    onError: (err) => {
      setMsg(err instanceof ApiError ? err.message : 'Update failed');
    },
  });

  if (profileQ.isLoading) return <div className="text-sm text-slate-500">Loading profile...</div>;
  if (profileQ.error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {(profileQ.error as Error).message}
      </div>
    );
  }

  const emp = profileQ.data!.data;

  return (
    <div className="max-w-3xl space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-start justify-between">
          <div>
            <span className="font-mono text-xs text-slate-500">{emp.employeeCode}</span>
            <h1 className="text-2xl font-bold text-slate-900">
              {emp.firstName} {emp.lastName}
            </h1>
            <p className="text-sm text-slate-600">
              {emp.jobTitle} • {emp.department.name}
            </p>
          </div>
          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            {emp.user.role}
          </span>
        </div>

        <dl className="mt-6 grid gap-4 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">Email</dt>
            <dd className="font-medium text-slate-900">{emp.user.email}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Status</dt>
            <dd className="font-medium text-slate-900">{emp.employmentStatus}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Phone</dt>
            <dd className="font-medium text-slate-900">{emp.phone || '—'}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Location</dt>
            <dd className="font-medium text-slate-900">{emp.location || '—'}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Manager</dt>
            <dd className="font-medium text-slate-900">
              {emp.manager ? `${emp.manager.firstName} ${emp.manager.lastName}` : 'Top-level'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Hire Date</dt>
            <dd className="font-medium text-slate-900">{emp.hireDate.slice(0, 10)}</dd>
          </div>
        </dl>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Update Contact Info</h2>
        {msg && <p className="mt-2 text-sm text-indigo-600">{msg}</p>}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <input
            placeholder={emp.phone || 'Phone number'}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            placeholder={emp.location || 'Location'}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="button"
          onClick={() => updateMutation.mutate()}
          className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Save Changes
        </button>
      </div>
    </div>
  );
}
