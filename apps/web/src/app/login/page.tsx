'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema } from '@peoplecore/shared';
import { z } from 'zod';
import { ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api-client';

type LoginFormValues = z.infer<typeof loginSchema>;

const DEMO_ACCOUNTS = [
  { role: 'ADMIN', email: 'admin@peoplecore.local', label: 'Admin (Aarav Mehta)' },
  { role: 'HR_OFFICER', email: 'hr@peoplecore.local', label: 'HR Officer (Elena Rostova)' },
  { role: 'MANAGER', email: 'manager@peoplecore.local', label: 'Manager (Marcus Vance)' },
  {
    role: 'PAYROLL_SPECIALIST',
    email: 'payroll@peoplecore.local',
    label: 'Payroll Specialist (Priya Nair)',
  },
  { role: 'EMPLOYEE', email: 'employee@peoplecore.local', label: 'Employee (Jordan Taylor)' },
];

const DEMO_PASSWORD = 'PeopleCore@Demo2026!';

export default function LoginPage() {
  const { user, login } = useAuth();
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  useEffect(() => {
    if (user) {
      router.replace('/');
    }
  }, [user, router]);

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    setSubmitting(true);
    try {
      await login(values.email, values.password);
      router.replace('/');
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.message);
      } else {
        setServerError('Unable to reach PeopleCore API server. Please ensure the backend is running.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoQuickSignIn = async (email: string) => {
    setValue('email', email);
    setValue('password', DEMO_PASSWORD);
    await onSubmit({ email, password: DEMO_PASSWORD });
  };

  const showDemo = process.env.NEXT_PUBLIC_SHOW_DEMO_CREDENTIALS !== 'false';

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-12">
      <div className="grid w-full max-w-4xl gap-8 rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-2xl md:grid-cols-2">
        <div className="flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
              <ShieldCheck className="h-4 w-4" />
              <span>Orion LMS Project 07 • RBAC + AI</span>
            </div>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-white">
              Sign in to PeopleCore
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              Secure enterprise HRMS with rotating refresh tokens, Decimal payroll engine, and
              role-aware LangGraph assistant.
            </p>
          </div>

          {showDemo && (
            <div className="mt-8 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-300">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Seeded Demo Accounts (1-Click Sign In)</span>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Synthetic demo password: <code className="text-slate-200">{DEMO_PASSWORD}</code>
              </p>
              <div className="mt-3 space-y-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.role}
                    type="button"
                    disabled={submitting}
                    onClick={() => handleDemoQuickSignIn(acc.email)}
                    className="flex w-full items-center justify-between rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-left text-xs text-slate-200 transition hover:border-indigo-500 hover:bg-slate-800 disabled:opacity-50"
                  >
                    <span className="font-medium">{acc.label}</span>
                    <span className="rounded bg-indigo-500/20 px-2 py-0.5 font-mono text-[11px] text-indigo-300">
                      {acc.role}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col justify-center rounded-xl bg-white p-6 text-slate-900 shadow-lg">
          <h2 className="text-xl font-semibold text-slate-900">Account Credentials</h2>
          <p className="mt-1 text-sm text-slate-500">Enter your PeopleCore email and password.</p>

          {serverError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {serverError}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4" noValidate>
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-slate-700">
                Work Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="admin@peoplecore.local"
                {...register('email')}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
              {errors.email && (
                <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-slate-700">
                Password
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••••••"
                {...register('password')}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
              {errors.password && (
                <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? 'Signing in...' : 'Sign in'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
