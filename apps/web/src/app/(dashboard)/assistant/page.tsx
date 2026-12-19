'use client';

import React, { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send, Square, ThumbsDown, ThumbsUp, CheckCircle2 } from 'lucide-react';
import { API_BASE_URL, apiFetch, getStoredTokens } from '@/lib/api-client';

interface Citation {
  docId: string;
  title: string;
  citation: string;
}

interface PendingApproval {
  actionId: string;
  type: string;
  title: string;
  payload: {
    startDate: string;
    endDate: string;
    reason: string;
  };
}

interface ChatMsg {
  id?: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: Citation[];
  pendingApproval?: PendingApproval | null;
  feedback?: 'UP' | 'DOWN' | null;
}

export default function AssistantPage() {
  const qc = useQueryClient();
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [approvedIds, setApprovedIds] = useState<Record<string, boolean>>({});
  const abortRef = useRef<AbortController | null>(null);

  const convsQ = useQuery({
    queryKey: ['ai-conversations'],
    queryFn: () =>
      apiFetch<{ data: Array<{ id: string; title: string; updatedAt: string }> }>(
        '/ai/conversations'
      ),
  });

  const loadConversation = async (id: string) => {
    setConversationId(id);
    setErrorMsg(null);
    const res = await apiFetch<{
      data: Array<{
        id: string;
        role: 'user' | 'assistant';
        content: string;
        citations?: Citation[];
        feedback?: 'UP' | 'DOWN' | null;
      }>;
    }>(`/ai/conversations/${id}/messages`);
    setMessages(res.data);
  };

  const sendFeedback = useMutation({
    mutationFn: ({ id, rating }: { id: string; rating: 'UP' | 'DOWN' }) =>
      apiFetch(`/ai/messages/${id}/feedback`, {
        method: 'POST',
        body: JSON.stringify({ rating }),
      }),
    onSuccess: (_, vars) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === vars.id ? { ...m, feedback: vars.rating } : m))
      );
    },
  });

  const approveDraftLeave = useMutation({
    mutationFn: (pending: PendingApproval) =>
      apiFetch('/ai/approvals/leave-draft', {
        method: 'POST',
        body: JSON.stringify({
          actionId: pending.actionId,
          startDate: pending.payload.startDate,
          endDate: pending.payload.endDate,
          reason: pending.payload.reason,
        }),
      }),
    onSuccess: (_, pending) => {
      setApprovedIds((prev) => ({ ...prev, [pending.actionId]: true }));
    },
    onError: (e) => setErrorMsg((e as Error).message),
  });

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const prompt = input.trim();
    if (!prompt || streaming) return;

    setInput('');
    setErrorMsg(null);
    setStreaming(true);

    setMessages((prev) => [
      ...prev,
      { role: 'user', content: prompt },
      { role: 'assistant', content: '' },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const { accessToken } = getStoredTokens();
      const resp = await fetch(`${API_BASE_URL}/ai/chat/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          conversationId: conversationId || undefined,
          message: prompt,
        }),
        signal: controller.signal,
      });

      if (!resp.ok) {
        const errJson = await resp.json().catch(() => ({}));
        throw new Error(errJson?.error?.message || `HTTP ${resp.status}`);
      }

      const reader = resp.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const ev of events) {
          const line = ev.trim();
          if (!line.startsWith('data: ')) continue;
          const payload = JSON.parse(line.slice(6));

          if (payload.type === 'chunk') {
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              copy[copy.length - 1] = { ...last, content: last.content + payload.text };
              return copy;
            });
          } else if (payload.type === 'done') {
            setConversationId(payload.conversationId);
            qc.invalidateQueries({ queryKey: ['ai-conversations'] });
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              copy[copy.length - 1] = {
                ...last,
                id: payload.messageId,
                citations: payload.citations,
                pendingApproval: payload.pendingApproval,
              };
              return copy;
            });
          }
        }
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setMessages((prev) => {
          const copy = [...prev];
          const last = copy[copy.length - 1];
          copy[copy.length - 1] = {
            ...last,
            content: last.content + '\n\n[Generation cancelled by user]',
          };
          return copy;
        });
      } else {
        setErrorMsg((err as Error).message || 'AI Assistant error');
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Conversations</h2>
          <button
            type="button"
            onClick={() => {
              setConversationId(null);
              setMessages([]);
            }}
            className="text-xs font-medium text-indigo-600"
          >
            + New
          </button>
        </div>
        <div className="mt-3 space-y-1.5">
          {convsQ.data?.data.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => loadConversation(c.id)}
              className={`block w-full truncate rounded-lg px-3 py-2 text-left text-xs ${
                conversationId === c.id
                  ? 'bg-indigo-50 font-semibold text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {c.title}
            </button>
          ))}
        </div>
      </div>

      <div className="flex h-[75vh] flex-col rounded-xl border border-slate-200 bg-white shadow-sm lg:col-span-3">
        <div className="border-b border-slate-200 px-5 py-3">
          <h1 className="text-lg font-bold text-slate-900">AI HR Assistant</h1>
          <p className="text-xs text-slate-500">
            LangGraph stateful orchestration • Role-aware pgvector RAG • Permission-checked MCP tools
          </p>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 p-6 text-sm text-slate-500">
              Try asking:
              <ul className="mt-2 list-disc pl-5 space-y-1">
                <li>&ldquo;What is our annual leave and overnight shift policy?&rdquo;</li>
                <li>&ldquo;What is my leave balance?&rdquo;</li>
                <li>&ldquo;Draft leave request for next week&rdquo;</li>
              </ul>
            </div>
          )}

          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`rounded-xl p-4 text-sm ${
                m.role === 'user'
                  ? 'ml-auto max-w-xl bg-indigo-600 text-white'
                  : 'max-w-2xl border border-slate-200 bg-slate-50 text-slate-800'
              }`}
            >
              <div className="whitespace-pre-wrap">{m.content || (streaming ? 'Thinking...' : '')}</div>

              {m.citations && m.citations.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {m.citations.map((c, ci) => (
                    <span
                      key={ci}
                      className="rounded bg-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-800"
                    >
                      {c.title} {c.citation}
                    </span>
                  ))}
                </div>
              )}

              {m.pendingApproval && (
                <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                  <div className="font-semibold">{m.pendingApproval.title}</div>
                  <div className="mt-1">
                    {m.pendingApproval.payload.startDate} → {m.pendingApproval.payload.endDate} (
                    {m.pendingApproval.payload.reason})
                  </div>
                  {approvedIds[m.pendingApproval.actionId] ? (
                    <div className="mt-2 inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" /> Approved & Submitted
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => approveDraftLeave.mutate(m.pendingApproval!)}
                      className="mt-2 rounded bg-amber-600 px-3 py-1 font-semibold text-white hover:bg-amber-700"
                    >
                      Approve Action
                    </button>
                  )}
                </div>
              )}

              {m.role === 'assistant' && m.id && (
                <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
                  <button
                    type="button"
                    aria-label="Helpful response"
                    onClick={() => sendFeedback.mutate({ id: m.id!, rating: 'UP' })}
                    className={`rounded p-1 hover:bg-slate-200 ${
                      m.feedback === 'UP' ? 'text-emerald-600' : ''
                    }`}
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Unhelpful response"
                    onClick={() => sendFeedback.mutate({ id: m.id!, rating: 'DOWN' })}
                    className={`rounded p-1 hover:bg-slate-200 ${
                      m.feedback === 'DOWN' ? 'text-red-600' : ''
                    }`}
                  >
                    <ThumbsDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {errorMsg && (
          <div className="mx-5 mb-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSend} className="flex gap-2 border-t border-slate-200 p-4">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask PeopleCore AI HR Assistant..."
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          />
          {streaming ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white"
            >
              <Square className="h-4 w-4" /> Cancel
            </button>
          ) : (
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Send className="h-4 w-4" /> Send
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
