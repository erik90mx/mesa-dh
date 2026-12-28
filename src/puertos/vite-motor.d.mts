export interface MotorApiPlugin {
  name: string;
  enforce: 'pre';
  transform(code: string, id: string): { code: string; map: null } | null;
}

export declare function motorApi(rutaMotor?: string): MotorApiPlugin;
export declare const viteMotor: typeof motorApi;
export default motorApi;
