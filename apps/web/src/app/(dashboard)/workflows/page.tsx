'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, ApiError } from '@/lib/api-client';

export default function WorkflowsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const canManage = user && ['ADMIN', 'HR_OFFICER'].includes(user.role);

  const empQ = useQuery({
    queryKey: ['employees-list'],
    queryFn: () =>
      apiFetch<{ data: Array<{ id: string; firstName: string; lastName: string; employeeCode: string }> }>(
        '/employees'
      ),
  });

  const tasksQ = useQuery({
    queryKey: ['workflow-tasks'],
    queryFn: () =>
      apiFetch<{
        data: Array<{
          id: string;
          workflowType: string;
          title: string;
          assigneeRole: string;
          status: string;
          employee: { id: string; firstName: string; lastName: string; employeeCode: string; employmentStatus: string };
        }>;
      }>('/workflows/tasks'),
  });

  const initFlow = useMutation({
    mutationFn: ({ kind, empId }: { kind: 'onboarding' | 'offboarding'; empId: string }) =>
      apiFetch(`/workflows/${kind}/${empId}/init`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workflow-tasks'] });
      setFeedback('Workflow checklist initialized.');
    },
    onError: (e) => setFeedback(e instanceof ApiError ? e.message : 'Operation failed'),
  });

  const updateTask = useMutation({
    mutationFn: ({ taskId, status }: { taskId: string; status: string }) =>
      apiFetch(`/workflows/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['workflow-tasks'] }),
  });

  const finalizeOffboarding = useMutation({
    mutationFn: (empId: string) =>
      apiFetch(`/workflows/offboarding/${empId}/finalize`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workflow-tasks'] });
      setFeedback('Offboarding finalized and user access revoked.');
    },
  });

  const targetEmp = selectedEmpId || empQ.data?.data[0]?.id || '';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Onboarding & Offboarding</h1>
        <p className="text-sm text-slate-500">
          Checklist-driven lifecycle workflows with transactional access deactivation.
        </p>
      </div>

      {feedback && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm text-indigo-800">
          {feedback}
        </div>
      )}

      {canManage && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <select
            value={targetEmp}
            onChange={(e) => setSelectedEmpId(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {empQ.data?.data.map((e) => (
              <option key={e.id} value={e.id}>
                {e.employeeCode} — {e.firstName} {e.lastName}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => targetEmp && initFlow.mutate({ kind: 'onboarding', empId: targetEmp })}
            className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Start Onboarding
          </button>
          <button
            type="button"
            onClick={() => targetEmp && initFlow.mutate({ kind: 'offboarding', empId: targetEmp })}
            className="rounded-lg bg-amber-600 px-3 py-2 text-sm font-semibold text-white hover:bg-amber-700"
          >
            Start Offboarding
          </button>
          <button
            type="button"
            onClick={() => targetEmp && finalizeOffboarding.mutate(targetEmp)}
            className="rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700"
          >
            Finalize Offboarding
          </button>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Employee</th>
              <th className="px-4 py-3">Task</th>
              <th className="px-4 py-3">Assignee Role</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {tasksQ.data?.data.map((task) => (
              <tr key={task.id}>
                <td className="px-4 py-3 font-mono text-xs">{task.workflowType}</td>
                <td className="px-4 py-3">
                  {task.employee.firstName} {task.employee.lastName}
                </td>
                <td className="px-4 py-3 font-medium text-slate-900">{task.title}</td>
                <td className="px-4 py-3 text-xs text-slate-600">{task.assigneeRole}</td>
                <td className="px-4 py-3">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium">
                    {task.status}
                  </span>
                </td>
                <td className="px-4 py-3">
                  {task.status !== 'COMPLETED' && (
                    <button
                      type="button"
                      onClick={() => updateTask.mutate({ taskId: task.id, status: 'COMPLETED' })}
                      className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Mark Complete
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
