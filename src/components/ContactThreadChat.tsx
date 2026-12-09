'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';

export type ThreadMessage = {
  id: number;
  role: 'visitor' | 'assistant' | 'owner';
  content: string;
  createdAt: string;
};

const Panel = styled.div`
  margin-top: 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
`;

const Log = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  max-height: 420px;
  overflow-y: auto;
`;

const Bubble = styled.div<{ $role: ThreadMessage['role'] }>`
  align-self: ${(p) => (p.$role === 'visitor' ? 'flex-end' : 'flex-start')};
  max-width: 85%;
  padding: 0.75rem 0.9rem;
  border-radius: 16px;
  background: ${(p) =>
    p.$role === 'visitor' ? 'rgba(255,255,255,0.95)' : 'rgba(15, 23, 42, 0.55)'};
  color: ${(p) => (p.$role === 'visitor' ? '#0f172a' : 'white')};
  white-space: pre-wrap;
  line-height: 1.45;
`;

const Who = styled.div`
  font-size: 0.75rem;
  font-weight: 700;
  opacity: 0.75;
  margin-bottom: 0.2rem;
`;

const Composer = styled.form`
  display: flex;
  gap: 0.5rem;
`;

const Field = styled.input`
  flex: 1;
  padding: 0.75rem;
  border: none;
  border-radius: var(--radius-md);
  background: rgba(255, 255, 255, 0.95);
  color: #0f172a;
  font-size: 1rem;
`;

const Send = styled.button`
  padding: 0.75rem 1rem;
  border: none;
  border-radius: var(--radius-full);
  background: white;
  color: #0f172a;
  font-weight: 700;
  cursor: pointer;

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

const Note = styled.p`
  margin: 0;
  font-size: 0.85rem;
  color: rgba(255, 255, 255, 0.8);
`;

function label(role: ThreadMessage['role']): string {
  if (role === 'visitor') return 'Deg';
  if (role === 'owner') return 'Strømsjef';
  return 'Elge';
}

export default function ContactThreadChat({
  token,
  initialMessages,
}: {
  token: string;
  initialMessages: ThreadMessage[];
}) {
  const [messages, setMessages] = useState<ThreadMessage[]>(initialMessages);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [messages]);

  useEffect(() => {
    let stop = false;
    const pull = async () => {
      try {
        const res = await fetch(`/api/contact/thread?token=${encodeURIComponent(token)}`, {
          cache: 'no-store',
        });
        if (!res.ok || stop) return;
        const json = (await res.json()) as { messages?: ThreadMessage[] };
        if (json.messages) setMessages(json.messages);
      } catch {
        // Polling is best-effort while the tab is open.
      }
    };
    const timer = window.setInterval(pull, 4000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [token]);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setDraft('');
    try {
      const res = await fetch('/api/contact/thread', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, message: text }),
      });
      const json = (await res.json()) as { messages?: ThreadMessage[] };
      if (res.ok && json.messages) setMessages(json.messages);
    } finally {
      setSending(false);
    }
  };

  return (
    <Panel>
      <Log ref={logRef}>
        {messages.map((message) => (
          <Bubble key={message.id} $role={message.role}>
            <Who>{label(message.role)}</Who>
            {message.content}
          </Bubble>
        ))}
      </Log>
      <Composer onSubmit={onSubmit}>
        <Field
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Skriv et svar…"
          aria-label="Svar"
          disabled={sending}
        />
        <Send type="submit" disabled={sending || !draft.trim()}>
          {sending ? 'Svarer…' : 'Send'}
        </Send>
      </Composer>
      <Note>Meldingen er også sendt til oss. En kollega kan svare i samme tråd.</Note>
    </Panel>
  );
}
