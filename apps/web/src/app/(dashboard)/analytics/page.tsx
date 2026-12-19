'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';

interface AnalyticsOverview {
  totalHeadcount: number;
  statusBreakdown: Record<string, number>;
  headcountByDepartment: Array<{ department: string; headcount: number }>;
  attendanceMetrics: {
    totalSessions: number;
    totalWorkedHours: number;
    totalOvertimeHours: number;
  };
  leaveSummary: Record<string, number>;
  payrollSummary: {
    approvedRuns: number;
    totalApprovedGross: string;
    totalApprovedNet: string;
  } | null;
}

export default function AnalyticsPage() {
  const analyticsQ = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: () => apiFetch<{ data: AnalyticsOverview; source: string }>('/analytics/overview'),
  });

  if (analyticsQ.isLoading) return <div className="text-sm text-slate-500">Loading analytics...</div>;
  if (analyticsQ.error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {(analyticsQ.error as Error).message}
      </div>
    );
  }

  const data = analyticsQ.data!.data;
  const maxDept = Math.max(1, ...data.headcountByDepartment.map((d) => d.headcount));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Workforce Analytics</h1>
          <p className="text-sm text-slate-500">
            Role-restricted headcount, attendance, leave, and payroll cost metrics.
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 font-mono text-xs text-slate-600">
          Source: {analyticsQ.data?.source}
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-sm text-slate-500">Total Active Workforce</div>
          <div className="mt-1 text-3xl font-bold text-slate-900">{data.totalHeadcount}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-sm text-slate-500">Total Worked / Overtime</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {data.attendanceMetrics.totalWorkedHours}h /{' '}
            <span className="text-indigo-600">{data.attendanceMetrics.totalOvertimeHours}h OT</span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-sm text-slate-500">Approved Payroll Disbursed (Mock)</div>
          <div className="mt-1 text-2xl font-bold text-emerald-700">
            {data.payrollSummary ? `$${data.payrollSummary.totalApprovedNet}` : 'Restricted'}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Headcount by Department</h2>
        <div className="mt-4 space-y-3">
          {data.headcountByDepartment.map((d) => (
            <div key={d.department} className="space-y-1">
              <div className="flex justify-between text-sm">
                <span className="font-medium text-slate-700">{d.department}</span>
                <span className="font-semibold text-slate-900">{d.headcount}</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-indigo-600"
                  style={{ width: `${(d.headcount / maxDept) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
