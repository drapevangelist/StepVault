import type { IncomingMessage, ServerResponse } from 'http';
import { createApiApp } from '../server/app.ts';

const { app } = createApiApp();

function normalizeVercelApiUrl(rawUrl: string | undefined): string {
  const input = rawUrl || '/api';
  const parsed = new URL(input, 'http://localhost');
  const vercelPath = parsed.searchParams.get('__vercel_path');

  if (vercelPath !== null) {
    parsed.searchParams.delete('__vercel_path');
    const cleanedPath = vercelPath.replace(/^\/+/, '');
    const nextPathname = cleanedPath ? `/api/${cleanedPath}` : '/api';
    const nextSearch = parsed.searchParams.toString();
    return nextSearch ? `${nextPathname}?${nextSearch}` : nextPathname;
  }

  if (!parsed.pathname.startsWith('/api')) {
    const cleanedPath = parsed.pathname.replace(/^\/+/, '');
    const nextPathname = cleanedPath ? `/api/${cleanedPath}` : '/api';
    return `${nextPathname}${parsed.search}`;
  }

  return `${parsed.pathname}${parsed.search}`;
}

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  req.url = normalizeVercelApiUrl(req.url);
  app(req as unknown as Parameters<typeof app>[0], res as unknown as Parameters<typeof app>[1]);
}
