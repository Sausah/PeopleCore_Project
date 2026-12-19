'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Bot, CalendarDays, Clock, DollarSign, Users } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';

export default function DashboardPage() {
  const { user } = useAuth();

  const employeesQ = useQuery({
    queryKey: ['employees-summary'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; employmentStatus: string }> }>('/employees'),
  });

  const balancesQ = useQuery({
    queryKey: ['my-leave-balances'],
    queryFn: () =>
      apiFetch<{
        data: Array<{
          id: string;
          allocated: string;
          used: string;
          leaveType: { name: string; code: string };
        }>;
      }>('/leaves/balances'),
  });

  const attendanceQ = useQuery({
    queryKey: ['recent-attendance'],
    queryFn: () =>
      apiFetch<{
        data: Array<{ id: string; clockIn: string; clockOut: string | null; workedMinutes: number }>;
      }>('/attendance'),
  });

  const activeEmployees =
    employeesQ.data?.data.filter((e) => e.employmentStatus !== 'TERMINATED').length ?? 0;
  const openSession = attendanceQ.data?.data.find((a) => !a.clockOut);
  const annualBalance = balancesQ.data?.data.find((b) => b.leaveType.code === 'ANNUAL');
  const annualRemaining = annualBalance
    ? Number(annualBalance.allocated) - Number(annualBalance.used)
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Welcome back, {user?.employee?.firstName || user?.email}
          </h1>
          <p className="text-sm text-slate-500">
            {user?.employee?.jobTitle || user?.role} •{' '}
            {user?.employee?.department?.name || user?.employee?.departmentName || 'PeopleCore'}
          </p>
        </div>
        <Link
          href="/assistant"
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
        >
          <Bot className="h-4 w-4" />
          <span>Ask AI HR Assistant</span>
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-sm font-medium">Active Directory</span>
            <Users className="h-5 w-5 text-indigo-600" />
          </div>
          <div className="mt-2 text-3xl font-bold text-slate-900">{activeEmployees}</div>
          <Link href="/employees" className="mt-2 inline-block text-xs font-medium text-indigo-600">
            View employees →
          </Link>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-sm font-medium">Shift Status</span>
            <Clock className="h-5 w-5 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {openSession ? 'Clocked In' : 'Off Shift'}
          </div>
          <Link href="/attendance" className="mt-2 inline-block text-xs font-medium text-indigo-600">
            Manage attendance →
          </Link>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-sm font-medium">Annual Leave Balance</span>
            <CalendarDays className="h-5 w-5 text-amber-600" />
          </div>
          <div className="mt-2 text-3xl font-bold text-slate-900">{annualRemaining}d</div>
          <Link href="/leaves" className="mt-2 inline-block text-xs font-medium text-indigo-600">
            Request leave →
          </Link>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-sm font-medium">Payroll & Payslips</span>
            <DollarSign className="h-5 w-5 text-sky-600" />
          </div>
          <div className="mt-2 text-lg font-semibold text-slate-900">Decimal Engine Ready</div>
          <Link href="/payroll" className="mt-2 inline-block text-xs font-medium text-indigo-600">
            Open payroll →
          </Link>
        </div>
      </div>
    </div>
  );
}
