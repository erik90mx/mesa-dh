// Sustituto mínimo de next/navigation para la mesa.
import { useMemo } from 'react';

export function useSearchParams(): URLSearchParams | null {
  return useMemo(() => {
    if (typeof window === 'undefined' || !window.location) return null;
    return new URLSearchParams(window.location.search);
  }, []);
}

export function usePathname(): string {
  if (typeof window === 'undefined' || !window.location) return '/';
  return window.location.pathname || '/';
}

export function useParams<T extends Record<string, string | string[]> = Record<string, string>>(): T {
  return {} as T;
}

export function useRouter() {
  return {
    push: (url: string) => {
      if (typeof window !== 'undefined') window.history?.pushState?.(null, '', url);
    },
    replace: (url: string) => {
      if (typeof window !== 'undefined') window.history?.replaceState?.(null, '', url);
    },
    back: () => {
      if (typeof window !== 'undefined') window.history?.back?.();
    },
    forward: () => {
      if (typeof window !== 'undefined') window.history?.forward?.();
    },
    refresh: () => {
      if (typeof window !== 'undefined') window.location?.reload?.();
    },
    prefetch: () => undefined,
  };
}
