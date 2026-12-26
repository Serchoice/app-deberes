// Almacenamiento local en JSON (carpeta de datos del usuario de Windows).
// Guarda: clave de acceso (solo su hash), clave de la API, perfiles de alumnos
// y los materiales generados. Nunca guarda cuentas de webs de terceros.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { anotar } = require('../renderer/entrenar');

const DEFAULTS = {
  version: 1,
  claveHash: null, // { salt, hash } con scrypt
  apiKey: '',
  perfiles: [],
  materiales: [],
  demo: { dia: '', usos: 0 },
  // Saldo de la cuenta de la API: lo anotan los padres; la app resta el gasto estimado.
  saldo: { recargado: 0, gastado: 0, aviso: 1 },
  guardarApuntes: true, // guardar copia de las páginas importadas para reutilizarlas
  apuntes: null, // biblioteca de apuntes de cada alumno: [{ perfilId, tipo, ruta, nombre, fecha }]
  // Correo para enviar materiales. La contraseña se guarda cifrada por Windows (safeStorage).
  esfuerzo: 'high', // nivel de razonamiento de la IA: medium | high | xhigh
  consumo: [], // registro real de cada llamada a la IA: modelo, tokens, coste, tiempo
  correo: { modo: 'auto', nombre: '', email: '', smtp: null, claveCifrada: '', contactos: [] },
};

