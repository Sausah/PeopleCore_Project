'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';

export default function DocumentsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const canCreate = user && ['ADMIN', 'HR_OFFICER'].includes(user.role);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('POLICY');
  const [minRole, setMinRole] = useState('EMPLOYEE');
  const [contentText, setContentText] = useState('');

  const docsQ = useQuery({
    queryKey: ['documents'],
    queryFn: () =>
      apiFetch<{
        data: Array<{
          id: string;
          title: string;
          category: string;
          minRole: string;
          contentText: string;
          createdAt: string;
        }>;
      }>('/documents'),
  });

  const createDoc = useMutation({
    mutationFn: () =>
      apiFetch('/documents', {
        method: 'POST',
        body: JSON.stringify({ title, category, minRole, contentText }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['documents'] });
      setTitle('');
      setContentText('');
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Employee Documents & Policy KB</h1>
        <p className="text-sm text-slate-500">
          Role-scoped documents automatically chunked and indexed in pgvector for AI RAG.
        </p>
      </div>

      {canCreate && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <h2 className="text-sm font-semibold uppercase text-slate-600">Publish & Index Document</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              placeholder="Document Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              placeholder="Category (POLICY, CONTRACT, SOP)"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={minRole}
              onChange={(e) => setMinRole(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="EMPLOYEE">Min Role: EMPLOYEE</option>
              <option value="MANAGER">Min Role: MANAGER</option>
              <option value="PAYROLL_SPECIALIST">Min Role: PAYROLL_SPECIALIST</option>
              <option value="HR_OFFICER">Min Role: HR_OFFICER</option>
              <option value="ADMIN">Min Role: ADMIN</option>
            </select>
          </div>
          <textarea
            rows={3}
            placeholder="Document policy content..."
            value={contentText}
            onChange={(e) => setContentText(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="button"
            onClick={() => createDoc.mutate()}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white"
          >
            Publish & Index
          </button>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {docsQ.data?.data.map((doc) => (
          <div key={doc.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                {doc.category}
              </span>
              <span className="rounded bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                Min Role: {doc.minRole}
              </span>
            </div>
            <h3 className="mt-2 text-lg font-semibold text-slate-900">{doc.title}</h3>
            <p className="mt-2 text-sm text-slate-600">{doc.contentText}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
