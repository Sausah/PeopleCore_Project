'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';

export default function AuditLogsPage() {
  const [actionFilter, setActionFilter] = useState('');

  const logsQ = useQuery({
    queryKey: ['audit-logs', actionFilter],
    queryFn: () => {
      const qs = actionFilter ? `?action=${encodeURIComponent(actionFilter)}` : '';
      return apiFetch<{
        data: Array<{
          id: string;
          action: string;
          actorRole: string | null;
          resourceType: string;
          resourceId: string | null;
          metadata: Record<string, unknown>;
          createdAt: string;
          actor: { email: string } | null;
        }>;
      }>(`/audit-logs${qs}`);
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Audit Logs</h1>
          <p className="text-sm text-slate-500">
            Immutable security, payroll, leave, and AI compliance trail.
          </p>
        </div>
        <input
          placeholder="Filter by action (e.g. AUTH, PAYROLL, AI)..."
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="w-72 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
          <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Resource</th>
              <th className="px-4 py-3">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logsQ.data?.data.map((log) => (
              <tr key={log.id}>
                <td className="px-4 py-3 text-slate-500">
                  {new Date(log.createdAt).toLocaleString()}
                </td>
                <td className="px-4 py-3 font-mono font-semibold text-indigo-700">{log.action}</td>
                <td className="px-4 py-3">
                  {log.actor?.email || 'System'} ({log.actorRole || 'N/A'})
                </td>
                <td className="px-4 py-3">
                  {log.resourceType} {log.resourceId ? `(${log.resourceId.slice(0, 8)}...)` : ''}
                </td>
                <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                  {JSON.stringify(log.metadata)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