class Store {
  constructor(dir) {
    this.file = path.join(dir, 'estudia-datos.json');
    this.data = { ...DEFAULTS };
    try {
      if (fs.existsSync(this.file)) {
        this.data = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(this.file, 'utf8')) };
      }
    } catch (e) {
      // Si el archivo está dañado se guarda una copia y se empieza de cero.
      try { fs.copyFileSync(this.file, this.file + '.danado'); } catch (_) {}
    }
  }

  // ---- Biblioteca de apuntes ----
  // Se guarda cada apunte en cuanto se añade, se haya generado algo con él o no.
  bibliotecaApuntes() {
    if (!Array.isArray(this.data.apuntes)) {
      // Migración desde versiones que solo los guardaban dentro de cada material.
      const vistos = new Set(); this.data.apuntes = [];
      for (const m of this.data.materiales) {
        for (const f of m.fuentesGuardadas || []) {
          const k = m.perfilId + '|' + f.ruta;
          if (vistos.has(k)) continue;
          vistos.add(k);
          this.data.apuntes.push({ perfilId: m.perfilId, tipo: f.tipo, ruta: f.ruta, nombre: f.nombre, fecha: m.creado });
        }
      }
    }
    return this.data.apuntes;
  }

  addApunte(perfilId, f) {
    const lib = this.bibliotecaApuntes();
    if (!perfilId || !f || !f.ruta) return;
    const previo = lib.find((a) => a.perfilId === perfilId && a.ruta === f.ruta);
    if (previo) { previo.fecha = new Date().toISOString(); previo.nombre = f.nombre || previo.nombre; } else {
      lib.push({ perfilId, tipo: f.tipo, ruta: f.ruta, nombre: f.nombre, fecha: new Date().toISOString() });
    }
    this.save();
  }

  quitarApuntes(perfilId, rutas) {
    const set = new Set(rutas);
    this.data.apuntes = this.bibliotecaApuntes().filter((a) => !(a.perfilId === perfilId && set.has(a.ruta)));
    for (const m of this.data.materiales) {
      if (m.perfilId === perfilId && m.fuentesGuardadas) m.fuentesGuardadas = m.fuentesGuardadas.filter((f) => !set.has(f.ruta));
    }
    this.save();
  }

  // ¿Alguien sigue usando esta copia guardada?
  rutaEnUso(ruta) {
    return this.bibliotecaApuntes().some((a) => a.ruta === ruta)
      || this.data.materiales.some((m) => (m.fuentesGuardadas || []).some((f) => f.ruta === ruta));
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
  }

  // ---- Clave de acceso ----
  hasClave() { return !!this.data.claveHash; }

  setClave(clave) {
    if (!clave || String(clave).length < 4) throw new Error('La clave debe tener al menos 4 caracteres.');
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(String(clave), salt, 64).toString('hex');
    this.data.claveHash = { salt, hash };
    this.save();
  }

  checkClave(clave) {
    const h = this.data.claveHash;
    if (!h) return false;
    const test = crypto.scryptSync(String(clave || ''), h.salt, 64);
    const real = Buffer.from(h.hash, 'hex');
    return test.length === real.length && crypto.timingSafeEqual(test, real);
  }

  // ---- Modo muestra: límite de usos diarios ----
  demoUsosRestantes(limite) {
    const hoy = new Date().toISOString().slice(0, 10);
    if (this.data.demo.dia !== hoy) this.data.demo = { dia: hoy, usos: 0 };
    return Math.max(0, limite - this.data.demo.usos);
  }

  demoGastarUso() {
    const hoy = new Date().toISOString().slice(0, 10);
    if (this.data.demo.dia !== hoy) this.data.demo = { dia: hoy, usos: 0 };
    this.data.demo.usos += 1;
    this.save();
  }

  // ---- Saldo (estimación) ----
  getSaldo() {
    const s = { ...DEFAULTS.saldo, ...(this.data.saldo || {}) };
    return { ...s, restante: Math.round((s.recargado - s.gastado) * 100) / 100 };
  }

  anotarGasto(dolares) {
    const s = { ...DEFAULTS.saldo, ...(this.data.saldo || {}) };
    s.gastado = Math.round((s.gastado + (Number(dolares) || 0)) * 10000) / 10000;
    this.data.saldo = s; this.save();
    return this.getSaldo();
  }

  // Fija el saldo que hay ahora en la cuenta (por ejemplo, el que se ve en la web de Anthropic).
  fijarSaldo(restante, aviso) {
    const s = { ...DEFAULTS.saldo, ...(this.data.saldo || {}) };
    if (restante !== null && restante !== undefined && restante !== '') {
      const r = Math.max(0, Number(String(restante).replace(',', '.')) || 0);
      s.recargado = Math.round((r + s.gastado) * 10000) / 10000;
    }
    if (aviso !== undefined && aviso !== '') s.aviso = Math.max(0, Number(String(aviso).replace(',', '.')) || 0);
    this.data.saldo = s; this.save();
    return this.getSaldo();
  }

  sumarRecarga(dolares) {
    const s = { ...DEFAULTS.saldo, ...(this.data.saldo || {}) };
    s.recargado = Math.round((s.recargado + Math.max(0, Number(String(dolares).replace(',', '.')) || 0)) * 10000) / 10000;
    this.data.saldo = s; this.save();
    return this.getSaldo();
  }

  // ---- Perfiles ----
  listPerfiles() { return this.data.perfiles; }

  upsertPerfil(p) {
    const perfil = normalizaPerfil(p);
    const i = this.data.perfiles.findIndex((x) => x.id === perfil.id);
    if (i >= 0) this.data.perfiles[i] = perfil; else this.data.perfiles.push(perfil);
    this.save();
    return perfil;
  }

  setDescanso(perfilId, d) {
    const p = this.data.perfiles.find((x) => x.id === perfilId);
    if (!p) throw new Error('No encuentro ese alumno.');
    p.descanso = normalizaPerfil({ ...p, descanso: d }).descanso;
    this.save();
    return p.descanso;
  }

  getCorreo() { return { ...DEFAULTS.correo, ...(this.data.correo || {}) }; }
  setCorreo(c) { this.data.correo = { ...this.getCorreo(), ...c }; this.save(); return this.getCorreo(); }
  addContactos(lista) {
    const c = this.getCorreo();
    const todos = [...new Set([...(lista || []).map((x) => x.toLowerCase()), ...c.contactos])].slice(0, 30);
    this.setCorreo({ contactos: todos });
  }

  deletePerfil(id) {
    this.data.perfiles = this.data.perfiles.filter((p) => p.id !== id);
    this.data.materiales = this.data.materiales.filter((m) => m.perfilId !== id);
    if (this.data.mates) delete this.data.mates[id];
    this.save();
  }

  // ---- Materiales ----
  listMateriales(perfilId) {
    return this.data.materiales.filter((m) => m.perfilId === perfilId)
      .sort((a, b) => (b.creado || '').localeCompare(a.creado || ''));
  }

  addMaterial(m) {
    const mat = { id: crypto.randomUUID(), creado: new Date().toISOString(), ...m };
    this.data.materiales.push(mat);
    this.save();
    return mat;
  }

  getMaterial(id) { return this.data.materiales.find((m) => m.id === id); }

  deleteMaterial(id) {
    this.data.materiales = this.data.materiales.filter((m) => m.id !== id);
    this.save();
  }

  anotarConsumo(e) {
    this.data.consumo = [...(this.data.consumo || []), { fecha: new Date().toISOString(), ...e }].slice(-300);
    this.save();
  }

  // Test online: aciertos y fallos de cada pregunta del banco.
  anotarRespuesta(materialId, i, ok) {
    const m = this.getMaterial(materialId);
    if (!m || !((m.datos.preguntas || [])[i])) return null;
    m.progreso = anotar(m.progreso || {}, i, !!ok);
    this.save();
    return m.progreso;
  }

  // Matemáticas: aciertos a la primera por alumno, tema y nivel.
  progresoMates(perfilId) { return ((this.data.mates || {})[perfilId]) || {}; }
  anotarMates(perfilId, tema, nivel, bien, total) {
    const t = Math.max(0, Math.min(100, Math.round(Number(total)) || 0)); const b = Math.max(0, Math.min(t, Math.round(Number(bien)) || 0));
    if (!t || !/^[a-z]+$/.test(tema) || ![1, 2, 3].includes(nivel) || !this.data.perfiles.some((p) => p.id === perfilId)) return this.progresoMates(perfilId);
    const m = { ...(this.data.mates || {}) }; const mio = { ...(m[perfilId] || {}) }; const antes = (mio[tema] || {})[nivel] || { bien: 0, total: 0 };
    mio[tema] = { ...(mio[tema] || {}), [nivel]: { bien: antes.bien + b, total: antes.total + t } };
    m[perfilId] = mio; this.data.mates = m; this.save();
    return mio;
  }

  addResultado(materialId, resultado) {
    const m = this.getMaterial(materialId);
    if (!m) return;
    m.resultados = m.resultados || [];
    m.resultados.push({ fecha: new Date().toISOString(), ...resultado });
    this.save();
  }
}

