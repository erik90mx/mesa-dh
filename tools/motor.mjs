// Herramientas del motor: traer el submódulo y listar lo usado.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { MOTOR } from "../src/puertos/alias.mjs";
import { calcularLista, genera } from "./genera.mjs";
const R = path.resolve(import.meta.dirname, ".."), M = MOTOR, LISTA = path.join(R, "motor.lista");
const correr = (args, opts = {}) => {
  const r = spawnSync(args[0], args.slice(1), { cwd: R, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...opts });
  if (r.status !== 0) throw new Error(`Falló ${args.join(" ")}: ${(r.stderr || r.stdout || "").trim()}`);
  return r.stdout ?? "";
};
export const aplicarSparse = (patrones) => {
  if (!fs.existsSync(path.join(M, ".git"))) return;
  const escapados = patrones.map((p) => p.replace(/([*?[\]\\])/g, "\\$1"));
  correr(["git", "-C", M, "sparse-checkout", "set", "--no-cone", "--stdin"], { input: `${escapados.join("\n")}\n` });
};
export function lista() {
  if (!fs.existsSync(M)) throw new Error("Falta el motor: npm run motor");
  const l = calcularLista();
  fs.writeFileSync(LISTA, `${l.join("\n")}\n`);
  aplicarSparse(l);
  return l;
}
const campo = (k) => {
  const f = path.join(R, ".gitmodules");
  if (!fs.existsSync(f)) throw new Error("Falta .gitmodules");
  return correr(["git", "config", "-f", f, "--get", `submodule.motor.${k}`]).trim();
};
function commitFijado() {
  const r = spawnSync("git", ["ls-tree", "HEAD", "motor"], { cwd: R, encoding: "utf8" });
  const m = r.status === 0 && r.stdout.match(/^160000 commit ([0-9a-f]{40})\tmotor$/m);
  if (m) return m[1];
  const a = spawnSync("git", ["-C", M, "rev-parse", "HEAD"], { encoding: "utf8" });
  if (a.status === 0 && a.stdout.trim()) return a.stdout.trim();
  throw new Error("motor no está fijado en HEAD (git ls-tree HEAD motor)");
}
export function trae() {
  const commit = commitFijado(), url = campo("url"), branch = campo("branch") || "main";
  if (fs.existsSync(M) && fs.existsSync(path.join(M, ".git"))) {
    const estado = spawnSync("git", ["-C", M, "status", "--porcelain"], { encoding: "utf8" });
    if (estado.status !== 0 || estado.stdout.trim()) throw new Error("No se toca motor: tiene cambios sin guardar.");
  } else if (fs.existsSync(M) && fs.readdirSync(M).length) {
    throw new Error("No se toca motor: la carpeta no está vacía y no es un repositorio.");
  }
  if (!fs.existsSync(path.join(M, ".git"))) correr(["git", "clone", "--filter=blob:none", "--no-checkout", "--depth", "1", "--branch", branch, url, M]);
  aplicarSparse(fs.readFileSync(LISTA, "utf8").trim().split("\n").filter(Boolean));
  const tiene = spawnSync("git", ["-C", M, "cat-file", "-e", `${commit}^{commit}`]);
  if (tiene.status !== 0) correr(["git", "-C", M, "fetch", "--depth", "1", "origin", commit]);
  correr(["git", "-C", M, "checkout", "-q", "--detach", commit]);
  const fijado = spawnSync("git", ["ls-tree", "HEAD", "motor"], { cwd: R, encoding: "utf8" });
  // Con .git como archivo ya cuelga de otro repositorio: no hay nada que absorber.
  const suelto = fs.statSync(path.join(M, ".git")).isDirectory();
  if (suelto && fijado.status === 0 && /^160000 commit /m.test(fijado.stdout)) correr(["git", "submodule", "absorbgitdirs", "motor"]);
  return lista();
}
const principal = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (principal) {
  const orden = process.argv[2];
  if (orden === "trae") console.log(`Motor listo (${trae().length} archivos en motor.lista).`);
  else if (orden === "lista") console.log(`motor.lista: ${lista().length} archivos.`);
  else if (orden === "genera") { const r = genera(); console.log(`${r.textos}; estilos: ${r.estilos} bytes.`); }
  else { console.error("Uso: node tools/motor.mjs (trae|lista|genera)"); process.exitCode = 1; }
}
