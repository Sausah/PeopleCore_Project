'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, ApiError } from '@/lib/api-client';

export default function PayrollPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const canRunPayroll = user && ['ADMIN', 'PAYROLL_SPECIALIST'].includes(user.role);
  const [periodName, setPeriodName] = useState('2027-01 Monthly Cycle');
  const [startDate, setStartDate] = useState('2027-01-01');
  const [endDate, setEndDate] = useState('2027-01-31');
  const [roundingMode, setRoundingMode] = useState<'ROUND_HALF_UP' | 'ROUND_HALF_EVEN'>(
    'ROUND_HALF_UP'
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [mockCsv, setMockCsv] = useState<string | null>(null);

  const periodsQ = useQuery({
    queryKey: ['payroll-periods'],
    enabled: Boolean(user && ['ADMIN', 'PAYROLL_SPECIALIST', 'HR_OFFICER'].includes(user.role)),
    queryFn: () =>
      apiFetch<{
        data: Array<{
          id: string;
          name: string;
          startDate: string;
          endDate: string;
          status: string;
          runs: Array<{
            id: string;
            status: string;
            totalGross: string;
            totalNet: string;
            employeeCount: number;
            roundingMode: string;
          }>;
        }>;
      }>('/payroll/periods'),
  });

  const payslipsQ = useQuery({
    queryKey: ['payslips'],
    queryFn: () =>
      apiFetch<{
        data: Array<{
          id: string;
          basicSalary: string;
          allowances: string;
          overtimePay: string;
          unpaidLeaveDeduction: string;
          deductions: string;
          grossPay: string;
          netPay: string;
          payrollPeriod: { name: string };
          employee: { firstName: string; lastName: string; employeeCode: string };
        }>;
      }>('/payslips'),
  });

  const createPeriod = useMutation({
    mutationFn: () =>
      apiFetch('/payroll/periods', {
        method: 'POST',
        body: JSON.stringify({ name: periodName, startDate, endDate }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payroll-periods'] });
      setStatusMsg('Payroll period created.');
    },
    onError: (e) => setStatusMsg(e instanceof ApiError ? e.message : 'Failed to create period'),
  });

  const runPayroll = useMutation({
    mutationFn: (payrollPeriodId: string) =>
      apiFetch('/payroll/runs', {
        method: 'POST',
        body: JSON.stringify({ payrollPeriodId, roundingMode }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payroll-periods'] });
      qc.invalidateQueries({ queryKey: ['payslips'] });
      setStatusMsg('Payroll calculated via Python Decimal engine and awaiting human approval.');
    },
    onError: (e) => setStatusMsg(e instanceof ApiError ? e.message : 'Payroll run failed'),
  });

  const approveRun = useMutation({
    mutationFn: (runId: string) => apiFetch(`/payroll/runs/${runId}/approve`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payroll-periods'] });
      setStatusMsg('Payroll run approved and period locked.');
    },
  });

  const exportMock = useMutation({
    mutationFn: (runId: string) =>
      apiFetch<{ data: { csv: string; disclaimer: string } }>(
        `/payroll/runs/${runId}/export-mock`,
        { method: 'POST' }
      ),
    onSuccess: (res) => {
      setMockCsv(res.data.csv);
      setStatusMsg(res.data.disclaimer);
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Payroll Runs & Payslips</h1>
        <p className="text-sm text-slate-500">
          Python Decimal calculation engine • Idempotent runs • Human approval gate • Mock exports
          only.
        </p>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm text-indigo-800">
          {statusMsg}
        </div>
      )}

      {canRunPayroll && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            <input
              value={periodName}
              onChange={(e) => setPeriodName(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={roundingMode}
              onChange={(e) =>
                setRoundingMode(e.target.value as 'ROUND_HALF_UP' | 'ROUND_HALF_EVEN')
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="ROUND_HALF_UP">ROUND_HALF_UP</option>
              <option value="ROUND_HALF_EVEN">ROUND_HALF_EVEN</option>
            </select>
            <button
              type="button"
              onClick={() => createPeriod.mutate()}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50"
            >
              Create Period
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {periodsQ.data?.data.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-4 py-3">
                <div>
                  <div className="font-semibold text-slate-900">{p.name}</div>
                  <div className="text-xs text-slate-500">
                    {p.startDate.slice(0, 10)} → {p.endDate.slice(0, 10)} • Status: {p.status}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {p.runs.length === 0 && (
                    <button
                      type="button"
                      onClick={() => runPayroll.mutate(p.id)}
                      className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      Run Payroll
                    </button>
                  )}
                  {p.runs.map((run) => (
                    <div key={run.id} className="flex items-center gap-2">
                      <span className="text-xs font-medium text-slate-700">
                        Net: ${run.totalNet} ({run.status})
                      </span>
                      {run.status === 'PENDING_APPROVAL' && (
                        <button
                          type="button"
                          onClick={() => approveRun.mutate(run.id)}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          Approve & Lock
                        </button>
                      )}
                      {run.status === 'APPROVED' && (
                        <button
                          type="button"
                          onClick={() => exportMock.mutate(run.id)}
                          className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          Generate Mock CSV
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {mockCsv && (
        <div className="rounded-xl border border-slate-200 bg-slate-900 p-4 text-xs text-slate-100">
          <div className="mb-2 font-semibold text-amber-300">
            SYNTHETIC MOCK BANK EXPORT (NEVER REAL TRANSFERS)
          </div>
          <pre className="overflow-x-auto">{mockCsv}</pre>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-4 py-3 font-semibold text-slate-900">
          Payslips
        </div>
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Period</th>
              <th className="px-4 py-3">Employee</th>
              <th className="px-4 py-3">Basic</th>
              <th className="px-4 py-3">Allowances</th>
              <th className="px-4 py-3">Overtime</th>
              <th className="px-4 py-3">Deductions</th>
              <th className="px-4 py-3">Gross</th>
              <th className="px-4 py-3">Net Pay</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {payslipsQ.data?.data.map((ps) => (
              <tr key={ps.id}>
                <td className="px-4 py-3">{ps.payrollPeriod.name}</td>
                <td className="px-4 py-3 font-medium">
                  {ps.employee.firstName} {ps.employee.lastName}
                </td>
                <td className="px-4 py-3">${ps.basicSalary}</td>
                <td className="px-4 py-3">${ps.allowances}</td>
                <td className="px-4 py-3">${ps.overtimePay}</td>
                <td className="px-4 py-3">${ps.deductions}</td>
                <td className="px-4 py-3">${ps.grossPay}</td>
                <td className="px-4 py-3 font-bold text-emerald-700">${ps.netPay}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
