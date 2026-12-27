#!/usr/bin/env node
// Parche de arranque para el selector de juego. Corre después del parche
// celular y convive con él: pone un cargador de /dualidad/selector.js en
// los trozos estáticos de un Next.js ya compilado. Todo se calcula en memoria
// y solo se escribe si todas las anclas cuadran. Sin dependencias.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import vm from "node:vm";

const carpeta = path.resolve(process.argv[2] || "/app/.next");
const chunksDir = path.join(carpeta, "static", "chunks");
const marca = path.join(carpeta, "odm-juegos.json");
const marcaCelular = path.join(carpeta, "odm-celular.json");

// Una sola línea de salida, siempre con código 0.
const salir = (texto) => {
  process.stdout.write("[juegos] " + texto + "\n");
  process.exit(0);
};
const fallo = (motivo) => salir("no se aplicó: " + motivo + "; el juego arranca sin el cambio");

const escapar = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Cita de un trozo: barra, nombre y fin de nombre.
const menciona = (texto, nombre) => {
  if (!texto.includes(nombre)) return false;
  return new RegExp("/" + escapar(nombre) + "(?![\\w.-])").test(texto);
};

// Citas de un nombre en un texto.
const contar = (texto, nombre) => {
  if (!texto.includes(nombre)) return 0;
  const re = new RegExp("/" + escapar(nombre) + "(?![\\w.-])", "g");
  return (texto.match(re) || []).length;
};

// Sustituye /viejo por /nuevo y cuenta las referencias.
const reemplazar = (texto, viejo, nuevo, contador) => {
  const re = new RegExp("/" + escapar(viejo) + "(?![\\w.-])", "g");
  return texto.replace(re, () => {
    if (contador) contador.n += 1;
    return "/" + nuevo;
  });
};

// Escritura por temporal + rename, conservando los permisos.
const escribir = (destino, contenido, modo) => {
  const tmp = path.join(
    path.dirname(destino),
    "." + path.basename(destino) + ".jue-" + process.pid + "-" + crypto.randomBytes(4).toString("hex"),
  );
  try {
    fs.writeFileSync(tmp, contenido, { mode: modo });
    fs.chmodSync(tmp, modo);
    fs.renameSync(tmp, destino);
  } catch (error) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      // el temporal no llegó a existir
    }
    throw error;
  }
};

const nombreJue = (nombre, contenido) => {
  const ext = path.extname(nombre);
  const base = nombre.slice(0, -ext.length);
  const hash = crypto.createHash("sha256").update(contenido).digest("hex").slice(0, 8);
  return base + "-jue" + hash + ext;
};

// Cargador de una línea: corre una vez por página y nunca lanza.
const CARGADOR =
  '(function(){try{if(window.__ogmJuegos)return;window.__ogmJuegos=true;var s=document.createElement("script");s.async=true;s.src="/dualidad/selector.js";(document.head||document.documentElement).appendChild(s)}catch(e){}})();\n';

// Versión del juego que se está parcheando, si se puede leer.
const versionDelJuego = () => {
  for (const ruta of [path.join(carpeta, "..", "package.json"), path.join(carpeta, "package.json")]) {
    try {
      const dato = JSON.parse(fs.readFileSync(ruta, "utf8"));
      if (dato && dato.version) return String(dato.version);
    } catch {
      // Sin package.json se sigue sin versión.
    }
  }
  return null;
};

// Camina un árbol y junta los archivos que pasan el filtro.
const recorrer = (dir, filtro, salida) => {
  let entradas;
  try {
    entradas = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entrada of entradas) {
    const ruta = path.join(dir, entrada.name);
    if (entrada.isDirectory()) recorrer(ruta, filtro, salida);
    else if (entrada.isFile() && filtro(entrada.name)) salida.push(ruta);
  }
};

// Nombres viejos del parche celular: ya no se sirven aunque sigan en disco.
const nombresIgnorados = () => {
  const ignorados = new Set();
  try {
    const previo = JSON.parse(fs.readFileSync(marcaCelular, "utf8"));
    if (previo && previo.archivos && typeof previo.archivos === "object") {
      for (const viejo of Object.keys(previo.archivos)) ignorados.add(viejo);
    }
  } catch {
    // Sin marca celular no hay nada que ignorar.
  }
  return ignorados;
};