// Curso orientativo según la edad (sistema educativo español).
function cursoPorEdad(edad) {
  const e = Number(edad);
  if (!e || e < 6) return 'Infantil';
  if (e <= 11) return `${e - 5}º de Primaria`;
  if (e <= 15) return `${e - 11}º de ESO`;
  if (e <= 17) return `${e - 15}º de Bachillerato`;
  return 'Adulto';
}

function temaPorEdad(edad) {
  return Number(edad) <= 10 ? 'infantil' : 'juvenil';
}

function normalizaPerfil(p) {
  const edad = Math.max(5, Math.min(99, Number(p.edad) || 10));
  return {
    id: p.id || crypto.randomUUID(),
    nombre: String(p.nombre || 'Alumno').slice(0, 40),
    edad,
    curso: p.curso || cursoPorEdad(edad),
    tema: p.tema || temaPorEdad(edad),
    premios: Array.isArray(p.premios) ? p.premios
      .map((x) => ({ minimo: Number(x.minimo) || 0, premio: String(x.premio || '').slice(0, 120) }))
      .filter((x) => x.premio) : [],
    descanso: {
      activo: p.descanso ? !!p.descanso.activo : true,
      estudioMin: Math.max(5, Math.min(180, Math.round(Number(p.descanso && p.descanso.estudioMin) || 25))),
      descansoMin: Math.max(1, Math.min(60, Math.round(Number(p.descanso && p.descanso.descansoMin) || 5))),
    },
    exportacion: {
      formato: (p.exportacion && p.exportacion.formato) || 'pdf',
      color: p.exportacion ? p.exportacion.color !== false : true,
    },
  };
}

module.exports = { Store, cursoPorEdad, temaPorEdad, normalizaPerfil };
