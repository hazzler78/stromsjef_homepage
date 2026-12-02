-- Visitor chat after the contact form. Service role only; the public token is checked in the API.

CREATE TABLE IF NOT EXISTS public.contact_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id integer,
  public_token text NOT NULL UNIQUE,
  visitor_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.contact_thread_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thread_id uuid NOT NULL REFERENCES public.contact_threads(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('visitor', 'assistant', 'owner')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS contact_threads_contact_id_idx
  ON public.contact_threads (contact_id, created_at DESC);
CREATE INDEX IF NOT EXISTS contact_thread_messages_thread_id_idx
  ON public.contact_thread_messages (thread_id, id);

ALTER TABLE public.contact_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_thread_messages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.contact_threads FROM anon, authenticated;
REVOKE ALL ON public.contact_thread_messages FROM anon, authenticated;
