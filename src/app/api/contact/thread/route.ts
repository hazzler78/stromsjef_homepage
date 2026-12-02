import { NextRequest, NextResponse } from 'next/server';
import { continueContactThread, readContactThread } from '@/lib/contactThread';

export const runtime = 'edge';

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token')?.trim() || '';
  if (!token) {
    return NextResponse.json({ error: 'Mangler tråd' }, { status: 400 });
  }
  try {
    const messages = await readContactThread(token);
    if (!messages) {
      return NextResponse.json({ error: 'Ukjent tråd' }, { status: 404 });
    }
    return NextResponse.json({ messages });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Kunne ikke lese tråden';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let body: { token?: string; message?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Ugyldig JSON' }, { status: 400 });
  }
  const token = body.token?.trim() || '';
  const message = body.message?.trim() || '';
  if (!token || !message) {
    return NextResponse.json({ error: 'Mangler melding' }, { status: 400 });
  }
  try {
    const messages = await continueContactThread(token, message);
    if (!messages) {
      return NextResponse.json({ error: 'Ukjent tråd' }, { status: 404 });
    }
    return NextResponse.json({ messages });
  } catch (error) {
    const text = error instanceof Error ? error.message : 'Kunne ikke svare';
    return NextResponse.json({ error: text }, { status: 500 });
  }
}
