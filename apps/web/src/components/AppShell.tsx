'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  Bot,
  Building2,
  CalendarDays,
  ClipboardCheck,
  Clock,
  DollarSign,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldAlert,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard, roles: null },
  { href: '/employees', label: 'Directory', icon: Users, roles: null },
  { href: '/departments', label: 'Org & Departments', icon: Building2, roles: null },
  { href: '/workflows', label: 'On/Offboarding', icon: ClipboardCheck, roles: null },
  { href: '/attendance', label: 'Attendance & Shifts', icon: Clock, roles: null },
  { href: '/leaves', label: 'Leave Management', icon: CalendarDays, roles: null },
  { href: '/compensation', label: 'Compensation', icon: Wallet, roles: null },
  { href: '/payroll', label: 'Payroll & Payslips', icon: DollarSign, roles: null },
  { href: '/reviews', label: 'Performance Reviews', icon: TrendingUp, roles: null },
  { href: '/documents', label: 'Documents & Policies', icon: FileText, roles: null },
  {
    href: '/analytics',
    label: 'Workforce Analytics',
    icon: Activity,
    roles: ['ADMIN', 'HR_OFFICER', 'PAYROLL_SPECIALIST', 'MANAGER'],
  },
  { href: '/assistant', label: 'AI HR Assistant', icon: Bot, roles: null },
  {
    href: '/audit-logs',
    label: 'Audit Logs',
    icon: ShieldAlert,
    roles: ['ADMIN', 'HR_OFFICER'],
  },
  { href: '/settings', label: 'Settings & RBAC', icon: Settings, roles: null },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.roles || (user && item.roles.includes(user.role))
  );

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 transform bg-slate-900 text-slate-100 transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
          <Link href="/" className="flex items-center gap-2 font-bold tracking-tight text-white">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm">
              PC
            </span>
            <span>PeopleCore</span>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded p-1 text-slate-400 hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1 p-3" aria-label="Main Navigation">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-md p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-sm font-medium text-slate-500">
              Enterprise HRMS Platform
            </span>
          </div>

          {user && (
            <div className="flex items-center gap-4">
              <div className="text-right">
                <div className="text-sm font-semibold text-slate-900">
                  {user.employee
                    ? `${user.employee.firstName} ${user.employee.lastName}`
                    : user.email}
                </div>
                <div className="flex items-center justify-end gap-2">
                  <span className="inline-flex items-center rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                    {user.role}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign out</span>
              </button>
            </div>
          )}
        </header>

        <main className="flex-1 p-4 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
