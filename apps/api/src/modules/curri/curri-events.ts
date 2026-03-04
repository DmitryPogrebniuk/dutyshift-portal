import { Response } from 'express';

export interface CurriEvent {
  timestamp: string;
  callingParty: string;
  calledParty: string;
  routedTo: string;
  routedUserName: string;
  isFallback: boolean;
  responseTimeMs: number;
  clientIp: string;
  status: 'ok' | 'error';
  error?: string;
}

// Active SSE connections (admin browsers watching the live log)
const clients = new Set<Response>();

export function addCurriClient(res: Response): void {
  clients.add(res);
  res.on('close', () => clients.delete(res));
}

export function emitCurriEvent(event: CurriEvent): void {
  if (clients.size === 0) return;
  const data = `data: ${JSON.stringify(event)}\n\n`;
  for (const client of clients) {
    try {
      client.write(data);
    } catch {
      clients.delete(client);
    }
  }
}
