'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, ApiError } from '@/lib/api-client';

interface OrgNode {
  id: string;
  employeeCode: string;
  name: string;
  jobTitle: string;
  department: string;
  children: OrgNode[];
}

function OrgTreeBranch({ node }: { node: OrgNode }) {
  return (
    <li className="mt-2">
      <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-sm">
        <span className="font-mono text-xs text-slate-500">{node.employeeCode}</span>
        <span className="font-semibold text-slate-900">{node.name}</span>
        <span className="text-xs text-slate-500">
          {node.jobTitle} ({node.department})
        </span>
      </div>
      {node.children.length > 0 && (
        <ul className="ml-6 border-l border-slate-300 pl-4">
          {node.children.map((child) => (
            <OrgTreeBranch key={child.id} node={child} />
          ))}
        </ul>
      )}
    </li>
  );
}

export default function DepartmentsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const canManage = user && ['ADMIN', 'HR_OFFICER'].includes(user.role);

  const deptsQ = useQuery({
    queryKey: ['departments'],
    queryFn: () =>
      apiFetch<{
        data: Array<{ id: string; name: string; code: string; description?: string; _count: { employees: number } }>;
      }>('/departments'),
  });

  const orgQ = useQuery({
    queryKey: ['org-chart'],
    queryFn: () => apiFetch<{ data: OrgNode[] }>('/departments/org-chart'),
  });

  const createDept = useMutation({
    mutationFn: () =>
      apiFetch('/departments', {
        method: 'POST',
        body: JSON.stringify({ name, code }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['departments'] });
      setName('');
      setCode('');
      setError(null);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to create department'),
  });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Departments & Organization Structure</h1>
        <p className="text-sm text-slate-500">Department headcounts and live reporting hierarchy.</p>
      </div>

      {canManage && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600">
            Create Department
          </h2>
          {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
          <div className="mt-3 flex flex-wrap gap-3">
            <input
              placeholder="Department Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              placeholder="Code (e.g. MKT)"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={() => createDept.mutate()}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Add Department
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {deptsQ.data?.data.map((d) => (
          <div key={d.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <span className="font-mono text-xs text-indigo-600">{d.code}</span>
            <h3 className="mt-1 text-lg font-bold text-slate-900">{d.name}</h3>
            <p className="mt-1 text-xs text-slate-500">{d.description || 'Department unit'}</p>
            <div className="mt-3 text-sm font-semibold text-slate-700">
              {d._count.employees} employee(s)
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Organization Reporting Tree</h2>
        <ul className="mt-4">
          {orgQ.data?.data.map((root) => (
            <OrgTreeBranch key={root.id} node={root} />
          ))}
        </ul>
      </div>
    </div>
  );
}
