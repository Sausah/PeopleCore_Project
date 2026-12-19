'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';

export default function ReviewsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const canCreate = user && ['ADMIN', 'HR_OFFICER', 'MANAGER'].includes(user.role);
  const [selfNotes, setSelfNotes] = useState<Record<string, string>>({});
  const [mgrNotes, setMgrNotes] = useState<Record<string, string>>({});

  const reviewsQ = useQuery({
    queryKey: ['reviews'],
    queryFn: () =>
      apiFetch<{
        data: Array<{
          id: string;
          cycleName: string;
          rating: number | null;
          goalsSummary: string;
          selfAssessment: string | null;
          managerFeedback: string | null;
          status: string;
          employee: { id: string; firstName: string; lastName: string };
        }>;
      }>('/reviews'),
  });

  const updateReview = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch(`/reviews/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['reviews'] }),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Performance Reviews</h1>
        <p className="text-sm text-slate-500">
          Review cycles, self-assessments, and manager evaluations.
        </p>
      </div>

      <div className="space-y-4">
        {reviewsQ.data?.data.map((r) => (
          <div key={r.id} className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  {r.employee.firstName} {r.employee.lastName} — {r.cycleName}
                </h2>
                <p className="text-sm text-slate-600">{r.goalsSummary}</p>
              </div>
              <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                {r.status} {r.rating ? `• ${r.rating}/5` : ''}
              </span>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg bg-slate-50 p-3 text-sm">
                <div className="font-semibold text-slate-700">Self Assessment</div>
                <p className="mt-1 text-slate-600">{r.selfAssessment || 'Pending submission'}</p>
                {user?.employee?.id === r.employee.id && r.status === 'DRAFT' && (
                  <div className="mt-2 flex gap-2">
                    <input
                      placeholder="Write self assessment..."
                      value={selfNotes[r.id] || ''}
                      onChange={(e) => setSelfNotes({ ...selfNotes, [r.id]: e.target.value })}
                      className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateReview.mutate({
                          id: r.id,
                          payload: { selfAssessment: selfNotes[r.id], status: 'SELF_SUBMITTED' },
                        })
                      }
                      className="rounded bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white"
                    >
                      Submit
                    </button>
                  </div>
                )}
              </div>

              <div className="rounded-lg bg-slate-50 p-3 text-sm">
                <div className="font-semibold text-slate-700">Manager Feedback</div>
                <p className="mt-1 text-slate-600">{r.managerFeedback || 'Pending review'}</p>
                {canCreate && r.status !== 'FINALIZED' && (
                  <div className="mt-2 flex gap-2">
                    <input
                      placeholder="Manager feedback..."
                      value={mgrNotes[r.id] || ''}
                      onChange={(e) => setMgrNotes({ ...mgrNotes, [r.id]: e.target.value })}
                      className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateReview.mutate({
                          id: r.id,
                          payload: {
                            managerFeedback: mgrNotes[r.id] || 'Meets expectations',
                            rating: 4,
                            status: 'FINALIZED',
                          },
                        })
                      }
                      className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
                    >
                      Finalize
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
