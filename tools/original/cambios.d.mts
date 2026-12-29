export type Cambio = [archivo: string, texto: string, reemplazo: string, veces: number];
export declare const CAMBIOS: Cambio[];
export declare function contarOcurrencias(texto: string, buscado: string): number;
export declare function aplicarCambios(texto: string, archivo: string, cambios?: Cambio[]): string;
