// Lee tsconfig.json una sola vez para Node, Vite, Vitest y las herramientas.
import fs from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(import.meta.dirname, "../..");

export function leerPaths() {
  return JSON.parse(fs.readFileSync(path.join(RAIZ, "tsconfig.json"), "utf8")).compilerOptions?.paths ?? {};
}

export function puertos() {
  const mapa = new Map();
  for (const [clave, destinos] of Object.entries(leerPaths())) {
    if (!clave.includes("*")) mapa.set(clave, path.resolve(RAIZ, destinos[0]));
  }
  return mapa;
}

function escapar(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function aliasVite() {
  const entradas = Object.entries(leerPaths());
  const ordenadas = [
    ...entradas.filter(([clave]) => !clave.includes("*")),
    ...entradas.filter(([clave]) => clave.includes("*")),
  ];
  return ordenadas.map(([clave, destinos]) => {
    const destino = path.resolve(RAIZ, destinos[0]);
    if (!clave.includes("*")) return { find: new RegExp(`^${escapar(clave)}$`), replacement: destino };
    const [antes, despues] = clave.split("*");
    return {
      find: new RegExp(`^${escapar(antes)}(.*)${escapar(despues)}$`),
      replacement: destino.replace("*", "$1"),
    };
  });
}
