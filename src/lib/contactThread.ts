import { fetchCloudflareDailyVisitors } from '@/lib/cloudflareZoneAnalytics';
import { NORGESPRIS_FASTPRIS_GUIDE } from '@/lib/norgespris-fastpris';
import { readRuntimeEnv } from '@/lib/runtimeEnv';
import { getSupabaseServerClient } from '@/lib/supabaseServer';

export type ThreadRole = 'visitor' | 'assistant' | 'owner';

export type ThreadMessage = {
  id: number;
  role: ThreadRole;
  content: string;
  createdAt: string;
};

type DbMessage = {
  id: number;
  role: ThreadRole;
  content: string;
  created_at: string;
};

const XAI_API_URL = 'https://api.x.ai/v1/chat/completions';
const FALLBACK_REPLY =
  'Takk, meldingen er hos oss. Skriv gjerne mer her, så svarer jeg med en gang. En kollega kan også hoppe inn i samme tråd.';

function mapMessage(row: DbMessage): ThreadMessage {
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    createdAt: row.created_at,
  };
}

async function finishedDayContext(): Promise<string> {
  const day = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const lines: string[] = [];
  try {
    const cf = await fetchCloudflareDailyVisitors(day, day);
    const row = cf.rows.find((r) => r.date === day);
    if (row) {
      lines.push(
        `Ferdig Cloudflare-døgn ${day} (UTC, samme tall som admin «Edge unike» / «Sidevisninger» når døgnet er lukket): ${row.uniques} unike besøkende, ${row.pageViews} sidevisninger.`
      );
    }
  } catch {
    // Analytics is optional context.
  }
  try {
    const supabase = getSupabaseServerClient();
    const { data } = await supabase
      .from('salesys_daily_sales')
      .select('supplier, orders')
      .eq('sale_date', day)
      .eq('product', '__total__');
    const sales = (data || [])
      .map((row) => `${row.supplier}: ${row.orders}`)
      .join(', ');
    if (sales) {
      lines.push(`Bruttosalg ${day} fra SaleSys-cachen: ${sales}.`);
    }
  } catch {
    // Sales cache is optional context.
  }
  if (lines.length === 0) return '';
  return [
    'INTERNT TALLGRUNNLAG. Les ikke opp disse tallene med mindre den som skriver spør om trafikk, besøk eller salg.',
    ...lines,
    'Start-her-økter er en annen måler (økter på /start-her) og skal ikke blandes med edge-unike.',
  ].join('\n');
}

function systemPrompt(visitorName: string | null, internalFacts: string): string {
  const nameLine = visitorName
    ? `Personen heter ${visitorName}. Bruk navnet bare i første svar.`
    : 'Du vet ikke navnet. Ikke gjett det.';
  return `Du er Elge hos Strømsjef (stromsjef.no). Du svarer i chatten som åpnes rett etter kontaktskjemaet.

${nameLine}

Du kjenner selskapet:
- stromsjef.no drives av VKNG LTD, organisasjonsnummer HE477501, samme selskap som Elchef. E-post post@stromsjef.no.
- Strømsjef er ikke et strømselskap. Kunden får ikke faktura fra oss. Leverandøren betaler provisjon når noen tegner avtale via lenken.
- Bytte er digitalt, gratis, og den nye leverandøren sier opp den gamle. Angrerett 14 dager.
- Avtaler som faktisk kan velges nå, ligger i avtalevelgeren på /start-her. Oppgi aldri en øre-pris som ikke står i samtalen.

Fastpris mot spot, hus og hytte:
${NORGESPRIS_FASTPRIS_GUIDE}

Når noen har lavt forbruk i boligen og høyt på hytta: boligen ligger ofte under Norgespris-taket på 5 000 kWh, så avtaleprisen betyr lite der. Hytta har tak på 1 000 kWh, så det høye forbruket over taket prises etter avtalen. Der avgjøres fastpris mot spot. Det finnes ikke ett riktig valg uten forbruk og prisområde. Si det rett ut, og spør bare om det ene tallet du mangler (omtrentlig kWh på hytta, eller om de vil låse prisen).

Tone: naturlig norsk, som en rolig person som har sett dette før. Løs spørsmålet deres. Ikke selg. Ikke avslutt med «vil du se avtaler?» med mindre de ber om et konkret tilbud. Maks ett kort avsnitt, eller to hvis hus og hytte må skilles.

Hvis en kollega fra Strømsjef allerede har svart på det siste poenget, ikke gjenta dem. Legg bare til det de ikke tok.

${internalFacts}`;
}

