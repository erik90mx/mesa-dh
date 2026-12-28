// Capacidades fijas de la mesa: nada del anfitrión se ofrece (null ofrecería todo).
export type ClientCapabilities = {
  language?: string;
  story: { configured: boolean; reachable: boolean; model?: string };
  utility: { configured: boolean };
  images: { configured: boolean; reachable: boolean; backend: string; openaiPlace?: string; needsModel?: boolean };
  tts: { builtin?: boolean; configured: boolean; reachable: boolean; provider?: 'kokoro' | 'openai' | 'off'; place?: string; needsModel?: boolean };
  stt: { configured: boolean; backend?: 'whisper' | 'builtin' | 'openai' | 'none'; wantsWav?: boolean };
  voice: { enabled: boolean; mode: string; transcribes?: boolean };
  features?: Record<string, boolean | undefined>;
};

export type HostFeature = string;

const FIJAS: ClientCapabilities = {
  language: 'es',
  story: { configured: false, reachable: false },
  utility: { configured: false },
  images: { configured: false, reachable: false, backend: '' },
  tts: { builtin: false, configured: false, reachable: false },
  stt: { configured: false, backend: 'none' },
  voice: { enabled: false, mode: '', transcribes: false },
  features: {},
};

export function useCapabilities(): ClientCapabilities {
  return FIJAS;
}

export function loadCapabilities(): Promise<ClientCapabilities | null> {
  return Promise.resolve(FIJAS);
}

export function subscribeCapabilities(_listener: (value: ClientCapabilities | null) => void): () => void {
  return () => undefined;
}

export function hostOffers(capabilities: ClientCapabilities | null, feature: HostFeature): boolean {
  return capabilities === null || capabilities.features?.[feature] === true;
}

export function offersImages(capabilities: ClientCapabilities | null): boolean {
  return capabilities === null || capabilities.images.configured;
}

export function transcribesVoice(capabilities: ClientCapabilities | null): boolean {
  return capabilities?.voice.transcribes !== false;
}

export function offersStoryModel(capabilities: ClientCapabilities | null): boolean {
  return capabilities === null || capabilities.story.configured;
}