const GANCHOS = ["ts-header", "ts-first", "cc-shell"];

const main = () => {
  // La marca dice que este .next ya se parcheó.
  if (fs.existsSync(marca)) return salir("ya estaba puesto");

  const ignorados = nombresIgnorados();

  // Trozos servidos: se ignoran los viejos que el parche celular reemplazó.
  let nombres;
  try {
    nombres = fs.readdirSync(chunksDir);
  } catch {
    return fallo("no existe " + chunksDir);
  }
  const trozos = new Map();
  for (const nombre of nombres) {
    if (!/\.(js|css)$/.test(nombre)) continue;
    if (ignorados.has(nombre)) continue;
    if (/-jue[0-9a-f]{8}\.(js|css)$/.test(nombre)) continue;
    trozos.set(nombre, {
      nombre,
      ext: path.extname(nombre).slice(1),
      contenido: fs.readFileSync(path.join(chunksDir, nombre), "utf8"),
    });
  }
  const js = [...trozos.values()].filter((t) => t.ext === "js");
  const todo = [...trozos.values()];

  // Una versión que ya trae el cambio no se toca.
  for (const trozo of js) {
    if (trozo.contenido.includes("window.__ogmJuegos")) {
      return salir("esta versión ya trae el cambio; no se toca nada");
    }
  }

  // Todos los ganchos deben seguir existiendo antes de tocar nada.
  for (const gancho of GANCHOS) {
    if (!todo.some((trozo) => trozo.contenido.includes(gancho))) {
      return fallo("falta " + gancho);
    }
  }

  // Ancla: el único trozo JS servido que contiene ts-stage-left.
  const anclas = js.filter((trozo) => trozo.contenido.includes("ts-stage-left"));
  if (anclas.length === 0) return fallo("falta el ancla ts-stage-left");
  if (anclas.length > 1) return fallo("el ancla ts-stage-left aparece en " + anclas.length + " trozos");
  const ancla = anclas[0];

  // Contenido nuevo del trozo ancla.
  const base = new Map();
  base.set(ancla.nombre, CARGADOR + ancla.contenido);

  // Nombres nuevos y cadena de trozos que citan a los cambiados.
  const tocados = new Set(base.keys());
  let nombresNuevos = new Map();
  for (const nombre of tocados) nombresNuevos.set(nombre, nombreJue(nombre, base.get(nombre)));

  let finales = null;
  let archivos = null;
  for (let vuelta = 1; ; vuelta += 1) {
    if (vuelta > 100) return fallo("ciclo al renombrar los trozos");

    // Trozos intactos que citan algún nombre viejo: entran en la cadena.
    let crecio = false;
    for (const trozo of js) {
      if (tocados.has(trozo.nombre)) continue;
      let cita = false;
      for (const nombre of tocados) {
        if (menciona(trozo.contenido, nombre)) {
          cita = true;
          break;
        }
      }
      if (cita) {
        tocados.add(trozo.nombre);
        base.set(trozo.nombre, trozo.contenido);
        crecio = true;
      }
    }

    const contenidos = new Map();
    for (const nombre of tocados) {
      let texto = base.get(nombre);
      for (const [viejo, nuevo] of nombresNuevos) {
        if (viejo === nombre) continue; // una cita a sí mismo no converge
        texto = reemplazar(texto, viejo, nuevo, null);
      }
      contenidos.set(nombre, texto);
    }

    const siguientes = new Map();
    for (const nombre of tocados) siguientes.set(nombre, nombreJue(nombre, contenidos.get(nombre)));

    const estable =
      !crecio &&
      siguientes.size === nombresNuevos.size &&
      [...siguientes].every(([nombre, nuevo]) => nombresNuevos.get(nombre) === nuevo);
    if (estable) {
      finales = contenidos;
      archivos = siguientes;
      break;
    }
    nombresNuevos = siguientes;
  }

  // Sintaxis de cada JS cambiado.
  for (const [viejo, contenido] of finales) {
    if (path.extname(viejo) !== ".js") continue;
    try {
      new vm.Script(contenido);
    } catch (error) {
      return fallo("el trozo " + archivos.get(viejo) + " no compila: " + error.message);
    }
  }

  // Los manifiestos y páginas del servidor apuntan a los nombres nuevos.
  const servidor = [];
  recorrer(
    path.join(carpeta, "server", "app"),
    (nombre) => nombre.endsWith("_client-reference-manifest.js") || /\.(html|rsc|body)$/.test(nombre),
    servidor,
  );
  try {
    for (const entrada of fs.readdirSync(path.join(carpeta, "server"), { withFileTypes: true })) {
      if (entrada.isFile() && /\.(js|json)$/.test(entrada.name)) {
        servidor.push(path.join(carpeta, "server", entrada.name));
      }
    }
  } catch {
    // Un .next sin carpeta server se arregla con los manifiestos de la raíz.
  }
  try {
    for (const entrada of fs.readdirSync(carpeta, { withFileTypes: true })) {
      if (
        entrada.isFile() &&
        entrada.name.endsWith(".json") &&
        entrada.name !== "odm-juegos.json" &&
        entrada.name !== "odm-celular.json"
      ) {
        servidor.push(path.join(carpeta, entrada.name));
      }
    }
  } catch {
    // Sin manifiestos en la raíz no hay nada más que actualizar.
  }

  const referencias = { n: 0 };
  const citadosPorServidor = new Set();
  const cambiosServidor = new Map();
  // Cuenta las citas nuevas también en lo que ya estaba a medias: una corrida
  // cortada y completada después da el mismo número.
  for (const ruta of new Set(servidor)) {
    let texto;
    try {
      texto = fs.readFileSync(ruta, "utf8");
    } catch {
      continue;
    }
    let nuevoTexto = texto;
    for (const [viejo, nuevo] of archivos) {
      nuevoTexto = reemplazar(nuevoTexto, viejo, nuevo, null);
    }
    for (const [, nuevo] of archivos) {
      const citas = contar(nuevoTexto, nuevo);
      if (citas === 0) continue;
      citadosPorServidor.add(nuevo);
      referencias.n += citas;
    }
    if (nuevoTexto !== texto) cambiosServidor.set(ruta, nuevoTexto);
  }

  // Cada trozo nuevo debe citarlo otro trozo o algún archivo del servidor.
  const contenidoFinal = new Map();
  for (const trozo of js) {
    contenidoFinal.set(trozo.nombre, finales.has(trozo.nombre) ? finales.get(trozo.nombre) : trozo.contenido);
  }
  for (const [viejo, nuevo] of archivos) {
    let citado = false;
    for (const [nombre, contenido] of contenidoFinal) {
      if (nombre !== viejo && menciona(contenido, nuevo)) {
        citado = true;
        break;
      }
    }
    if (!citado && !citadosPorServidor.has(nuevo)) {
      return fallo("nadie cita el trozo " + nuevo);
    }
  }

  // Primero estáticos, luego servidor y al final la marca.
  for (const [viejo, nuevo] of archivos) {
    const modo = fs.statSync(path.join(chunksDir, viejo)).mode & 0o777;
    escribir(path.join(chunksDir, nuevo), finales.get(viejo), modo);
  }
  for (const [ruta, texto] of cambiosServidor) {
    escribir(ruta, texto, fs.statSync(ruta).mode & 0o777);
  }
  escribir(
    marca,
    JSON.stringify({ archivos: Object.fromEntries(archivos), referencias: referencias.n }, null, 2) + "\n",
    0o644,
  );

  const version = versionDelJuego();
  const nota = version
    ? " · versión " + version + (version === "0.50.1" ? "" : " (probado en 0.50.1)")
    : " · versión desconocida (probado en 0.50.1)";
  return salir("puesto: " + archivos.size + " archivos nuevos, " + referencias.n + " referencias" + nota);
};

try {
  main();
} catch (error) {
  salir("no se aplicó: " + (error && error.message ? error.message : String(error)) + "; el juego arranca sin el cambio");
}
