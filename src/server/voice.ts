import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveTtsBackend } from '@/lib/tts-backend';
import { closeLiveNarration, liveNarrationStream, openLiveNarration, pushLiveNarration, renderSpeech } from '@/lib/tts-render';
import { planSpeech, speechRequests, speechText } from '@/lib/tts-segments';
import type { Config } from './config.ts';
import { HttpError } from './http.ts';
export const VOICE_MAX_BYTES = 300 * 1024 * 1024;
export const VOICE_UNAVAILABLE = 'La voz no está disponible ahora.';
export function pruneVoiceCache(dataDir: string, maxBytes = VOICE_MAX_BYTES): void {
  const dir = join(dataDir, 'voz');
  if (!existsSync(dir)) return;
  const entries = readdirSync(dir)
    .filter((name) => name.endsWith('.mp3'))
    .flatMap((name) => {
      const path = join(dir, name);
      try {
        const stat = statSync(path);
        return [{ path, size: stat.size, mtime: stat.mtimeMs, name }];
      } catch {
        return [];
      }
    })
    .sort((a, b) => a.mtime - b.mtime || a.name.localeCompare(b.name));
  let total = entries.reduce((sum, entry) => sum + entry.size, 0);
  for (const entry of entries) {
    if (total <= maxBytes) break;
    try {
      unlinkSync(entry.path);
      total -= entry.size;
    } catch {
      /* Otro proceso pudo borrarlo antes. */
    }
  }
}
export interface VoiceDeps { config: Config; dataDir?: string; }
export class VoiceService {
  private readonly config: Config;
  private readonly dataDir: string;
  constructor(deps: VoiceDeps) { this.config = deps.config; this.dataDir = deps.dataDir ?? deps.config.dataDir; }
  async audio(campaignId: string, messageId: string, text: string): Promise<{ file: string } | { stream: ReadableStream<Uint8Array> }> {
    const cfg = this.config;
    const model = cfg.ttsModel ?? '';
    const voice = cfg.ttsVoice ?? '';
    const clean = speechText(text);
    const requests = speechRequests(planSpeech(clean, { narratorVoice: voice, cast: [], lines: [] }));
    if (requests.length === 0) throw new HttpError(400, 'El mensaje no tiene texto para leer.');
    const ttsUrl = cfg.ttsUrl;
    if (!ttsUrl) throw new HttpError(503, VOICE_UNAVAILABLE);
    const hash = createHash('sha256').update(`${clean}\u0000${model}\u0000${voice}`).digest('hex');
    const dir = join(this.dataDir, 'voz');
    const file = join(dir, `${hash}.mp3`);
    if (existsSync(file)) return { file };
    const existing = liveNarrationStream(campaignId, messageId);
    if (existing) return { stream: existing };
    const backend = resolveTtsBackend({ provider: 'kokoro', kokoroUrl: ttsUrl, model, voice, apiKey: '', openaiUrl: '', sharedOpenAiKey: '' });
    mkdirSync(dir, { recursive: true });
    const live = openLiveNarration(campaignId, messageId);
    const stream = liveNarrationStream(campaignId, messageId)!;
    let resolveFirst!: (ok: boolean) => void;
    const first = new Promise<boolean>((resolve) => {
      resolveFirst = resolve;
    });
    let seen = false;
    const finish = async (): Promise<void> => {
      const tmp = `${file}.${randomUUID()}.tmp`;
      try {
        const clips = await renderSpeech(requests, backend, (part) => {
          pushLiveNarration(live, part);
          if (!seen) {
            seen = true;
            resolveFirst(true);
          }
        });
        writeFileSync(tmp, Buffer.concat(clips));
        renameSync(tmp, file);
        pruneVoiceCache(this.dataDir);
        closeLiveNarration(messageId, live, 'done');
      } catch {
        try {
          unlinkSync(tmp);
        } catch {
          /* Sin temporal que borrar. */
        }
        closeLiveNarration(messageId, live, 'failed');
        resolveFirst(false);
      }
    };
    void finish();
    if (!(await first)) throw new HttpError(503, VOICE_UNAVAILABLE);
    return { stream };
  }
}
export function createVoice(deps: VoiceDeps): VoiceService {
  return new VoiceService(deps);
}
