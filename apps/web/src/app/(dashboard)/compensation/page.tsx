'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, ApiError } from '@/lib/api-client';

export default function CompensationPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const canWrite = user && ['ADMIN', 'PAYROLL_SPECIALIST'].includes(user.role);
  const [form, setForm] = useState({
    employeeId: '',
    type: 'BONUS',
    name: '',
    amount: '500',
    effectiveFrom: '2026-12-01',
  });
  const [err, setErr] = useState<string | null>(null);

  const compQ = useQuery({
    queryKey: ['compensation'],
    queryFn: () =>
      apiFetch<{
        data: Array<{
          id: string;
          type: string;
          name: string;
          amount: string;
          effectiveFrom: string;
          employee: { firstName: string; lastName: string; employeeCode: string };
        }>;
      }>('/compensation'),
  });

  const empQ = useQuery({
    queryKey: ['employees-comp'],
    enabled: Boolean(canWrite),
    queryFn: () =>
      apiFetch<{ data: Array<{ id: string; firstName: string; lastName: string; employeeCode: string }> }>(
        '/employees'
      ),
  });

  const addComp = useMutation({
    mutationFn: () =>
      apiFetch('/compensation', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          employeeId: form.employeeId || empQ.data?.data[0]?.id,
          amount: Number(form.amount),
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['compensation'] });
      setErr(null);
    },
    onError: (e) => setErr(e instanceof ApiError ? e.message : 'Failed to add component'),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Salary Components</h1>
        <p className="text-sm text-slate-500">
          Base salaries, allowances, bonuses, and statutory deductions (RBAC protected).
        </p>
      </div>

      {canWrite && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase text-slate-600">Add Salary Component</h2>
          {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
          <div className="mt-3 flex flex-wrap gap-3">
            <select
              value={form.employeeId || empQ.data?.data[0]?.id || ''}
              onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {empQ.data?.data.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employeeCode} — {e.firstName} {e.lastName}
                </option>
              ))}
            </select>
            <select
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="BASE_SALARY">BASE_SALARY</option>
              <option value="ALLOWANCE">ALLOWANCE</option>
              <option value="BONUS">BONUS</option>
              <option value="DEDUCTION">DEDUCTION</option>
            </select>
            <input
              placeholder="Component Name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="number"
              placeholder="Amount"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              className="w-32 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={() => addComp.mutate()}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white"
            >
              Add Component
            </button>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Employee</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Effective From</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {compQ.data?.data.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-3 font-medium">
                  {c.employee.firstName} {c.employee.lastName}
                </td>
                <td className="px-4 py-3 font-mono text-xs">{c.type}</td>
                <td className="px-4 py-3">{c.name}</td>
                <td className="px-4 py-3 font-semibold">${c.amount}</td>
                <td className="px-4 py-3 text-xs">{c.effectiveFrom.slice(0, 10)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