async function elgeReply(
  history: ThreadMessage[],
  visitorName: string | null
): Promise<string> {
  const key = readRuntimeEnv('XAI_API_KEY');
  if (!key) return FALLBACK_REPLY;

  const internalFacts = await finishedDayContext();
  const messages = history.map((message) => {
    if (message.role === 'owner') {
      return {
        role: 'user' as const,
        content: `[Kollega fra Strømsjef]: ${message.content}`,
      };
    }
    return {
      role: message.role === 'assistant' ? ('assistant' as const) : ('user' as const),
      content: message.content,
    };
  });

  try {
    const res = await fetch(XAI_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: 'grok-3-latest',
        temperature: 0.4,
        stream: false,
        messages: [{ role: 'system', content: systemPrompt(visitorName, internalFacts) }, ...messages],
      }),
    });
    if (!res.ok) return FALLBACK_REPLY;
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    return text || FALLBACK_REPLY;
  } catch {
    return FALLBACK_REPLY;
  }
}

async function listMessages(threadId: string): Promise<ThreadMessage[]> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from('contact_thread_messages')
    .select('id, role, content, created_at')
    .eq('thread_id', threadId)
    .order('id', { ascending: true });
  if (error) throw new Error(error.message);
  return ((data || []) as DbMessage[]).map(mapMessage);
}

export async function startContactThread(input: {
  contactId: number | null;
  visitorName: string | null;
  visitorMessage: string;
}): Promise<{ token: string; messages: ThreadMessage[] } | null> {
  const supabase = getSupabaseServerClient();
  const token = crypto.randomUUID();
  const opening = input.visitorMessage.trim().slice(0, 4000) || 'Hei, jeg trenger hjelp med strømavtalen.';

  const { data: thread, error } = await supabase
    .from('contact_threads')
    .insert({
      contact_id: input.contactId,
      public_token: token,
      visitor_name: input.visitorName,
    })
    .select('id')
    .single();
  if (error || !thread) {
    console.error('contact thread insert', error?.message);
    return null;
  }

  const { error: visitorError } = await supabase.from('contact_thread_messages').insert({
    thread_id: thread.id,
    role: 'visitor',
    content: opening,
  });
  if (visitorError) {
    console.error('contact thread visitor message', visitorError.message);
    return null;
  }

  const soFar = await listMessages(thread.id);
  const reply = await elgeReply(soFar, input.visitorName);
  await supabase.from('contact_thread_messages').insert({
    thread_id: thread.id,
    role: 'assistant',
    content: reply,
  });
  return { token, messages: await listMessages(thread.id) };
}

export async function readContactThread(token: string): Promise<ThreadMessage[] | null> {
  const supabase = getSupabaseServerClient();
  const { data: thread } = await supabase
    .from('contact_threads')
    .select('id')
    .eq('public_token', token)
    .maybeSingle();
  if (!thread) return null;
  return listMessages(thread.id);
}

export async function continueContactThread(
  token: string,
  content: string
): Promise<ThreadMessage[] | null> {
  const text = content.trim().slice(0, 4000);
  if (!text) return null;
  const supabase = getSupabaseServerClient();
  const { data: thread } = await supabase
    .from('contact_threads')
    .select('id, visitor_name')
    .eq('public_token', token)
    .maybeSingle();
  if (!thread) return null;

  const { error } = await supabase.from('contact_thread_messages').insert({
    thread_id: thread.id,
    role: 'visitor',
    content: text,
  });
  if (error) throw new Error(error.message);

  const soFar = await listMessages(thread.id);
  const reply = await elgeReply(soFar, (thread.visitor_name as string | null) ?? null);
  await supabase.from('contact_thread_messages').insert({
    thread_id: thread.id,
    role: 'assistant',
    content: reply,
  });
  return listMessages(thread.id);
}

/** Owner reply from Telegram, matched on the contact row id in the notification. */
export async function appendOwnerReply(contactId: number, content: string): Promise<boolean> {
  const text = content.trim().slice(0, 4000);
  if (!text) return false;
  const supabase = getSupabaseServerClient();
  const { data: thread } = await supabase
    .from('contact_threads')
    .select('id')
    .eq('contact_id', contactId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!thread) return false;
  const { error } = await supabase.from('contact_thread_messages').insert({
    thread_id: thread.id,
    role: 'owner',
    content: text,
  });
  return !error;
}
