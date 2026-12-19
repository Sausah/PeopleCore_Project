'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, ApiError } from '@/lib/api-client';

export default function AttendancePage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [selectedShiftId, setSelectedShiftId] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [newShift, setNewShift] = useState({
    name: '',
    code: '',
    startTime: '08:00',
    endTime: '16:00',
    isOvernight: false,
  });

  const shiftsQ = useQuery({
    queryKey: ['shifts'],
    queryFn: () =>
      apiFetch<{
        data: Array<{
          id: string;
          name: string;
          code: string;
          startTime: string;
          endTime: string;
          isOvernight: boolean;
          standardMinutes: number;
        }>;
      }>('/shifts'),
  });

  const attendanceQ = useQuery({
    queryKey: ['attendance'],
    queryFn: () =>
      apiFetch<{
        data: Array<{
          id: string;
          clockIn: string;
          clockOut: string | null;
          workedMinutes: number;
          overtimeMinutes: number;
          isOvernight: boolean;
          shift: { name: string; code: string };
          employee: { firstName: string; lastName: string; employeeCode: string };
        }>;
      }>('/attendance'),
  });

  const clockIn = useMutation({
    mutationFn: () => {
      const shiftId = selectedShiftId || shiftsQ.data?.data[0]?.id;
      return apiFetch('/attendance/clock-in', {
        method: 'POST',
        body: JSON.stringify({ shiftId }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['attendance'] });
      setError(null);
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Clock-in failed'),
  });

  const clockOut = useMutation({
    mutationFn: () =>
      apiFetch('/attendance/clock-out', {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['attendance'] });
      setError(null);
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Clock-out failed'),
  });

  const createShift = useMutation({
    mutationFn: () =>
      apiFetch('/shifts', {
        method: 'POST',
        body: JSON.stringify(newShift),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['shifts'] });
      setNewShift({ name: '', code: '', startTime: '08:00', endTime: '16:00', isOvernight: false });
    },
  });

  const canCreateShift = user && ['ADMIN', 'HR_OFFICER'].includes(user.role);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Attendance & Shift Management</h1>
        <p className="text-sm text-slate-500">
          Supports standard and overnight midnight-crossing shifts with automatic overtime tracking.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <select
          value={selectedShiftId || shiftsQ.data?.data[0]?.id || ''}
          onChange={(e) => setSelectedShiftId(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          {shiftsQ.data?.data.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.startTime} - {s.endTime}
              {s.isOvernight ? ' • Overnight' : ''})
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => clockIn.mutate()}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Clock In
        </button>
        <button
          type="button"
          onClick={() => clockOut.mutate()}
          className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900"
        >
          Clock Out
        </button>
      </div>

      {canCreateShift && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase text-slate-600">Add Shift Template</h2>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <input
              placeholder="Shift Name"
              value={newShift.name}
              onChange={(e) => setNewShift({ ...newShift, name: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              placeholder="Code"
              value={newShift.code}
              onChange={(e) => setNewShift({ ...newShift, code: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              placeholder="Start HH:MM"
              value={newShift.startTime}
              onChange={(e) => setNewShift({ ...newShift, startTime: e.target.value })}
              className="w-28 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              placeholder="End HH:MM"
              value={newShift.endTime}
              onChange={(e) => setNewShift({ ...newShift, endTime: e.target.value })}
              className="w-28 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={newShift.isOvernight}
                onChange={(e) => setNewShift({ ...newShift, isOvernight: e.target.checked })}
              />
              Overnight
            </label>
            <button
              type="button"
              onClick={() => createShift.mutate()}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white"
            >
              Create Shift
            </button>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Employee</th>
              <th className="px-4 py-3">Shift</th>
              <th className="px-4 py-3">Clock In</th>
              <th className="px-4 py-3">Clock Out</th>
              <th className="px-4 py-3">Worked</th>
              <th className="px-4 py-3">Overtime</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {attendanceQ.data?.data.map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-3 font-medium">
                  {a.employee.firstName} {a.employee.lastName}
                </td>
                <td className="px-4 py-3">
                  {a.shift.name}{' '}
                  {a.isOvernight && (
                    <span className="ml-1 rounded bg-purple-100 px-1.5 py-0.5 text-[11px] font-medium text-purple-700">
                      Overnight
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-xs">{new Date(a.clockIn).toLocaleString()}</td>
                <td className="px-4 py-3 text-xs">
                  {a.clockOut ? new Date(a.clockOut).toLocaleString() : 'Active'}
                </td>
                <td className="px-4 py-3">{a.workedMinutes} min</td>
                <td className="px-4 py-3 font-semibold text-indigo-600">
                  {a.overtimeMinutes} min
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
