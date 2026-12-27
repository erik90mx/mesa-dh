import { AsyncLocalStorage } from 'node:async_hooks';
import type { ChatMessage, ChatOptions, ChatResult, Llm } from '../gm/llm.ts';
import type { Database } from './db.ts';

export interface UsageScope {
  campaignId?: string | null;
  purpose?: string;
}

export const usageScope = new AsyncLocalStorage<UsageScope>();

export function withUsageScope<T>(scope: UsageScope, fn: () => T): T {
  return usageScope.run(scope, fn);
}

function detectPurpose(messages: ChatMessage[]): string {
  const system = messages.find((message) => message.role === 'system')?.content ?? '';
  if (system.includes('Preparas una campaña')) return 'plan';
  if (system.includes('Llevas la memoria')) return 'memoria';
  if (system.includes('Ayudas a un jugador a completar su personaje')) return 'personaje';
  if (system.includes('Ayudas a los jugadores')) return 'sugerencias';
  return 'turno';
}

export function trackedLlm(base: Llm, db: Database, model?: string | null): Llm {
  return {
    async chat(messages: ChatMessage[], opts: ChatOptions = {}): Promise<ChatResult> {
      const started = Date.now();
      const scope = usageScope.getStore();
      let result: ChatResult | undefined;
      try {
        result = await base.chat(messages, opts);
        return result;
      } finally {
        const ms = result?.ms ?? Math.max(0, Date.now() - started);
        try {
          db.recordUsage({
            campaignId: scope?.campaignId ?? null,
            purpose: opts.purpose?.trim() || scope?.purpose || detectPurpose(messages),
            model: model ?? null,
            prompt: result?.usage.prompt ?? 0,
            completion: result?.usage.completion ?? 0,
            ms,
          });
        } catch {
          // Un fallo al anotar el uso no rompe la partida.
        }
      }
    },
  };
}
