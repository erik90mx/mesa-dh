import { createHash } from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import type { User } from '../shared/types.ts';
import { HttpError } from './http.ts';

export interface AppEnv {
  Variables: {
    user: User | null;
  };
}

export type SessionResolver = (c: Context) => Promise<User | null> | User | null;

export interface AuthOptions {
  gameUrl: string;
  fetch?: typeof fetch;
  ttlMs?: number;
  now?: () => number;
  resolve?: SessionResolver;
}

export interface AuthService {
  resolve(c: Context): Promise<User | null>;
  clearCache(): void;
  attach: MiddlewareHandler<AppEnv>;
  requireUser: MiddlewareHandler<AppEnv>;
}

interface CacheEntry {
  user: User | null;
  expires: number;
}

function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const cut = part.indexOf('=');
    if (cut < 0) continue;
    const key = part.slice(0, cut).trim();
    if (key !== name) continue;
    let value = part.slice(cut + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    return value || null;
  }
  return null;
}

function normalizeSessionUser(raw: unknown): User | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (record.id === undefined || record.id === null) return null;
  const avatar = record.avatar;
  const name =
    typeof record.name === 'string'
      ? record.name
      : typeof record.username === 'string'
        ? record.username
        : '';
  return {
    id: String(record.id),
    name,
    avatar: typeof avatar === 'string' ? avatar : null,
    isAdmin: Boolean(record.isAdmin ?? record.admin ?? false),
  };
}

function normalizeGameUser(raw: unknown): User | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (record.id === undefined || record.id === null) return null;
  const avatar = record.avatar;
  return {
    id: String(record.id),
    name: typeof record.username === 'string' ? record.username : '',
    avatar: typeof avatar === 'string' ? avatar : null,
    isAdmin: Boolean(record.isAdmin ?? false),
  };
}

export function createAuth(options: AuthOptions): AuthService {
  const cache = new Map<string, CacheEntry>();
  const ttl = options.ttlMs ?? 60_000;
  const now = options.now ?? (() => Date.now());
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const gameUrl = options.gameUrl.replace(/\/+$/, '');
  const downMessage = 'No se pudo revisar tu sesión: el sitio de D&D no contesta.';

  async function resolve(c: Context): Promise<User | null> {
    if (options.resolve) {
      const custom = await options.resolve(c);
      return custom ? normalizeSessionUser(custom) : null;
    }
    const cookieToken = readCookie(c.req.header('cookie'), 'odm_session');
    const authorization = c.req.header('authorization')?.trim() || null;
    if (!cookieToken && !authorization) return null;

    const token = cookieToken ?? authorization!;
    const key = createHash('sha256').update(token).digest('hex');
    const cached = cache.get(key);
    const time = now();
    if (cached && cached.expires > time) return cached.user;

    const headers: Record<string, string> = {};
    if (cookieToken) headers.cookie = `odm_session=${cookieToken}`;
    else if (authorization) headers.authorization = authorization;

    let response: Response;
    try {
      response = await fetchImpl(`${gameUrl}/api/auth/me`, { method: 'GET', headers });
    } catch {
      throw new HttpError(503, downMessage);
    }
    if (response.status === 401 || response.status === 403) {
      cache.set(key, { user: null, expires: now() + ttl });
      return null;
    }
    if (!response.ok) throw new HttpError(503, downMessage);

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new HttpError(503, downMessage);
    }
    const rawUser =
      body && typeof body === 'object' && !Array.isArray(body) && 'user' in body
        ? (body as { user?: unknown }).user
        : body;
    const user = normalizeGameUser(rawUser);
    cache.set(key, { user, expires: now() + ttl });
    return user;
  }

  const attach: MiddlewareHandler<AppEnv> = async (c, next) => {
    const user = await resolve(c);
    c.set('user', user);
    await next();
  };

  const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
    if (!c.get('user')) return c.json({ error: 'Necesitas iniciar sesión.' }, 401);
    await next();
  };

  return {
    resolve,
    clearCache: () => cache.clear(),
    attach,
    requireUser,
  };
}
