'use client';

import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';

export default function SettingsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const isAdmin = user?.role === 'ADMIN';

  const settingsQ = useQuery({
    queryKey: ['settings'],
    queryFn: () =>
      apiFetch<{
        data: Array<{ key: string; value: Record<string, unknown>; description: string | null }>;
      }>('/settings'),
  });

  const permsQ = useQuery({
    queryKey: ['permissions-matrix'],
    queryFn: () =>
      apiFetch<{ data: { roles: string[]; permissions: Record<string, string[]> } }>(
        '/settings/permissions'
      ),
  });

  const toggleAi = useMutation({
    mutationFn: (enabled: boolean) =>
      apiFetch('/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          key: 'ai.enabled',
          value: { enabled, provider: 'mock' },
          description: 'Feature flag controlling AI HR Assistant availability',
        }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['settings'] }),
  });

  const aiSetting = settingsQ.data?.data.find((s) => s.key === 'ai.enabled');
  const aiEnabled = aiSetting ? Boolean((aiSetting.value as { enabled?: boolean }).enabled) : true;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Settings & RBAC Permissions</h1>
        <p className="text-sm text-slate-500">
          Platform feature flags, payroll rounding defaults, and role-based permission matrix.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">AI HR Assistant Feature Flag</h2>
            <p className="text-xs text-slate-500">
              Enable or disable the AI HR Assistant across the organization.
            </p>
          </div>
          {isAdmin ? (
            <button
              type="button"
              onClick={() => toggleAi.mutate(!aiEnabled)}
              className={`rounded-lg px-4 py-2 text-xs font-semibold text-white ${
                aiEnabled ? 'bg-emerald-600' : 'bg-slate-600'
              }`}
            >
              {aiEnabled ? 'AI Enabled (Click to Disable)' : 'AI Disabled (Click to Enable)'}
            </button>
          ) : (
            <span className="rounded bg-slate-100 px-3 py-1 text-xs font-medium">
              {aiEnabled ? 'Enabled' : 'Disabled'}
            </span>
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-4 py-3 font-semibold text-slate-900">
          Server-Enforced RBAC Permission Matrix
        </div>
        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
          <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Permission</th>
              {permsQ.data?.data.roles.map((r) => (
                <th key={r} className="px-3 py-3 text-center">
                  {r}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {permsQ.data &&
              Object.entries(permsQ.data.data.permissions).map(([perm, allowedRoles]) => (
                <tr key={perm}>
                  <td className="px-4 py-2.5 font-mono font-medium text-slate-800">{perm}</td>
                  {permsQ.data.data.roles.map((r) => (
                    <td key={r} className="px-3 py-2.5 text-center">
                      {allowedRoles.includes(r) ? (
                        <span className="font-bold text-emerald-600">✓</span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
