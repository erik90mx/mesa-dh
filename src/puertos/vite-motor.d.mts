export interface MotorApiPlugin {
  name: string;
  enforce: 'pre';
  transform(code: string, id: string): { code: string; map: null } | null;
}

export declare const RETOQUES: Record<string, Array<[string, string, number]>>;
export declare function motorApi(rutaMotor?: string): MotorApiPlugin;
export declare const viteMotor: typeof motorApi;
export default motorApi;
export const soloRaton: import('postcss').Plugin;
