'use client';

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createLeaveRequestSchema } from '@peoplecore/shared';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, ApiError } from '@/lib/api-client';

type LeaveForm = z.infer<typeof createLeaveRequestSchema>;

export default function LeavesPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const canApprove = user && ['ADMIN', 'HR_OFFICER', 'MANAGER'].includes(user.role);

  const typesQ = useQuery({
    queryKey: ['leave-types'],
    queryFn: () =>
      apiFetch<{ data: Array<{ id: string; name: string; code: string; isPaid: boolean }> }>(
        '/leaves/types'
      ),
  });

  const balancesQ = useQuery({
    queryKey: ['leave-balances'],
    queryFn: () =>
      apiFetch<{
        data: Array<{
          id: string;
          allocated: string;
          used: string;
          leaveType: { name: string; code: string };
          employee: { firstName: string; lastName: string };
        }>;
      }>('/leaves/balances'),
  });

  const requestsQ = useQuery({
    queryKey: ['leave-requests'],
    queryFn: () =>
      apiFetch<{
        data: Array<{
          id: string;
          startDate: string;
          endDate: string;
          totalDays: string;
          reason: string;
          status: string;
          leaveType: { name: string };
          employee: { firstName: string; lastName: string; employeeCode: string };
        }>;
      }>('/leaves/requests'),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<LeaveForm>({
    resolver: zodResolver(createLeaveRequestSchema),
    defaultValues: {
      leaveTypeId: '',
      startDate: '2026-12-22',
      endDate: '2026-12-23',
      reason: '',
    },
  });

  const submitLeave = useMutation({
    mutationFn: (values: LeaveForm) =>
      apiFetch('/leaves/requests', {
        method: 'POST',
        body: JSON.stringify(values),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['leave-requests'] });
      qc.invalidateQueries({ queryKey: ['leave-balances'] });
      setErrorMsg(null);
      reset();
    },
    onError: (err) => setErrorMsg(err instanceof ApiError ? err.message : 'Request failed'),
  });

  const decideLeave = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'APPROVED' | 'REJECTED' }) =>
      apiFetch(`/leaves/requests/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['leave-requests'] });
      qc.invalidateQueries({ queryKey: ['leave-balances'] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Leave Management & Balances</h1>
        <p className="text-sm text-slate-500">
          Automatic overlap validation and transactional leave balance updates.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {balancesQ.data?.data.slice(0, 6).map((b) => (
          <div key={b.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-medium text-slate-500">
              {b.employee.firstName} {b.employee.lastName} • {b.leaveType.name}
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {Number(b.allocated) - Number(b.used)} / {b.allocated} days
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Submit Leave Request</h2>
        {errorMsg && (
          <div role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {errorMsg}
          </div>
        )}
        <form
          onSubmit={handleSubmit((v) => submitLeave.mutate(v))}
          className="mt-4 grid gap-4 sm:grid-cols-4"
        >
          <div>
            <select
              {...register('leaveTypeId')}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Select Leave Type</option>
              {typesQ.data?.data.map((lt) => (
                <option key={lt.id} value={lt.id}>
                  {lt.name} ({lt.isPaid ? 'Paid' : 'Unpaid'})
                </option>
              ))}
            </select>
            {errors.leaveTypeId && (
              <p className="mt-1 text-xs text-red-600">{errors.leaveTypeId.message}</p>
            )}
          </div>
          <div>
            <input
              type="date"
              {...register('startDate')}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <input
              type="date"
              {...register('endDate')}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <input
              placeholder="Reason"
              {...register('reason')}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            {errors.reason && (
              <p className="mt-1 text-xs text-red-600">{errors.reason.message}</p>
            )}
          </div>
          <button
            type="submit"
            disabled={submitLeave.isPending}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 sm:w-44"
          >
            {submitLeave.isPending ? 'Submitting...' : 'Submit Request'}
          </button>
        </form>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Employee</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Dates</th>
              <th className="px-4 py-3">Days</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Decision</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {requestsQ.data?.data.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3 font-medium">
                  {r.employee.firstName} {r.employee.lastName}
                </td>
                <td className="px-4 py-3">{r.leaveType.name}</td>
                <td className="px-4 py-3 text-xs">
                  {r.startDate.slice(0, 10)} → {r.endDate.slice(0, 10)}
                </td>
                <td className="px-4 py-3">{r.totalDays}</td>
                <td className="px-4 py-3">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold">
                    {r.status}
                  </span>
                </td>
                <td className="px-4 py-3 space-x-2">
                  {canApprove && r.status === 'PENDING' && (
                    <>
                      <button
                        type="button"
                        onClick={() => decideLeave.mutate({ id: r.id, status: 'APPROVED' })}
                        className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => decideLeave.mutate({ id: r.id, status: 'REJECTED' })}
                        className="rounded bg-red-600 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
