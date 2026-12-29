// Lo que cambia al vivir dentro del proyecto original. Cada entrada es
// [archivo, texto, reemplazo, veces]; si el texto no aparece exactamente esas
// veces, la exportación falla diciendo cuál sobra o falta.
export const CAMBIOS = [
  [
    'src/server/config.ts',
    "import { readFileSync } from 'node:fs';\nimport { resolve } from 'node:path';",
    "import { readFileSync } from 'node:fs';\nimport { resolve } from 'node:path';\nimport { fileURLToPath } from 'node:url';",
    1,
  ],
  [
    'src/server/config.ts',
    "host: clean(env.HOST) || '0.0.0.0',",
    "host: clean(env.HOST) || '127.0.0.1',",
    1,
  ],
  [
    'src/server/config.ts',
    "llmBaseUrl: (clean(env.LLM_BASE_URL) || 'https://ollama.com/v1').replace(/\\/+$/, ''),",
    "llmBaseUrl: (clean(env.LLM_BASE_URL) || '').replace(/\\/+$/, ''),",
    1,
  ],
  [
    'src/server/config.ts',
    "llmModel: clean(env.LLM_MODEL) || 'deepseek-v4.1-flash:1214',",
    "llmModel: clean(env.LLM_MODEL) || '',",
    1,
  ],
  [
    'src/server/config.ts',
    "llmEffort: clean(env.LLM_EFFORT) || 'max',",
    "llmEffort: clean(env.LLM_EFFORT) || '',",
    1,
  ],
  [
    'src/server/config.ts',
    'puente: clean(env.ODM_PUENTE) || null,',
    "puente: clean(env.ODM_PUENTE) || fileURLToPath(new URL('../../../data/dh.sock', import.meta.url)),",
    1,
  ],

  ['test/ajustes-comunes.test.ts', 'expect(readConfig({}).puente).toBeNull();', "expect(readConfig({}).puente).toMatch(/data[\\\\/]dh\\.sock$/);", 1],
  ['test/dj-tools-helper.test.ts', 'sin LLM_EFFORT la configuración da max;', 'sin LLM_EFFORT la configuración no pide nivel;', 1],
  ['test/dj-tools-helper.test.ts', "expect(readConfig({}).llmEffort).toBe('max');", "expect(readConfig({}).llmEffort).toBe('');", 1],

  // El selector para el inicio de D&D solo hace falta junto a una versión publicada: allá ya es suyo.
  [
    'src/server/app.ts',
    "const selectorPath = fileURLToPath(new URL('../../public/selector.js', import.meta.url));\n",
    '',
    1,
  ],
  [
    'src/server/app.ts',
    `  app.get(\`\${RUTA_BASE}/selector.js\`, (c) => {
    c.header('Content-Type', 'text/javascript; charset=utf-8');
    c.header('Cache-Control', 'no-cache');
    return c.body(readFileSync(selectorPath, 'utf8'));
  });
`,
    '',
    1,
  ],

  // El motor de aquí está fijado en la 0.50.1. La 0.51.0 ya trae hecho parte de
  // lo que `vite-motor.mjs` retoca al compilar. Al subir el motor, esto se va.
  [
    'src/puertos/vite-motor.mjs',
    `                This work includes material taken from the {contents.source.title} (&ldquo;SRD 5.1&rdquo;) by
                Wizards of the Coast LLC, licensed under{" "}
`,
    `                {t("This work includes material taken from the {title} (“SRD 5.1”) by Wizards of the Coast LLC, licensed under", {
                  title: contents.source.title,
                })}{" "}
`,
    1,
  ],
  [
    'src/puertos/vite-motor.mjs',
    `    ['t("At the table")', 't("At the table", { context: "rulebook.quick" })', 2],
`,
    '',
    1,
  ],
  [
    'src/puertos/vite-motor.mjs',
    `  'ImageLightbox.tsx': [
    ['aria-label={\`Enlarge image: \${label}\`}', 'aria-label={_t("Ampliar imagen: {0}", [label])}', 1],
    ['aria-label="Download image"', 'aria-label={_t("Descargar imagen")}', 1],
    ['aria-label="Close image"', 'aria-label={_t("Cerrar imagen")}', 1],
  ],
`,
    '',
    1,
  ],
  [
    'test/web-libro.test.ts',
    "if (clave === '. ') continue;",
    "if (clave === '. ' || clave.startsWith('This work includes material')) continue; // la cambia LEGAL_NUEVO",
    1,
  ],
];

export function contarOcurrencias(texto, buscado) {
  if (!buscado) return 0;
  return texto.split(buscado).length - 1;
}

export function aplicarCambios(texto, archivo, cambios = CAMBIOS) {
  let salida = texto;
  for (const [ruta, buscado, reemplazo, veces] of cambios) {
    if (ruta !== archivo) continue;
    const cuenta = contarOcurrencias(salida, buscado);
    if (cuenta !== veces) {
      throw new Error(
        `Cambio que no calza en ${archivo}: ${JSON.stringify(buscado)} debía aparecer ${veces} ${veces === 1 ? 'vez' : 'veces'} y aparece ${cuenta}.`,
      );
    }
    salida = salida.split(buscado).join(reemplazo);
  }
  return salida;
}
