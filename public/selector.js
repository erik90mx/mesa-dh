(function () {
  "use strict";
  try {
    const raiz = typeof window !== "undefined" ? window : null;
    const doc = typeof document !== "undefined" ? document : null;
    if (!raiz || !doc) return;

    const raizHtml = doc.documentElement;
    const langAttr =
      raizHtml && typeof raizHtml.getAttribute === "function" ? raizHtml.getAttribute("lang") : null;
    const idioma = String(langAttr || (raizHtml && raizHtml.lang) || "es").toLowerCase();
    const espanol = idioma.indexOf("es") === 0;
    const textos = {
      etiqueta: espanol ? "Juego" : "Game",
      pregunta: espanol ? "¿Qué quieren jugar?" : "What do you want to play?",
      actual: "D&D 5e",
      otro: "Dualidad",
      compatible: espanol
        ? "Dualidad: compatible con Daggerheart™"
        : "Dualidad: compatible with Daggerheart™",
    };

    const ID_ESTILO = "dh-juegos-estilo";
    const CSS = `
.dh-juegos{box-sizing:border-box;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:stretch;width:100%;margin:.75rem 0;margin-right:auto;font-family:var(--font-display),serif;font-size:.75rem;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--ts-ink-soft);background:var(--ts-panel-bottom);border:1px solid var(--ts-hairline);border-radius:.5rem;overflow:hidden}
.dh-juegos-parte{display:flex;align-items:center;justify-content:center;min-height:44px;min-width:0;padding:0 .75rem;color:inherit;text-decoration:none;white-space:nowrap}
.dh-juegos-compatible{grid-column:1/-1;min-width:0;margin:0;padding:.5rem .75rem;color:var(--ts-ink-soft,currentColor);font-family:var(--font-ui),system-ui,sans-serif;font-size:13px;font-weight:400;letter-spacing:normal;text-transform:none;line-height:1.3;overflow-wrap:anywhere}
.dh-juegos-cc .dh-juegos-compatible{color:var(--color-stone-300,currentColor)}
.dh-juegos-parte:hover{color:var(--ts-gold)}
.dh-juegos-parte[aria-current="true"]{background:var(--ts-gold);color:#141018;font-weight:700;cursor:default}
.dh-juegos-parte[aria-current="true"]:hover{color:#141018}
.dh-juegos-parte:focus-visible{outline:2px solid var(--ts-gold);outline-offset:-3px}
.dh-juegos-cc{box-sizing:border-box;margin:0 40px 1rem 0;padding:0}
.dh-juegos-cc .dh-juegos{margin-bottom:0;background:var(--color-stone-950);border:1px solid var(--color-stone-700);color:var(--color-stone-300)}
.dh-juegos-cc .dh-juegos-parte:hover{color:var(--color-amber-300)}
.dh-juegos-cc .dh-juegos-parte[aria-current="true"]{background:var(--color-amber-400);color:var(--color-amber-950)}
.dh-juegos-cc .dh-juegos-parte[aria-current="true"]:hover{color:var(--color-amber-950)}
.dh-juegos-cc .dh-juegos-parte:focus-visible{outline-color:var(--color-amber-400)}
.dh-juegos-pregunta{margin:0 0 .5rem;font-family:var(--font-display),serif;font-size:1rem;line-height:1.3;color:var(--ts-ink-soft)}
.dh-juegos-cc .dh-juegos-pregunta{color:var(--color-stone-100)}
@media (min-width:640px){.dh-juegos{width:20rem;max-width:100%}}
`;

    const ponerTexto = (nodo, valor) => {
      if (nodo.textContent !== valor) nodo.textContent = valor;
    };

    const asegurarEstilo = () => {
      if (doc.getElementById(ID_ESTILO)) return;
      const estilo = doc.createElement("style");
      estilo.id = ID_ESTILO;
      estilo.setAttribute("data-dh-juegos", "estilo");
      estilo.textContent = CSS;
      (doc.head || doc.documentElement).appendChild(estilo);
    };

    let siguienteCompatible = 1;

    const llenarNav = (nav, destino) => {
      nav.setAttribute("aria-label", textos.etiqueta);
      let actual = nav.querySelector('[data-dh-juegos="actual"]');
      let otro = nav.querySelector('[data-dh-juegos="otro"]');
      if (!actual || actual.tagName !== "SPAN") {
        const nuevoActual = doc.createElement("span");
        nuevoActual.setAttribute("data-dh-juegos", "actual");
        if (actual && actual.parentNode === nav) nav.replaceChild(nuevoActual, actual);
        else nav.insertBefore(nuevoActual, nav.firstChild);
        actual = nuevoActual;
      }
      if (!otro) {
        otro = doc.createElement("a");
        otro.setAttribute("data-dh-juegos", "otro");
        nav.appendChild(otro);
      }
      actual.className = "dh-juegos-parte";
      actual.removeAttribute("href");
      actual.setAttribute("aria-current", "true");
      ponerTexto(actual, textos.actual);
      otro.className = "dh-juegos-parte";
      otro.setAttribute("href", destino);
      otro.removeAttribute("aria-current");
      ponerTexto(otro, textos.otro);
      let compatible = nav.querySelector('[data-dh-juegos="compatible"]');
      if (!compatible) {
        compatible = doc.createElement("span");
        compatible.setAttribute("data-dh-juegos", "compatible");
      }
      if (!compatible.id) compatible.id = "dh-juegos-compatible-" + siguienteCompatible++;
      compatible.className = "dh-juegos-compatible";
      ponerTexto(compatible, textos.compatible);
      nav.setAttribute("aria-describedby", compatible.id);
      if (otro.nextSibling !== compatible) {
        if (otro.parentNode === nav) nav.insertBefore(compatible, otro.nextSibling);
        else nav.appendChild(compatible);
      }
    };

    const crearNav = (destino, marca) => {
      const nav = doc.createElement("nav");
      nav.className = "dh-juegos";
      nav.setAttribute("data-dh-juegos", marca);
      llenarNav(nav, destino);
      return nav;
    };

    const hijoPropio = (padre, marca) => {
      for (let i = 0; i < padre.children.length; i += 1) {
        const hijo = padre.children[i];
        if (hijo.getAttribute && hijo.getAttribute("data-dh-juegos") === marca) return hijo;
      }
      return null;
    };

    const asegurarInicio = (first) => {
      const header = first.querySelector(".ts-header");
      if (!header) return;
      let nav = first.querySelector('[data-dh-juegos="inicio"]') || hijoPropio(first, "inicio");
      if (!nav) {
        nav = crearNav("/dualidad/", "inicio");
      } else {
        nav.className = "dh-juegos";
        llenarNav(nav, "/dualidad/");
      }
      if (header.nextElementSibling !== nav) {
        if (header.parentNode) header.parentNode.insertBefore(nav, header.nextSibling);
        else first.insertBefore(nav, first.firstChild);
      }
    };

    const asegurarDialogo = (shells) => {
      for (let i = 0; i < shells.length; i += 1) {
        const shell = shells[i];
        let bloque = hijoPropio(shell, "campana");
        if (!bloque) {
          bloque = doc.createElement("div");
          bloque.className = "dh-juegos-cc";
          bloque.setAttribute("data-dh-juegos", "campana");
        }
        let pregunta = hijoPropio(bloque, "pregunta");
        if (!pregunta) {
          pregunta = doc.createElement("p");
          pregunta.className = "dh-juegos-pregunta";
          pregunta.setAttribute("data-dh-juegos", "pregunta");
          bloque.insertBefore(pregunta, bloque.firstChild);
        }
        ponerTexto(pregunta, textos.pregunta);
        let nav = hijoPropio(bloque, "nav-campana");
        if (!nav) {
          nav = crearNav("/dualidad/nueva", "nav-campana");
        } else {
          nav.className = "dh-juegos";
          llenarNav(nav, "/dualidad/nueva");
        }
        if (pregunta.nextElementSibling !== nav) bloque.insertBefore(nav, pregunta.nextSibling);
        if (shell.firstElementChild !== bloque) shell.insertBefore(bloque, shell.firstChild);
      }
    };

    const volver = () => {
      let sesion = null;
      try {
        sesion = raiz.sessionStorage || (typeof sessionStorage !== "undefined" ? sessionStorage : null);
      } catch {
        sesion = null;
      }
      if (!sesion) return;
      let destino = null;
      try {
        destino = typeof sesion.getItem === "function" ? sesion.getItem("dh:volver") : sesion["dh:volver"];
      } catch {
        destino = null;
      }
      if (typeof destino !== "string" || destino.indexOf("/dualidad/") !== 0) return;
      if (!doc.querySelector(".ts-header")) return;
      try {
        if (typeof sesion.removeItem === "function") sesion.removeItem("dh:volver");
        else delete sesion["dh:volver"];
      } catch {
        // Sin almacenamiento no se puede borrar la clave; se navega igual.
      }
      const viaje = raiz.location || (typeof location !== "undefined" ? location : null);
      try {
        if (viaje && typeof viaje.assign === "function") viaje.assign(destino);
        else if (viaje) viaje.href = destino;
      } catch {
        try {
          if (viaje) viaje.href = destino;
        } catch {
          // La navegación tampoco puede tumbar el selector.
        }
      }
    };

    const aplicar = () => {
      const first = doc.querySelector(".ts-first");
      const shells = doc.querySelectorAll(".cc-shell");
      if (!first && shells.length === 0) return;
      volver();
      asegurarEstilo();
      if (first) asegurarInicio(first);
      asegurarDialogo(shells);
    };

    const iniciar = () => {
      if (!doc.body) return;
      aplicar();
      const MO = raiz.MutationObserver || (typeof MutationObserver !== "undefined" ? MutationObserver : null);
      if (!MO) return;
      const raf =
        typeof raiz.requestAnimationFrame === "function"
          ? raiz.requestAnimationFrame.bind(raiz)
          : typeof requestAnimationFrame === "function"
            ? requestAnimationFrame
            : (fn) => setTimeout(fn, 16);
      let pendiente = false;
      const programar = () => {
        if (pendiente) return;
        pendiente = true;
        raf(() => {
          pendiente = false;
          aplicar();
        });
      };
      const observador = new MO(programar);
      observador.observe(doc.body, { childList: true, subtree: true });
    };

    if (doc.body) iniciar();
    else doc.addEventListener("DOMContentLoaded", iniciar, { once: true });
  } catch {
    // El selector nunca debe tumbar la página del juego.
  }
})();
