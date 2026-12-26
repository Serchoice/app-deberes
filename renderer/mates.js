// Motor de matemáticas de EstudIA: hace las cuentas con números exactos y las explica paso a paso.
// Sin IA y sin conexión. Lo usan la pantalla de matemáticas, las pruebas y las fichas.
//   explicar('845 : 7')  → { titulo, expr, pasos: [{ t, r, q }], resultado, valor }
//     t = explicación · r = cómo va la cuenta (líneas de ancho fijo) · q = { p, ok, ops } pregunta al alumno
/* eslint-disable no-undef */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(); else raiz.Mates = fabrica();
}(typeof self !== 'undefined' ? self : this, () => {
  // ---------- Números exactos (fracciones de enteros grandes) ----------
  const abs = (a) => (a < 0n ? -a : a);
  const mcdB = (a, b) => { a = abs(a); b = abs(b); while (b) [a, b] = [b, a % b]; return a || 1n; };
  const R = (n, d = 1n) => { n = BigInt(n); d = BigInt(d); if (d < 0n) { n = -n; d = -d; } const g = mcdB(n, d); return { n: n / g, d: d / g }; };
  const OP = {
    '+': (a, b) => R(a.n * b.d + b.n * a.d, a.d * b.d), '−': (a, b) => R(a.n * b.d - b.n * a.d, a.d * b.d),
    '×': (a, b) => R(a.n * b.n, a.d * b.d),
    ':': (a, b) => { if (!b.n) throw new Error('No se puede dividir entre 0.'); return R(a.n * b.d, a.d * b.n); },
  };
  const igualR = (a, b) => a.n === b.n && a.d === b.d;
  // 3,5 · 1.234,5 · 0.25 · 3/4 · 12 € · 25 % → número exacto (o null si no es un número)
  function numero(txt) {
    let t = String(txt == null ? '' : txt).trim().replace(/−/g, '-').replace(/^(x|y)\s*=\s*/i, '').replace(/\s*(€|%|°|º|[a-zA-Záéíóúñ]+[²³]?(\/[a-z]+)?)\.?$/i, '').replace(/(\d) (?=\d{3}\b)/g, '$1');
    const f = t.match(/^(-?\d+)\s*\/\s*(-?\d+)$/);
    if (f) return BigInt(f[2]) ? R(f[1], f[2]) : null;
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) && !/^-?0/.test(t)) t = t.replace(/\./g, '');
    t = t.replace(',', '.');
    if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
    const [e, d = ''] = t.split('.');
    return R(BigInt(e.replace('-', '') + d) * (t[0] === '-' ? -1n : 1n), 10n ** BigInt(d.length));
  }
  function decimales(d) { let k = 0; let p = 1n; while (k < 13) { if (p % d === 0n) return k; k++; p *= 10n; } return -1; }
  function fmt(r) {
    if (r.d === 1n) return String(r.n);
    const k = decimales(r.d);
    if (k < 0 || k > 6) return `${r.n}/${r.d}`;
    const s = String(abs(r.n) * 10n ** BigInt(k) / r.d).padStart(k + 1, '0');
    return `${r.n < 0n ? '-' : ''}${s.slice(0, -k)},${s.slice(-k)}`;
  }
  const frac = (r) => (r.d === 1n ? String(r.n) : `${r.n}/${r.d}`);
  function igual(resp, bueno) { const a = numero(resp); const b = numero(bueno); return !!a && !!b && igualR(a, b); }

  // ---------- Ayudas ----------
  const paso = (t, r, q) => ({ t, ...(r ? { r } : {}), ...(q ? { q } : {}) });
  const preg = (p, ok, ops) => ({ p, ok: String(ok), ...(ops ? { ops } : {}) });
  const COLS = ['unidades', 'decenas', 'centenas', 'unidades de millar', 'decenas de millar', 'centenas de millar', 'millones', 'decenas de millón', 'centenas de millón'];
  const DECS = ['décimas', 'centésimas', 'milésimas', 'diezmilésimas'];
  const nombreCol = (i, dec) => (i < dec ? DECS[dec - i - 1] || `decimal ${dec - i}` : COLS[i - dec] || `columna ${i - dec + 1}`);
  const decDe = (t) => (String(t).split(',')[1] || '').length;
  const escalar = (t, dec) => { const [e, d = ''] = String(t).split(','); return BigInt(e + d.padEnd(dec, '0')); };
  const coma = (s, dec) => (dec ? `${s.slice(0, -dec)},${s.slice(-dec)}` : s);

  // ---------- Suma y resta en columnas ----------
  function sumar(nums) {
    const dec = Math.max(...nums.map(decDe)); const v = nums.map((n) => escalar(n, dec));
    const total = String(v.reduce((a, b) => a + b, 0n)).padStart(dec + 1, '0');
    const W = total.length; const filas = v.map((x) => String(x).padStart(dec + 1, '0').padStart(W, ' '));
    const llevadas = Array(W).fill(' '); const res = Array(W).fill(' ');
    const ver = () => {
      const l = [];
      if (llevadas.some((x) => x !== ' ')) l.push(`  ${coma(llevadas.join(''), dec).replace(',', ' ')}   ← me llevo`);
      filas.forEach((f, i) => l.push(`${i === filas.length - 1 ? '+ ' : '  '}${coma(f, dec)}`));
      l.push('─'.repeat(W + (dec ? 1 : 0) + 2)); l.push(`  ${coma(res.join(''), dec).replace(',', res[W - dec] && res[W - dec] !== ' ' ? ',' : ' ')}`);
      return l;
    };
    const pasos = [paso(`Coloco los números uno debajo de otro, con las unidades debajo de las unidades${dec ? ' y las comas en la misma columna (si faltan decimales, relleno con ceros)' : ''}. Empiezo por la derecha.`, ver())];
    let lleva = 0;
    for (let i = 0; i < W; i++) {
      const p = W - 1 - i; const ds = filas.map((f) => f[p]).filter((c) => c !== ' ').map(Number);
      if (!ds.length) { res[p] = String(lleva); pasos.push(paso(`Ya no quedan cifras: bajo el ${lleva} que me llevaba.`, ver())); break; }
      const s = ds.reduce((a, b) => a + b, 0) + lleva;
      const cuenta = ds.join(' + ') + (lleva ? ` + ${lleva} que me llevaba` : '');
      const ultima = p === 0; res[p] = String(ultima ? s : s % 10);
      const nl = Math.floor(s / 10);
      if (!ultima && nl) llevadas[p - 1] = String(nl);
      pasos.push(ds.length === 1 && !lleva ? paso(`En las ${nombreCol(i, dec)} solo hay un ${s}: lo bajo.`, ver()) : paso(`Sumo las ${nombreCol(i, dec)}: ${cuenta} = ${s}. ${!ultima && nl ? `Escribo ${s % 10} y me llevo ${nl}.` : `Escribo ${s}.`}`, ver(), preg(`En las ${nombreCol(i, dec)}, ¿cuánto es ${cuenta}?`, s)));
      lleva = nl;
    }
    return pasos;
  }
  function restar(a, b) { // a ≥ b ≥ 0
    const dec = Math.max(decDe(a), decDe(b)); const W0 = String(escalar(a, dec)).padStart(dec + 1, '0');
    const W = W0.length; const B = String(escalar(b, dec)).padStart(dec + 1, '0').padStart(W, ' ');
    const res = Array(W).fill(' ');
    const ver = () => [`  ${coma(W0, dec)}`, `− ${coma(B, dec)}`, '─'.repeat(W + (dec ? 1 : 0) + 2), `  ${coma(res.join(''), dec).replace(',', dec && res[W - dec] !== ' ' ? ',' : ' ')}`];
    const pasos = [paso(`Pongo arriba el número mayor (${a}) y debajo el menor (${b})${dec ? ', con las comas en la misma columna y ceros donde falten decimales' : ''}. Empiezo por la derecha.`, ver())];
    let lleva = 0;
    for (let i = 0; i < W; i++) {
      const p = W - 1 - i; const ar = Number(W0[p]); const ab = B[p] === ' ' ? 0 : Number(B[p]); const q = ab + lleva;
      const antes = lleva ? `${ab} más 1 que me llevaba son ${q}. ` : '';
      let t; let x;
      if (B[p] === ' ' && !lleva) { x = ar; t = `En las ${nombreCol(i, dec)} no hay nada que quitar: bajo el ${ar}.`; } else if (ar >= q) { x = ar - q; t = `En las ${nombreCol(i, dec)}: ${antes}${antes ? 'De' : 'de'} ${q} a ${ar} van ${x}. Escribo ${x}.`; lleva = 0; } else {
        x = ar + 10 - q; t = `En las ${nombreCol(i, dec)}: ${antes}${antes ? 'A' : 'a'} ${ar} no le puedo quitar ${q}, así que cuento hasta ${ar + 10}: de ${q} a ${ar + 10} van ${x}. Escribo ${x} y me llevo 1 para la columna siguiente.`; lleva = 1;
      }
      res[p] = String(x);
      pasos.push(paso(t, ver(), preg(`En las ${nombreCol(i, dec)}, ¿qué cifra escribo?`, x)));
    }
    const limpio = res.join('').replace(/^0+(?=\d)/, '');
    if (limpio.length < res.length && res.length - limpio.length > 0 && limpio.length > dec) pasos.push(paso(`Los ceros de delante no se escriben: queda ${coma(limpio, dec)}.`));
    return pasos;
  }

  // ---------- Multiplicación ----------
  function detalleFila(A, c) {
    let lleva = 0; const out = [];
    for (let i = A.length - 1; i >= 0; i--) {
      const p = Number(A[i]) * c + lleva; const base = `${c} × ${A[i]} = ${Number(A[i]) * c}${lleva ? `, más ${lleva} que me llevaba, ${p}` : ''}`;
      out.push({ base, p, ult: i === 0, esc: i === 0 ? p : p % 10, lleva: Math.floor(p / 10), q: `${c} × ${A[i]}${lleva ? ` + ${lleva}` : ''}` });
      lleva = Math.floor(p / 10);
    }
    return out;
  }
  const dicho = (d) => `${d.base}. ${!d.ult && d.lleva ? `Escribo ${d.esc} y me llevo ${d.lleva}.` : `Escribo ${d.esc}.`}`;
  function multiplicar(a, b) {
    const dec = decDe(a) + decDe(b); let A = String(escalar(a, decDe(a))); let B = String(escalar(b, decDe(b)));
    let cambio = false;
    if (B.length > A.length) { [A, B] = [B, A]; cambio = true; }
    const total = String(BigInt(A) * BigInt(B)); const W = Math.max(total.length, A.length, B.length) + 2;
    const cab = [A.padStart(W), `×${B.padStart(W - 1)}`, '─'.repeat(W)]; const filas = [];
    const pasos = [paso(`Coloco ${A} arriba y ${B} debajo${dec ? ', de momento sin comas' : ''}.${cambio ? ' Pongo arriba el que tiene más cifras: el orden no cambia el resultado y así es más corto.' : ''} Empiezo por la derecha.`, cab)];
    const bs = [...B].reverse();
    if (bs.length === 1) {
      let hecho = '';
      detalleFila(A, Number(B)).forEach((d) => { hecho = String(d.esc) + hecho; pasos.push(paso(dicho(d), [...cab, hecho.padStart(W)], preg(`¿Cuánto es ${d.q}?`, d.p))); });
    } else {
      bs.forEach((c, i) => {
        const v = String(BigInt(A) * BigInt(c)); filas.push(v.padStart(W - i));
        const hueco = i ? ` Como el ${c} está en las ${nombreCol(i, 0)}, empiezo a escribir ${i === 1 ? 'un hueco' : `${i} huecos`} más a la izquierda.` : '';
        const t = c === '0' ? `Multiplico por ${c}: todo da 0.${hueco}` : `Multiplico ${A} por ${c}: ${detalleFila(A, Number(c)).map(dicho).join(' ')}${hueco}`;
        pasos.push(paso(t, [...cab, ...filas], preg(`¿Cuánto es ${A} × ${c}?`, v)));
      });
      pasos.push(paso(`Sumo las filas, cada cifra en su columna: ${total}.`, [...cab, ...filas, '─'.repeat(W), total.padStart(W)], preg('Suma las filas. ¿Cuánto da?', total)));
    }
    if (dec) {
      const r = fmt(R(BigInt(total), 10n ** BigInt(dec)));
      pasos.push(paso(`Ahora la coma: cuento los decimales de los dos números (${decDe(a)} + ${decDe(b)} = ${dec}) y separo ${dec} ${dec === 1 ? 'cifra' : 'cifras'} desde la derecha: ${r}.`, undefined, preg('¿Dónde va la coma? Escribe el resultado', r)));
    }
    return pasos;
  }

  // ---------- División ----------
  function dividir(a, b, conDecimales) {
    const pasos = []; const db = decDe(b); let D = String(a); const d = escalar(b, db);
    if (!d) throw new Error('No se puede dividir entre 0: ningún número multiplicado por 0 da el dividendo.');
    if (db) {
      D = fmt(R(escalar(a, Math.max(decDe(a), db)) * 10n ** BigInt(db), 10n ** BigInt(Math.max(decDe(a), db))));
      pasos.push(paso(`El divisor tiene decimales. Multiplico los dos números por ${10 ** db} para quitarle la coma; el resultado no cambia: ${D} : ${d}.`));
    }
    const [ent, decs = ''] = D.split(','); let cifras = ent + decs; const nEnt = ent.length;
    const quiereDec = conDecimales || !!decs || !!db;
    const maxExtra = 3; const filas = []; let coc = ''; let i = 0; let cur = 0n; let extra = 0; let comaPuesta = false;
    const col = (k) => k + (cifras.length > nEnt && k >= nEnt ? 1 : 0);
    const ver = () => {
      const izq = [cifras.length > nEnt ? `${cifras.slice(0, nEnt)},${cifras.slice(nEnt)}` : cifras, ...filas.map((f) => f.t.padStart(col(f.k) + 1))];
      const an = Math.max(...izq.map((x) => x.length)) + 1; const der = [`│ ${d}`, `├${'─'.repeat(Math.max(String(d).length, coc.length) + 2)}`, `│ ${coc}`];
      return Array.from({ length: Math.max(izq.length, 3) }, (_, k) => `${(izq[k] || '').padEnd(an)}${der[k] || ''}`.trimEnd());
    };
    // Primeras cifras que se toman
    let k = 1; while (k < nEnt && BigInt(cifras.slice(0, k)) < d) k++;
    cur = BigInt(cifras.slice(0, k)); i = k - 1;
    pasos.push(paso(`Miro el divisor, ${d}, y tomo del dividendo las primeras cifras que lo contengan: ${cur}.${cur < d ? ` Como ${cur} es menor que ${d}, el cociente empieza por 0.` : ''}`, ver()));
    for (;;) {
      const q = cur / d; const prod = q * d; const resto = cur - prod;
      if (i >= nEnt && !comaPuesta) { coc += ','; comaPuesta = true; }
      coc += String(q); filas.push({ t: String(resto).padStart(1, '0'), k: i });
      pasos.push(paso(`¿Cuántas veces cabe ${d} en ${cur}? ${q === 0n ? `Ninguna: escribo 0 en el cociente.` : `${q} ${q === 1n ? 'vez' : 'veces'}, porque ${d} × ${q} = ${prod}${q < 9n ? ` y ${d} × ${q + 1n} = ${prod + d} ya se pasa` : ''}.`} Resto: ${cur} − ${prod} = ${resto}.`, ver(), preg(`¿Cuántas veces cabe ${d} en ${cur}?`, q)));
      if (i + 1 >= cifras.length) {
        if (resto === 0n || !quiereDec || extra >= maxExtra) { cur = resto; break; }
        cifras += '0'; extra++;
      }
      i++; const c = cifras[i]; filas[filas.length - 1] = { t: `${resto}${c}`, k: i }; cur = resto * 10n + BigInt(c);
      const entraDec = i === nEnt;
      pasos.push(paso(`${extra && i >= nEnt + decs.length ? 'Todavía sobra algo: añado un 0' : `Bajo la cifra siguiente, ${c}`}${entraDec ? ', y como ya son decimales pongo la coma en el cociente' : ''}. Ahora tengo ${cur}.`, ver()));
    }
    const exacto = cur === 0n;
    const valor = R(escalar(coc, decDe(coc)), 10n ** BigInt(decDe(coc)));
    if (!quiereDec) pasos.push(paso(`Compruebo con la prueba: divisor × cociente + resto = ${d} × ${coc} + ${cur} = ${d * BigInt(coc) + cur}. Tiene que dar el dividendo, ${D}. ¡Correcto!`, undefined, preg(`La prueba: ¿cuánto es ${d} × ${coc} + ${cur}?`, d * BigInt(coc) + cur)));
    else if (exacto) pasos.push(paso(`Compruebo: ${d} × ${fmt(valor)} = ${D}. ¡Correcto!`));
    return { pasos, valor, resto: quiereDec ? 0n : cur, aproximado: quiereDec && !exacto,
      resultado: quiereDec ? `${fmt(valor)}${exacto ? '' : '… (aproximado)'}` : cur ? `cociente ${coc} y resto ${cur}` : coc };
  }

  // ---------- Fracciones ----------
  function simplificar(r0) { // { n, d } sin simplificar
    const g = mcdB(r0.n, r0.d); const s = R(r0.n, r0.d);
    if (g === 1n) return paso(`${r0.n}/${r0.d} ya no se puede simplificar${r0.d === 1n ? `: es ${r0.n}` : ''}.`);
    return paso(`Simplifico: divido arriba y abajo entre ${g} (es el máximo común divisor). ${r0.n}/${r0.d} = ${frac(s)}.`, undefined, preg(`Simplifica ${r0.n}/${r0.d} todo lo que puedas`, frac(s)));
  }
  function fracciones(a, op, b) {
    const pasos = []; let f;
    if (op === '+' || op === '−') {
      const m = a.d * b.d / mcdB(a.d, b.d); const x = a.n * (m / a.d); const y = b.n * (m / b.d);
      if (a.d === b.d) pasos.push(paso(`Tienen el mismo denominador (${a.d}): los trozos son del mismo tamaño y se pueden ${op === '+' ? 'sumar' : 'restar'} directamente.`));
      else {
        pasos.push(paso(`Los denominadores son distintos: los trozos no son del mismo tamaño. Busco uno común, el mínimo común múltiplo de ${a.d} y ${b.d}, que es ${m}.`, undefined, preg(`¿Cuál es el mínimo común múltiplo de ${a.d} y ${b.d}?`, m)));
        pasos.push(paso(`Cambio la primera: ${m} : ${a.d} = ${m / a.d}, y ${a.n} × ${m / a.d} = ${x}. Entonces ${a.n}/${a.d} = ${x}/${m}.`, undefined, preg(`${a.n}/${a.d} = ?/${m}. ¿Qué número va arriba?`, x)));
        pasos.push(paso(`Cambio la segunda: ${m} : ${b.d} = ${m / b.d}, y ${b.n} × ${m / b.d} = ${y}. Entonces ${b.n}/${b.d} = ${y}/${m}.`, undefined, preg(`${b.n}/${b.d} = ?/${m}. ¿Qué número va arriba?`, y)));
      }
      f = { n: op === '+' ? x + y : x - y, d: m };
      pasos.push(paso(`${op === '+' ? 'Sumo' : 'Resto'} los numeradores y dejo el mismo denominador: ${x} ${op} ${y} = ${f.n}. Queda ${f.n}/${m}.`, undefined, preg(`¿Cuánto es ${x} ${op} ${y}?`, f.n)));
    } else {
      if (op === ':') {
        if (!b.n) throw new Error('No se puede dividir entre 0.');
        pasos.push(paso(`Dividir entre una fracción es multiplicar por su inversa: le doy la vuelta a la segunda. ${a.n}/${a.d} : ${b.n}/${b.d} = ${a.n}/${a.d} × ${b.d}/${b.n}.`, undefined, preg(`¿Cuál es la inversa de ${b.n}/${b.d}?`, `${b.d}/${b.n}`)));
        b = { n: b.d, d: b.n };
      }
      f = { n: a.n * b.n, d: a.d * b.d };
      pasos.push(paso(`Multiplico los numeradores: ${a.n} × ${b.n} = ${f.n}.`, undefined, preg(`¿Cuánto es ${a.n} × ${b.n}?`, f.n)));
      pasos.push(paso(`Multiplico los denominadores: ${a.d} × ${b.d} = ${f.d}. Queda ${f.n}/${f.d}.`, undefined, preg(`¿Cuánto es ${a.d} × ${b.d}?`, f.d)));
    }
    if (f.n) pasos.push(simplificar(f));
    return { pasos, valor: R(f.n, f.d) };
  }

  // ---------- mcm y mcd ----------
  function factorizar(n) { const f = []; let p = 2n; while (p * p <= n) { while (n % p === 0n) { f.push(p); n /= p; } p += p === 2n ? 1n : 2n; } if (n > 1n) f.push(n); return f; }
  const potencias = (f) => { const m = new Map(); f.forEach((p) => m.set(p, (m.get(p) || 0) + 1)); return m; };
  const verPot = (m) => [...m].map(([p, k]) => (k > 1 ? `${p}${[...String(k)].map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]).join('')}` : `${p}`)).join(' × ') || '1';
  function divisores(cual, nums) {
    const pasos = []; const ms = nums.map((n) => {
      const f = factorizar(n); let x = n; const an = String(n).length;
      const r = [...f.map((p) => { const l = `${String(x).padStart(an)} │ ${p}`; x /= p; return l; }), `${'1'.padStart(an)} │`];
      pasos.push(paso(`Descompongo ${n} en factores primos, probando con 2, 3, 5, 7…: ${n} = ${verPot(potencias(f))}.`, r)); return potencias(f);
    });
    const primos = [...new Set(ms.flatMap((m) => [...m.keys()]))].sort((a, b) => (a < b ? -1 : 1)); const el = new Map();
    for (const p of primos) { const ks = ms.map((m) => m.get(p) || 0); const k = cual === 'mcm' ? Math.max(...ks) : Math.min(...ks); if (k) el.set(p, k); }
    let v = 1n; el.forEach((k, p) => { v *= p ** BigInt(k); });
    pasos.push(paso(cual === 'mcm' ? `Mínimo común múltiplo: tomo todos los factores, comunes y no comunes, con el exponente mayor: ${verPot(el)} = ${v}.`
      : `Máximo común divisor: tomo solo los factores que están en todos, con el exponente menor: ${el.size ? verPot(el) : 'no hay ninguno en común, así que es 1'}${el.size ? ` = ${v}` : ''}.`, undefined, preg(`¿Cuál es el ${cual === 'mcm' ? 'mínimo común múltiplo' : 'máximo común divisor'}?`, v)));
    pasos.push(paso(cual === 'mcm' ? `Compruebo: ${v} se puede dividir exactamente entre ${nums.join(' y ')}.` : `Compruebo: ${nums.join(' y ')} se pueden dividir exactamente entre ${v}.`));
    return { pasos, valor: R(v) };
  }

  // ---------- Operaciones combinadas ----------
  function trocear(t) {
    const out = []; const re = /\s*(\d+(?:,\d+)?|[-+−×:^()])/y; let m; let i = 0;
    while (i < t.length) { re.lastIndex = i; m = re.exec(t); if (!m) { if (!t.slice(i).trim()) break; return null; } out.push(/\d/.test(m[1]) ? numero(m[1]) : m[1] === '-' ? '−' : m[1]); i = re.lastIndex; }
    // Signos menos que no son restas
    const r = [];
    for (let k = 0; k < out.length; k++) {
      const x = out[k]; const ant = r[r.length - 1];
      if (x === '−' && (ant === undefined || (typeof ant === 'string' && ant !== ')'))) {
        const s = out[k + 1]; if (s && typeof s === 'object') { r.push(R(-s.n, s.d)); k++; } else if (s === '(') r.push(R(-1), '×'); else return null;
      } else if (x === '(' && ant !== undefined && (typeof ant === 'object' || ant === ')')) r.push('×', x);
      else r.push(x);
    }
    return r;
  }
  const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  function pintar(ts) {
    let s = '';
    ts.forEach((x, i) => {
      if (typeof x === 'object') { const f = fmt(x); if (ts[i - 1] === '^') s += [...f].map((c) => SUP[c] || c).join(''); else s += x.n < 0n && i && ts[i - 1] !== '(' ? `(${f})` : /\//.test(f) && ts.length > 1 ? `(${f})` : f; } else if (x === '^') s += '';
      else if (x === '(' || x === ')') s += x; else s += ` ${x} `;
    });
    return s;
  }
  function combinada(ts) {
    const pasos = []; let guarda = 0;
    const valida = (x, i) => { const a = ts[i - 1]; const num = (y) => typeof y === 'object'; if (num(x) || x === '(') return a === undefined || (!num(a) && a !== ')'); return a !== undefined && (num(a) || a === ')'); };
    if (!ts.every(valida) || typeof ts[ts.length - 1] === 'string' && ts[ts.length - 1] !== ')' || ts.filter((x) => x === '(').length !== ts.filter((x) => x === ')').length) return null;
    pasos.push(paso(`El orden es: primero los paréntesis, luego las potencias, después multiplicaciones y divisiones (de izquierda a derecha) y al final sumas y restas.`, [pintar(ts)]));
    while (ts.length > 1 && guarda++ < 60) {
      let fin = ts.indexOf(')'); let ini = 0; const par = fin >= 0;
      if (par) { ini = ts.lastIndexOf('(', fin); if (ini < 0) return null; ini++; } else fin = ts.length;
      let k = -1;
      for (const g of [['^'], ['×', ':'], ['+', '−']]) { k = ts.findIndex((x, i) => i >= ini && i < fin && g.includes(x)); if (k >= 0) break; }
      if (k < 0) { ts = [...ts.slice(0, ini - 1), ts[ini], ...ts.slice(fin + 1)]; continue; }
      const [a, op, b] = [ts[k - 1], ts[k], ts[k + 1]]; let v;
      if (op === '^') { if (b.d !== 1n || b.n < 0n || b.n > 20n) return null; v = R(a.n ** b.n, a.d ** b.n); } else v = OP[op](a, b);
      const cuenta = pintar([a, op, b]);
      const nuevo = [...ts.slice(0, k - 1), v, ...ts.slice(k + 2)];
      // Si el paréntesis ya solo tiene un número, sobra.
      ts = par && fin - ini === 3 ? [...nuevo.slice(0, ini - 1), v, ...nuevo.slice(ini + 2)] : nuevo;
      const porque = par ? 'Primero, lo de dentro del paréntesis' : op === '^' ? 'Toca la potencia' : op === '×' || op === ':' ? 'Tocan multiplicaciones y divisiones' : 'Quedan sumas y restas, de izquierda a derecha';
      pasos.push(paso(`${porque}: ${cuenta} = ${fmt(v)}.`, [pintar(ts)], preg(`¿Cuánto es ${cuenta}?`, fmt(v))));
    }
    return ts.length === 1 ? { pasos, valor: ts[0] } : null;
  }

  // ---------- Ecuaciones de primer grado ----------
  function lineal(t) { // «3(x + 1) − 2x/5» → { x, c }
    const ts = []; const re = /\s*(\d+(?:,\d+)?|x|[-+−×:*/()])/iy; let i = 0;
    while (i < t.length) { re.lastIndex = i; const m = re.exec(t); if (!m) { if (!t.slice(i).trim()) break; return null; } ts.push(m[1].toLowerCase()); i = re.lastIndex; }
    let k = 0; const cero = R(0); const sumaL = (a, b, s) => ({ x: OP[s](a.x, b.x), c: OP[s](a.c, b.c) });
    const factor = () => {
      const u = ts[k];
      if (u === '-' || u === '−') { k++; const f = factor(); return f && sumaL({ x: cero, c: cero }, f, '−'); }
      if (u === '(') { k++; const e = expr(); if (!e || ts[k++] !== ')') return null; return e; }
      if (u === 'x') { k++; return { x: R(1), c: cero }; }
      if (u && /\d/.test(u)) { k++; return { x: cero, c: numero(u) }; }
      return null;
    };
    const termino = () => {
      let a = factor();
      while (a && k < ts.length && !['+', '-', '−', ')'].includes(ts[k])) {
        const div = ts[k] === ':' || ts[k] === '/'; if (div || ts[k] === '×' || ts[k] === '*') k++;
        const b = factor(); if (!b) return null;
        if (div) { if (b.x.n || !b.c.n) return null; a = { x: OP[':'](a.x, b.c), c: OP[':'](a.c, b.c) }; } else if (!a.x.n) a = { x: OP['×'](b.x, a.c), c: OP['×'](b.c, a.c) }; else if (!b.x.n) a = { x: OP['×'](a.x, b.c), c: OP['×'](a.c, b.c) }; else return null;
      }
      return a;
    };
    const expr = () => { let a = termino(); while (a && ['+', '-', '−'].includes(ts[k])) { const s = ts[k++] === '+' ? '+' : '−'; const b = termino(); if (!b) return null; a = sumaL(a, b, s); } return a; };
    const r = expr(); return r && k === ts.length ? r : null;
  }
  const verX = (a) => (igualR(a, R(1)) ? 'x' : igualR(a, R(-1)) ? '-x' : a.d === 1n || decimales(a.d) >= 0 ? `${fmt(a)}x` : `(${fmt(a)})x`);
  const verL = (l) => (!l.x.n ? fmt(l.c) : `${verX(l.x)}${l.c.n ? ` ${l.c.n < 0n ? '−' : '+'} ${fmt(R(abs(l.c.n), l.c.d))}` : ''}`);
  function ecuacion(t) {
    const lados = t.split('='); if (lados.length !== 2) return null;
    const A = lineal(lados[0]); const B = lineal(lados[1]); if (!A || !B) return null;
    const limpio = (s) => s.replace(/[\s*×]/g, '').replace(/−/g, '-').toLowerCase();
    const orig = `${lados[0].trim()} = ${lados[1].trim()}`; const e1 = `${verL(A)} = ${verL(B)}`; const r = [orig];
    const pasos = [paso('Una ecuación es una balanza: si hago lo mismo en los dos lados, sigue equilibrada. Quiero dejar la x sola.', r.slice())];
    if (limpio(orig) !== limpio(e1)) { r.push(e1); pasos.push(paso(`Quito los paréntesis y junto lo que es del mismo tipo (x con x, números con números): ${e1}.`, r.slice())); }
    const a = OP['−'](A.x, B.x); const c = OP['−'](B.c, A.c);
    if (B.x.n) { const e = `${verL({ x: a, c: A.c })} = ${fmt(B.c)}`; r.push(e); pasos.push(paso(`Junto las x a la izquierda: ${B.x.n > 0n ? 'resto' : 'sumo'} ${verX(R(abs(B.x.n), B.x.d))} en los dos lados. Queda ${e}.`, r.slice(), a.n ? preg(`¿Cuántas x quedan en total a la izquierda? (${verX(A.x)} menos ${verX(B.x)})`, fmt(a)) : undefined)); }
    if (A.c.n) { const e = `${a.n ? verX(a) : '0'} = ${fmt(c)}`; r.push(e); pasos.push(paso(`Dejo los números a la derecha: ${A.c.n > 0n ? 'resto' : 'sumo'} ${fmt(R(abs(A.c.n), A.c.d))} en los dos lados. Queda ${e}.`, r.slice(), preg(`¿Cuánto es ${fmt(B.c)} ${A.c.n > 0n ? '−' : '+'} ${fmt(R(abs(A.c.n), A.c.d))}?`, fmt(c)))); }
    if (!a.n) {
      const inf = !c.n; pasos.push(paso(inf ? 'Se han ido todas las x y queda 0 = 0, que siempre es verdad: sirve cualquier número.' : `Se han ido todas las x y queda 0 = ${fmt(c)}, que es imposible: no tiene solución.`));
      return { pasos, valor: null, resultado: inf ? 'infinitas soluciones' : 'no tiene solución' };
    }
    const v = OP[':'](c, a);
    if (!igualR(a, R(1))) { r.push(`x = ${fmt(v)}`); pasos.push(paso(`La x está multiplicada por ${fmt(a)}: divido los dos lados entre ${fmt(a)}. x = ${fmt(c)} : ${a.n < 0n ? `(${fmt(a)})` : fmt(a)} = ${fmt(v)}.`, r.slice(), preg('¿Cuánto vale x?', fmt(v)))); }
    const val = OP['+'](OP['×'](A.x, v), A.c);
    pasos.push(paso(`Compruebo: cambio x por ${fmt(v)} en la ecuación. A la izquierda sale ${fmt(val)} y a la derecha sale ${fmt(OP['+'](OP['×'](B.x, v), B.c))}. Son iguales: ¡correcto!`));
    return { pasos, valor: v, resultado: `x = ${fmt(v)}` };
  }

  // ---------- Porcentajes y fracción de una cantidad ----------
  function porcentaje(p, n) {
    const P = numero(p); const N = numero(n); const m = OP['×'](P, N); const v = OP[':'](m, R(100));
    return { valor: v, pasos: [
      paso(`«${p} %» quiere decir ${p} de cada 100. Así que el ${p} % de ${n} es ${n} × ${p} : 100.`),
      paso(`Multiplico: ${n} × ${p} = ${fmt(m)}.`, undefined, preg(`¿Cuánto es ${n} × ${p}?`, fmt(m))),
      paso(`Divido entre 100 (la coma se mueve dos lugares a la izquierda): ${fmt(m)} : 100 = ${fmt(v)}.`, undefined, preg(`¿Cuánto es ${fmt(m)} : 100?`, fmt(v))),
      paso(`Pienso si tiene sentido: el 10 % de ${n} es ${fmt(OP[':'](N, R(10)))} y el 50 % es la mitad, ${fmt(OP[':'](N, R(2)))}. Con eso puedo comprobar que ${fmt(v)} es razonable.`)] };
  }
  function fraccionDe(a, b, n) {
    if (!Number(b)) throw new Error('No se puede dividir entre 0.');
    const N = numero(n); const u = OP[':'](N, R(b)); const v = OP['×'](u, R(a));
    return { valor: v, pasos: [
      paso(`El denominador, ${b}, dice en cuántas partes iguales reparto ${n}. El numerador, ${a}, cuántas partes tomo.`),
      paso(`Reparto: ${n} : ${b} = ${fmt(u)}. Eso vale cada parte.`, undefined, preg(`¿Cuánto es ${n} : ${b}?`, fmt(u))),
      paso(`Tomo ${a} ${a === '1' ? 'parte' : 'partes'}: ${fmt(u)} × ${a} = ${fmt(v)}.`, undefined, preg(`¿Cuánto es ${fmt(u)} × ${a}?`, fmt(v)))] };
  }

  // ---------- Reconocer lo que escribe el alumno ----------
  function normalizar(txt) {
    let t = String(txt || '').trim().replace(/[¿?¡!]/g, '').replace(/^(cu[aá]nto (es|son|vale)|calcula|resuelve|haz|expl[ií]came|c[oó]mo se hace)\s*:?\s*/i, '').replace(/[.;]\s*$/, '')
      .replace(/[−–—]/g, '-').replace(/[·*•]/g, '×').replace(/÷/g, ':').replace(/\[|\{/g, '(').replace(/\]|\}/g, ')')
      .replace(/²/g, '^2').replace(/³/g, '^3').replace(/\bdividido (?:entre|por)\b|\bentre\b/gi, ':').replace(/\bpor ciento\b/gi, '%').replace(/\bpor\b/gi, '×').replace(/\bm[aá]s\b/gi, '+').replace(/\bmenos\b/gi, '-');
    t = t.replace(/(\d)\.(?=\d{3}(?!\d))/g, (m, d, i) => (/(^|\D)0$/.test(t.slice(0, i + 1)) ? `${d},` : d)).replace(/(\d)\.(\d)/g, '$1,$2'); // miles y decimales
    if (!t.includes('=')) t = t.replace(/x/gi, '×');
    else t = t.replace(/=\s*$/, '');
    if (!t.includes('=')) t = t.replace(/([\d)])\s*X\s*(?=[\d(])/gi, '$1×');
    return t.trim();
  }
  function explicar(txt, op = {}) {
    const t = normalizar(txt); let m; if (!t || t.length > 120) return null;
    if ((t.match(/\d+/g) || []).some((x) => x.length > 12)) throw new Error('Ese número es demasiado largo para hacerlo paso a paso. Prueba con números de hasta 12 cifras.');
    const N = '(\\d+(?:,\\d+)?)'; const s = (titulo, pasos, valor, resultado, extra) => ({ titulo, expr: t, pasos, valor, resultado: resultado || fmt(valor), ...extra });
    if ((m = t.match(/^(m\.?c\.?[md]\.?|m[ií]nimo com[uú]n m[uú]ltiplo|m[aá]ximo com[uú]n divisor)\s*(?:de|\()?\s*([\d\s,y;]+)\)?$/i))) {
      const ns = m[2].match(/\d+/g).map(BigInt); if (ns.length < 2 || ns.some((n) => n < 1n || n > 1000000n)) return null;
      const cual = /^m[ií]n/i.test(m[1]) || /m\.?$/i.test(m[1].replace(/\./g, '')) ? 'mcm' : 'mcd'; const r = divisores(cual, ns);
      return s(`${cual} de ${ns.join(', ')}`, r.pasos, r.valor);
    }
    if ((m = t.match(new RegExp(`^(?:el )?${N}\\s*%\\s*(?:de|×)\\s*${N}$`, 'i')))) { const r = porcentaje(m[1], m[2]); return s(`${m[1]} % de ${m[2]}`, r.pasos, r.valor); }
    if ((m = t.match(new RegExp(`^(\\d+)\\/(\\d+)\\s*de\\s*${N}$`, 'i')))) { const r = fraccionDe(m[1], m[2], m[3]); return s(`${m[1]}/${m[2]} de ${m[3]}`, r.pasos, r.valor); }
    if ((m = t.match(/^simplificar?\s*(\d+)\/(\d+)$/i))) {
      if (!Number(m[2])) throw new Error('El denominador no puede ser 0.');
      const v = R(m[1], m[2]); return s(`Simplificar ${m[1]}/${m[2]}`, [paso('Simplificar es escribir la misma cantidad con números más pequeños: divido arriba y abajo entre el mismo número.'), simplificar({ n: BigInt(m[1]), d: BigInt(m[2]) })], v, frac(v));
    }
    if (t.includes('=')) { const r = /x/i.test(t) ? ecuacion(t) : null; return r && s(`Ecuación: ${t}`, r.pasos, r.valor, r.resultado); }
    // Fracciones: a/b op c/d (uno de los dos puede ser un entero)
    if ((m = t.match(/^(\d+)(?:\/(\d+))?\s*([-+×:])\s*(\d+)(?:\/(\d+))?$/)) && (m[2] || m[5])) {
      const a = { n: BigInt(m[1]), d: BigInt(m[2] || 1) }; const b = { n: BigInt(m[4]), d: BigInt(m[5] || 1) }; if (!a.d || !b.d) throw new Error('El denominador no puede ser 0.');
      const o = m[3] === '-' ? '−' : m[3]; const r = fracciones(a, o, b); return s(`${m[1]}${m[2] ? `/${m[2]}` : ''} ${o} ${m[4]}${m[5] ? `/${m[5]}` : ''}`, r.pasos, r.valor, frac(r.valor));
    }
    const u = t.replace(/\//g, ':');
    if (new RegExp(`^${N}(\\s*\\+\\s*${N}){1,5}$`).test(u)) { const ns = u.split('+').map((x) => x.trim()); return s(ns.join(' + '), sumar(ns), ns.map(numero).reduce(OP['+'])); }
    if ((m = u.match(new RegExp(`^${N}\\s*([-×:])\\s*${N}$`)))) {
      const [, a, o, b] = m; const A = numero(a); const B = numero(b);
      if (o === '×') return s(`${a} × ${b}`, multiplicar(a, b), OP['×'](A, B));
      if (o === ':') { const r = dividir(a, b, op.decimales); return s(`${a} : ${b}`, r.pasos, r.valor, r.resultado, { resto: r.resto, aproximado: r.aproximado }); }
      const v = OP['−'](A, B);
      if (v.n >= 0n) return s(`${a} − ${b}`, restar(a, b), v);
      return s(`${a} − ${b}`, [paso(`${b} es mayor que ${a}: el resultado será negativo. Resto al revés, ${b} − ${a}, y al final pongo el signo menos.`), ...restar(b, a), paso(`Pongo el signo menos: ${fmt(v)}.`)], v);
    }
    const ts = trocear(u); if (!ts || ts.length < 3) return null;
    const r = combinada(ts); return r && s(pintar(ts), r.pasos, r.valor);
  }

  // ---------- Problemas ----------
  // Cada plantilla: { texto, datos, piden, plan: [{ expr, op, porque }], unidad, frase }
  const NOMBRES = ['Lucía', 'Pablo', 'Sara', 'Hugo', 'Marta', 'Leo', 'Nora', 'Daniel'];
  const OPS = { '+': 'Sumar', '-': 'Restar', '×': 'Multiplicar', ':': 'Dividir' };
  const PROBLEMAS = {
    1: [
      (e, z) => { const a = e(12, 60); const b = e(8, 39); return { texto: `${z} tiene ${a} cromos y le regalan ${b}. ¿Cuántos cromos tiene ahora?`, datos: [`Tenía ${a} cromos`, `Le regalan ${b}`], piden: 'Cuántos cromos tiene ahora', unidad: 'cromos', plan: [{ expr: `${a} + ${b}`, porque: 'le dan más, así que junto las dos cantidades' }] }; },
      (e, z) => { const a = e(40, 95); const b = e(11, 38); return { texto: `En el autobús van ${a} personas y se bajan ${b}. ¿Cuántas personas quedan?`, datos: [`Van ${a} personas`, `Se bajan ${b}`], piden: 'Cuántas personas quedan', unidad: 'personas', plan: [{ expr: `${a} - ${b}`, porque: 'se van personas, así que quito' }] }; },
      (e, z) => { const a = e(3, 9); const b = e(4, 10); return { texto: `${z} compra ${a} cajas con ${b} lápices cada una. ¿Cuántos lápices tiene?`, datos: [`${a} cajas`, `${b} lápices en cada caja`], piden: 'Cuántos lápices hay en total', unidad: 'lápices', plan: [{ expr: `${a} × ${b}`, porque: `se repite ${a} veces la misma cantidad` }] }; },
      (e, z) => { const b = e(3, 9); const a = b * e(3, 9); return { texto: `${z} reparte ${a} caramelos entre ${b} amigos, a partes iguales. ¿Cuántos caramelos recibe cada uno?`, datos: [`${a} caramelos`, `${b} amigos`, 'A partes iguales'], piden: 'Cuántos recibe cada amigo', unidad: 'caramelos', plan: [{ expr: `${a} : ${b}`, porque: 'repartir a partes iguales es dividir' }] }; },
      (e, z) => { const a = e(20, 60); const d = e(6, 19); return { texto: `${z} tiene ${a} canicas. Su hermana tiene ${d} más. ¿Cuántas canicas tiene la hermana?`, datos: [`${z}: ${a} canicas`, `La hermana: ${d} más`], piden: 'Cuántas tiene la hermana', unidad: 'canicas', plan: [{ expr: `${a} + ${d}`, porque: 'tiene las mismas y además otras más' }] }; },
    ],
    2: [
      (e, z) => { const n = e(3, 8); const p = e(3, 12); const t = Math.ceil((n * p + 1) / 50) * 50; return { texto: `${z} compra ${n} cuadernos de ${p} € cada uno y paga con ${t} €. ¿Cuánto le devuelven?`, datos: [`${n} cuadernos`, `${p} € cada uno`, `Paga con ${t} €`], piden: 'Cuánto dinero le devuelven', unidad: '€', plan: [{ expr: `${n} × ${p}`, porque: 'primero necesito saber cuánto cuesta todo' }, { expr: `${t} - ${n * p}`, porque: 'lo que sobra es lo que paga menos lo que cuesta' }] }; },
      (e, z) => { const c = e(12, 45); const b = e(6, 12); return { texto: `En un colegio hay ${c * b} alumnos y se hacen grupos de ${b}. Cada grupo necesita 3 balones. ¿Cuántos balones hacen falta?`, datos: [`${c * b} alumnos`, `Grupos de ${b}`, '3 balones por grupo'], piden: 'Cuántos balones hacen falta', unidad: 'balones', plan: [{ expr: `${c * b} : ${b}`, porque: 'primero averiguo cuántos grupos salen' }, { expr: `${c} × 3`, porque: 'cada grupo necesita 3 balones' }] }; },
      (e, z) => { const b = e(6, 12); const q = e(11, 30); const r = e(1, b - 1); const a = b * q + r; return { texto: `Hay que llevar ${a} huevos en cajas de ${b}. Se llenan todas las cajas que se puede. ¿Cuántos huevos sobran?`, datos: [`${a} huevos`, `Cajas de ${b}`], piden: 'Cuántos huevos sobran (no cuántas cajas)', unidad: 'huevos', plan: [{ expr: `${a} : ${b}`, porque: 'hago grupos iguales; lo que sobra es el resto', resto: true }] }; },
      (e, z) => { const d = [3, 4, 5, 6, 8][e(0, 4)]; const n = e(1, d - 1); const t = d * e(6, 25); return { texto: `Un libro tiene ${t} páginas y ${z} ha leído ${n}/${d} del libro. ¿Cuántas páginas ha leído?`, datos: [`${t} páginas en total`, `Ha leído ${n}/${d}`], piden: 'Cuántas páginas ha leído', unidad: 'páginas', plan: [{ expr: `${n}/${d} de ${t}`, op: 'Calcular la fracción de una cantidad', porque: `divido el total en ${d} partes y tomo ${n}` }] }; },
      (e, z) => { const a = e(12, 40); const b = e(6, a - 2); return { texto: `Un patio rectangular mide ${a} m de largo y ${b} m de ancho. ¿Cuántos metros de valla hacen falta para rodearlo?`, datos: [`Largo: ${a} m`, `Ancho: ${b} m`], piden: 'El perímetro: la medida de todo el borde', unidad: 'm', plan: [{ expr: `${a} + ${b}`, porque: 'un largo y un ancho son la mitad del borde' }, { expr: `${a + b} × 2`, porque: 'hay dos largos y dos anchos' }] }; },
    ],
    3: [
      (e, z) => { const p = e(4, 30) * 10; const d = [10, 15, 20, 25, 30, 40][e(0, 5)]; const x = fmt(R(p * d, 100)); return { texto: `Una bicicleta cuesta ${p} € y tiene un ${d} % de descuento. ¿Cuánto hay que pagar?`, datos: [`Precio: ${p} €`, `Descuento: ${d} %`], piden: 'El precio final, ya rebajado', unidad: '€', plan: [{ expr: `${d}% de ${p}`, op: 'Calcular el porcentaje', porque: 'primero averiguo cuánto me rebajan' }, { expr: `${p} - ${x}`, porque: 'el descuento se quita del precio' }] }; },
      (e, z) => { const u = e(2, 9); const a = e(3, 8); let b = e(4, 15); if (b === a) b++; return { texto: `${a} kg de naranjas cuestan ${a * u} €. ¿Cuánto cuestan ${b} kg?`, datos: [`${a} kg → ${a * u} €`, `${b} kg → ?`], piden: `El precio de ${b} kg`, unidad: '€', plan: [{ expr: `${a * u} : ${a}`, porque: 'busco lo que vale 1 kg (reducción a la unidad)' }, { expr: `${u} × ${b}`, porque: `ahora quiero ${b} kg a ese precio` }] }; },
      (e, z) => { const v = e(6, 12) * 10; const h = e(2, 6); return { texto: `Un coche va a ${v} km/h y tiene que recorrer ${v * h} km. Si sale a las 9 de la mañana, ¿a qué hora llega? (escribe solo la hora, de 0 a 24)`, datos: [`Velocidad: ${v} km/h`, `Distancia: ${v * h} km`, 'Sale a las 9'], piden: 'La hora a la que llega', unidad: 'h', plan: [{ expr: `${v * h} : ${v}`, porque: 'tiempo es distancia entre velocidad' }, { expr: `9 + ${h}`, porque: 'sumo las horas de viaje a la hora de salida' }] }; },
      (e, z) => { const n = [e(4, 9), e(4, 9)]; const s = n[0] + n[1]; const c = ((3 - (s % 3)) % 3) + 3 * e(1, 2); const t = s + c; return { texto: `${z} ha sacado un ${n[0]}, un ${n[1]} y un ${c} en tres exámenes. ¿Cuál es su nota media?`, datos: [`Notas: ${n[0]}, ${n[1]} y ${c}`, '3 exámenes'], piden: 'La media de las tres notas', unidad: '', plan: [{ expr: `${n[0]} + ${n[1]} + ${c}`, porque: 'junto todas las notas' }, { expr: `${t} : 3`, porque: 'reparto el total entre los exámenes que hay' }] }; },
      (e, z) => { const x = e(6, 20); const d = e(3, 15); return { texto: `${z} y su primo tienen entre los dos ${2 * x + d} años. El primo tiene ${d} años más que ${z}. ¿Cuántos años tiene ${z}?`, datos: [`Entre los dos: ${2 * x + d} años`, `El primo tiene ${d} más`], piden: `La edad de ${z}. La llamo x; el primo tiene x + ${d}`, unidad: 'años', plan: [{ expr: `x + x + ${d} = ${2 * x + d}`, op: 'Plantear una ecuación', porque: `las dos edades juntas, x y x + ${d}, suman ${2 * x + d}` }] }; },
      (e, z) => { const a = e(2, 6); const h = e(3, 9); return { texto: `${a} pintores tardan ${h} horas en pintar una casa. ¿Cuánto tardaría un solo pintor, trabajando al mismo ritmo?`, datos: [`${a} pintores`, `${h} horas`], piden: 'Las horas que tardaría uno solo', unidad: 'horas', plan: [{ expr: `${h} × ${a}`, porque: 'con menos pintores se tarda más: uno solo tiene que hacer el trabajo de todos' }] }; },
    ],
  };
  const azar = (a, b, rnd = Math.random) => a + Math.floor(rnd() * (b - a + 1));
  const opDe = (p) => p.op || OPS[(p.expr.match(/[-+×:]/) || [])[0]];
  function problema(nivel = 1, rnd = Math.random) {
    const e = (a, b) => azar(a, b, rnd); const L = PROBLEMAS[nivel] || PROBLEMAS[1];
    const p = L[e(0, L.length - 1)](e, NOMBRES[e(0, NOMBRES.length - 1)]);
    const ult = p.plan[p.plan.length - 1]; const x = explicar(ult.expr);
    return { ...p, resultado: ult.resto ? String(x.resto) : fmt(x.valor) };
  }
  function explicarProblema(p) {
    const pasos = [paso('Leo el problema despacio, dos veces, y busco los datos.', ['DATOS', ...p.datos.map((d) => `• ${d}`)]), paso(`¿Qué me piden? ${p.piden}.`)];
    p.plan.forEach((x, i) => {
      const ex = explicar(x.expr); const v = x.resto ? String(ex.resto) : fmt(ex.valor); const buena = opDe(x);
      const ops = Object.values(OPS); if (!ops.includes(buena)) ops.splice(1, 1, buena);
      pasos.push(paso(`${p.plan.length > 1 ? `Paso ${i + 1} del plan. ` : 'El plan. '}${buena}: ${x.porque}. La cuenta es ${ex.titulo.replace(/^Ecuación: /, '')}.`, undefined, preg(p.plan.length > 1 && i ? '¿Y ahora qué hay que hacer?' : '¿Qué hay que hacer primero para resolverlo?', buena, ops)));
      pasos.push({ ...paso(`Hago la cuenta: ${ex.titulo.replace(/^Ecuación: /, '')} → ${ex.resultado}.${x.resto ? ` Lo que sobra es el resto: ${v}.` : ''}`, undefined, preg(x.resto ? `En ${ex.titulo}, ¿cuál es el resto?` : /x/.test(x.expr) ? `Resuelve ${x.expr}. ¿Cuánto vale x?` : `¿Cuánto es ${ex.titulo}?`, v)), cuenta: x.expr });
    });
    const uni = p.unidad ? ` ${p.unidad}` : '';
    pasos.push(paso(`Respondo a lo que me preguntaban y compruebo que tiene sentido. ${p.piden.replace(/\s*\(.*\)/, '').split('. ')[0]}: ${p.resultado}${uni}.`));
    return { titulo: 'Problema', enunciado: p.texto, pasos, resultado: `${p.resultado}${uni}`, problema: p };
  }

  // ---------- Temas para practicar ----------
  const el = (l, e) => l[e(0, l.length - 1)]; const dec = (e, a, b, k) => fmt(R(e(a, b), 10 ** k));
  const TEMAS = [
    { id: 'suma', nombre: 'Sumas', emoji: '➕', edad: 6, gen: (n, e) => (n === 1 ? `${e(11, 60)} + ${e(11, 39)}` : n === 2 ? `${e(120, 899)} + ${e(120, 899)}` : `${e(1200, 9999)} + ${e(120, 9999)} + ${e(20, 999)}`) },
    { id: 'resta', nombre: 'Restas', emoji: '➖', edad: 6, gen: (n, e) => { const [a, b] = n === 1 ? [e(40, 99), e(11, 39)] : n === 2 ? [e(400, 999), e(120, 399)] : [e(4000, 9999), e(1100, 3999)]; return `${a} - ${b}`; } },
    { id: 'multiplicacion', nombre: 'Multiplicaciones', emoji: '✖️', edad: 7, gen: (n, e) => (n === 1 ? `${e(2, 9)} × ${e(2, 9)}` : n === 2 ? `${e(23, 899)} × ${e(3, 9)}` : `${e(123, 999)} × ${e(12, 98)}`) },
    { id: 'division', nombre: 'Divisiones', emoji: '➗', edad: 8, gen: (n, e) => { const d = n === 3 ? e(12, 45) : e(2, 9); return `${n === 1 ? d * e(3, 12) : d * e(21, n === 3 ? 99 : 199) + e(0, d - 1)} : ${d}`; } },
    { id: 'decimales', nombre: 'Decimales', emoji: '🔢', edad: 9, gen: (n, e) => (n === 1 ? `${dec(e, 11, 99, 1)} + ${dec(e, 11, 99, 1)}` : n === 2 ? (e(0, 1) ? `${dec(e, 1100, 4999, 2)} - ${dec(e, 11, 99, 1)}` : `${dec(e, 11, 99, 1)} × ${e(3, 9)}`) : (e(0, 1) ? `${dec(e, 101, 999, 2)} × ${dec(e, 12, 49, 1)}` : (() => { const d = e(12, 48); return `${dec(() => d * e(3, 25), 0, 0, 1)} : ${dec(() => d, 0, 0, 1)}`; })())) },
    { id: 'combinadas', nombre: 'Operaciones combinadas', emoji: '🧩', edad: 10, gen: (n, e) => (n === 1 ? `${e(2, 20)} + ${e(2, 9)} × ${e(2, 9)}` : n === 2 ? `(${e(2, 15)} + ${e(2, 9)}) × ${e(2, 9)} - ${e(2, 20)}` : `${e(2, 9)}^2 - (${e(2, 9)} - ${e(10, 20)}) × ${e(2, 6)} + ${e(2, 30)}`) },
    { id: 'fracciones', nombre: 'Fracciones', emoji: '🍕', edad: 10, gen: (n, e) => { const d = e(3, 9); const f = () => { const q = e(2, 9); return `${e(1, q - 1)}/${q}`; }; if (n === 1) return `${e(1, d)}/${d} + ${e(1, d)}/${d}`; if (n === 2) return `${f()} ${el(['+', '×'], e)} ${f()}`; return `${f()} ${el([':', '+', '×'], e)} ${f()}`; } },
    { id: 'porcentajes', nombre: 'Porcentajes', emoji: '💯', edad: 11, gen: (n, e) => (n === 1 ? `${el([10, 25, 50], e)}% de ${e(1, 20) * 20}` : n === 2 ? `${e(1, 19) * 5}% de ${e(2, 30) * 20}` : `${e(3, 97)}% de ${e(12, 480)}`) },
    { id: 'mcm', nombre: 'mcm y mcd', emoji: '🔗', edad: 11, gen: (n, e) => { const k = n === 1 ? [2, 10] : n === 2 ? [6, 24] : [18, 90]; const a = e(...k); let b = e(...k); if (a === b) b += 2; return `${el(['mcm', 'mcd'], e)} ${a}, ${b}`; } },
    { id: 'ecuaciones', nombre: 'Ecuaciones', emoji: '⚖️', edad: 12, gen: (n, e) => { const x = e(n === 1 ? 1 : -9, 12); const a = e(2, 9); const b = e(1, 20); if (n === 1) return `${a}x + ${b} = ${a * x + b}`; let c = e(1, 9); if (c === a) c = a + 1; const sg = (v) => (v < 0 ? `- ${-v}` : `+ ${v}`); if (n === 2) return `${a}x ${sg(b)} = ${c}x ${sg((a - c) * x + b)}`; return `${a}(x - ${b}) = ${c}x ${sg((a - c) * x - a * b)}`; } },
    { id: 'problemas', nombre: 'Problemas', emoji: '🕵️', edad: 6 },
  ];
  // Un ejercicio en el formato de preguntas de la app, para el modo online, la ficha impresa y el PDF.
  function ejercicio(id, nivel = 1, rnd = Math.random) {
    const e = (a, b) => azar(a, b, rnd); const base = { tipo: 'respuesta_corta', opciones: [], respuestas_aceptadas: [], pares: [], palabras: [] };
    if (id === 'problemas') {
      const p = problema(nivel, rnd); const x = explicarProblema(p);
      return { ...base, enunciado: p.texto, respuesta_correcta: p.resultado, pista: `Piensa qué te piden: ${p.piden.charAt(0).toLowerCase()}${p.piden.slice(1)}.`, explicacion: x.pasos.filter((s) => s.cuenta).map((s, i) => `${p.plan.length > 1 ? `${i + 1}) ` : ''}${opDe(p.plan[i])}: ${s.t.replace('Hago la cuenta: ', '')}`).join(' '), mates: { problema: p } };
    }
    const T = TEMAS.find((t) => t.id === id); if (!T) throw new Error('Tema desconocido.');
    const expr = T.gen(nivel, e); const x = explicar(expr); let resp = x.resultado; let enun = `${x.titulo} =`;
    if (id === 'division') { const r = nivel > 1 && e(0, 2) === 0; enun = nivel === 1 ? enun : `${x.titulo}. ¿Cuál es el ${r ? 'resto' : 'cociente'}?`; resp = r ? String(x.resto) : fmt(x.valor); }
    if (id === 'ecuaciones') { enun = `Resuelve: ${x.expr.replace(/ - /g, ' − ')}. ¿Cuánto vale x?`; resp = fmt(x.valor); }
    if (id === 'mcm') enun = `¿Cuál es el ${x.titulo.startsWith('mcm') ? 'mínimo común múltiplo' : 'máximo común divisor'} de ${x.titulo.replace(/^mc[md] de /, '').replace(', ', ' y ')}?`;
    if (id === 'fracciones') enun = `${x.titulo} = (escribe la fracción simplificada, por ejemplo 3/4)`;
    return { ...base, enunciado: enun, respuesta_correcta: resp, pista: x.pasos[0].t, explicacion: x.pasos.length <= 4 ? x.pasos.map((s) => s.t).join(' ') : `${x.titulo} → ${x.resultado}.`, mates: { expr } };
  }
  function tanda(id, nivel, cuantos, rnd = Math.random) {
    const out = []; const vistos = new Set();
    for (let k = 0; out.length < cuantos && k < cuantos * 30; k++) { const p = ejercicio(id, nivel, rnd); if (!vistos.has(p.enunciado) || k > cuantos * 20) { vistos.add(p.enunciado); out.push(p); } }
    return out;
  }

  return { numero, fmt, igual, explicar, problema, explicarProblema, ejercicio, tanda, TEMAS };
}));
