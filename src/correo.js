// Envío de materiales por correo electrónico.
// Dos formas:
//  - «programa»: abre el programa de correo del ordenador (Outlook clásico,
//    Thunderbird…) con el mensaje ya escrito y los archivos adjuntos (Simple MAPI
//    de Windows). Si no se puede (correo web, Outlook nuevo…), se abre un mensaje
//    con mailto: y la carpeta con los archivos para arrastrarlos.
//  - «directo»: lo envía la propia app por SMTP con la cuenta del remitente
//    (Gmail, Yahoo, iCloud… con una «contraseña de aplicación»).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const SERVIDORES = [
  { dominios: ['gmail.com', 'googlemail.com'], host: 'smtp.gmail.com', port: 465, secure: true, nombre: 'Gmail', ayuda: 'Gmail pide una «contraseña de aplicación»: cuenta de Google → Seguridad → Verificación en dos pasos → Contraseñas de aplicaciones.' },
  { dominios: ['yahoo.com', 'yahoo.es'], host: 'smtp.mail.yahoo.com', port: 465, secure: true, nombre: 'Yahoo', ayuda: 'Yahoo pide una «contraseña de aplicación»: Seguridad de la cuenta → Generar contraseña de aplicación.' },
  { dominios: ['icloud.com', 'me.com', 'mac.com'], host: 'smtp.mail.me.com', port: 587, secure: false, nombre: 'iCloud', ayuda: 'iCloud pide una «contraseña específica para apps» (appleid.apple.com).' },
  { dominios: ['outlook.com', 'outlook.es', 'hotmail.com', 'hotmail.es', 'live.com', 'live.es', 'msn.com'], host: 'smtp-mail.outlook.com', port: 587, secure: false, nombre: 'Outlook.com / Hotmail', noDirecto: true,
    ayuda: 'Microsoft ya no deja enviar desde otras apps con contraseña en las cuentas Outlook.com/Hotmail. Usa «Programa de correo del ordenador».' },
  { dominios: ['telefonica.net', 'movistar.es'], host: 'smtp.telefonica.net', port: 465, secure: true, nombre: 'Movistar' },
];

function servidorPara(email) {
  const dom = String(email || '').split('@')[1];
  if (!dom) return null;
  const s = SERVIDORES.find((x) => x.dominios.includes(dom.toLowerCase()));
  return s ? { ...s } : { host: `smtp.${dom.toLowerCase()}`, port: 465, secure: true, nombre: dom, adivinado: true };
}

const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i;
function separarCorreos(txt) {
  const lista = String(txt || '').split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
  const malos = lista.filter((x) => !EMAIL.test(x));
  if (malos.length) throw new Error(`Esta dirección no parece un correo: ${malos[0]}`);
  return [...new Set(lista)];
}

// ---------- ¿Cuál es el programa de correo del ordenador? (Windows) ----------
function regQuery(clave, valor) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve(null);
    const args = ['query', clave, ...(valor ? ['/v', valor] : ['/ve'])];
    execFile('reg', args, { windowsHide: true, timeout: 5000 }, (err, out) => {
      if (err) return resolve(null);
      const m = String(out).match(/REG_\w+\s+(.+)\s*$/m);
      const v = m ? m[1].trim() : '';
      resolve(!v || v.startsWith('(') ? null : v); // «(value not set)» / «(valor no establecido)»
    });
  });
}

function nombreDeProgId(progId, mapi) {
  const p = `${progId || ''} ${mapi || ''}`;
  if (/thunderbird/i.test(p)) return { nombre: 'Thunderbird', mapi: true };
  if (/Outlook\.URL|Microsoft Outlook/i.test(p)) return { nombre: 'Outlook (de Office)', mapi: true };
  if (/olk|ms-outlook|OutlookForWindows|AppX/i.test(p)) return { nombre: 'Outlook nuevo / Correo de Windows', mapi: false };
  if (/chrome|msedge|firefox|opera|brave|IE\.HTTP/i.test(p)) return { nombre: 'Navegador web (correo web)', mapi: false };
  if (/em ?client/i.test(p)) return { nombre: 'eM Client', mapi: true };
  if (mapi) return { nombre: mapi, mapi: true };
  return { nombre: progId ? `Otro (${progId})` : 'Ninguno', mapi: false };
}

async function detectarGestor() {
  if (process.platform !== 'win32') return { nombre: 'No es Windows', mapi: false, recomendado: 'directo' };
  const progId = await regQuery('HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\mailto\\UserChoice', 'ProgId');
  const mapi = (await regQuery('HKCU\\Software\\Clients\\Mail')) || (await regQuery('HKLM\\Software\\Clients\\Mail'));
  const g = nombreDeProgId(progId, mapi);
  return { ...g, progId, mapiCliente: mapi, recomendado: g.mapi ? 'programa' : 'directo' };
}

// ---------- Programa de correo (Simple MAPI vía PowerShell) ----------
const PS_MAPI = String.raw`
param([string]$datos)
$ErrorActionPreference = 'Stop'
$j = Get-Content -Raw -Encoding UTF8 $datos | ConvertFrom-Json
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public static class EstudiaMapi {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public class Msg { public int r; public string subject; public string body; public string type; public string date; public string conv; public int flags; public IntPtr orig; public int nRecips; public IntPtr recips; public int nFiles; public IntPtr files; }
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public class Recip { public int r; public int cls; public string name; public string addr; public int eid; public IntPtr entry; }
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public class FileD { public int r; public int flags; public int pos = -1; public string path; public string name; public IntPtr type; }
  [DllImport("MAPI32.DLL", CharSet=CharSet.Unicode)] static extern int MAPISendMailW(IntPtr s, IntPtr hwnd, Msg m, int flags, int rsv);
  static IntPtr Arr<T>(T[] items) { int sz = Marshal.SizeOf(typeof(T)); IntPtr p = Marshal.AllocHGlobal(sz * Math.Max(1, items.Length)); for (int i = 0; i < items.Length; i++) Marshal.StructureToPtr(items[i], new IntPtr(p.ToInt64() + i * sz), false); return p; }
  public static int Send(string subject, string body, string[] to, string[] paths, string[] names) {
    var m = new Msg(); m.subject = subject; m.body = body;
    var rs = new Recip[to.Length]; for (int i = 0; i < to.Length; i++) { rs[i] = new Recip(); rs[i].cls = 1; rs[i].name = to[i]; rs[i].addr = "SMTP:" + to[i]; }
    var fs = new FileD[paths.Length]; for (int i = 0; i < paths.Length; i++) { fs[i] = new FileD(); fs[i].path = paths[i]; fs[i].name = names[i]; }
    m.nRecips = rs.Length; m.recips = rs.Length > 0 ? Arr(rs) : IntPtr.Zero; m.nFiles = fs.Length; m.files = Arr(fs);
    return MAPISendMailW(IntPtr.Zero, IntPtr.Zero, m, 0x8 | 0x1, 0); // MAPI_DIALOG | MAPI_LOGON_UI
  }
}
"@
if ($j.probar) { Write-Output 'MAPI:compilado'; exit 0 }
$r = [EstudiaMapi]::Send([string]$j.asunto, [string]$j.cuerpo, [string[]]@($j.para), [string[]]@($j.rutas), [string[]]@($j.nombres))
Write-Output "MAPI:$r"
`;

function enviarConPrograma({ para, asunto, cuerpo, adjuntos, probar = false }) {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') return reject(new Error('Solo en Windows.'));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudia-mapi-'));
    const ps1 = path.join(dir, 'enviar.ps1'); const json = path.join(dir, 'datos.json');
    fs.writeFileSync(ps1, '﻿' + PS_MAPI, 'utf8');
    fs.writeFileSync(json, JSON.stringify({ para, asunto, cuerpo, rutas: adjuntos.map((a) => a.ruta), nombres: adjuntos.map((a) => a.nombre), probar }), 'utf8');
    execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-STA', '-File', ps1, json], { windowsHide: true, timeout: 30 * 60 * 1000 }, (err, out, errOut) => {
      fs.rmSync(dir, { recursive: true, force: true });
      if (probar && /MAPI:compilado/.test(out)) return resolve({ ok: true, probado: true });
      const m = String(out || '').match(/MAPI:(-?\d+)/);
      const codigo = m ? Number(m[1]) : null;
      if (codigo === 0) return resolve({ ok: true });
      if (codigo === 1) return resolve({ ok: false, cancelado: true }); // MAPI_USER_ABORT
      reject(new Error(`El programa de correo no respondió${codigo !== null ? ` (código ${codigo})` : ''}. ${err && !m ? String(errOut || err.message).slice(0, 200) : ''}`.trim()));
    });
  });
}

// Plan B: mensaje nuevo con mailto: (sin adjuntos) y carpeta abierta con los archivos.
function mailto({ para, asunto, cuerpo }) {
  const q = new URLSearchParams({ subject: asunto, body: cuerpo }).toString().replace(/\+/g, '%20');
  return `mailto:${para.map(encodeURIComponent).join(',')}?${q}`;
}

// ---------- Correo web (Gmail, Outlook.com, Yahoo) en el navegador ----------
// Se abre la ventana «Redactar» con destinatarios, asunto y mensaje ya escritos.
// Los adjuntos no se pueden poner por un enlace: se abre al lado la carpeta con
// los documentos para arrastrarlos a la ventana del correo.
const WEB = {
  gmail: { nombre: 'Gmail' },
  outlook: { nombre: 'Outlook.com / Hotmail' },
  yahoo: { nombre: 'Yahoo Mail' },
};
function urlCorreoWeb(servicio, { para, asunto, cuerpo, cuenta }) {
  const to = para.join(',');
  const enc = (o) => new URLSearchParams(o).toString().replace(/\+/g, '%20');
  if (servicio === 'gmail') {
    // Con varias cuentas de Google abiertas, se elige la del remitente si es de Gmail.
    const u = cuenta && /@(gmail|googlemail)\.com$/i.test(cuenta) ? `u/${encodeURIComponent(cuenta)}/` : '';
    return `https://mail.google.com/mail/${u}?${enc({ view: 'cm', fs: '1', to, su: asunto, body: cuerpo })}`;
  }
  if (servicio === 'outlook') return `https://outlook.live.com/mail/0/deeplink/compose?${enc({ to, subject: asunto, body: cuerpo })}`;
  if (servicio === 'yahoo') return `https://compose.mail.yahoo.com/?${enc({ to, subject: asunto, body: cuerpo })}`;
  throw new Error('Servicio de correo no válido.');
}
// Servicio web que corresponde a una dirección (para proponerlo por defecto).
function webPara(email) {
  const dom = String(email || '').split('@')[1] || '';
  if (/^(gmail|googlemail)\.com$/i.test(dom)) return 'gmail';
  if (/^(outlook|hotmail|live|msn)\./i.test(dom)) return 'outlook';
  if (/^yahoo\./i.test(dom)) return 'yahoo';
  return null;
}

// ---------- Envío directo (SMTP) ----------
async function enviarDirecto({ cuenta, clave, para, asunto, cuerpo, adjuntos }) {
  const nodemailer = require('nodemailer');
  const srv = cuenta.smtp && cuenta.smtp.host ? cuenta.smtp : servidorPara(cuenta.email);
  if (!srv) throw new Error('Falta el correo del remitente. Configúralo en Ajustes → Correo.');
  if (!clave) throw new Error('Falta la contraseña del correo del remitente. Ponla en Ajustes → Correo.');
  const t = nodemailer.createTransport({
    host: srv.host, port: Number(srv.port) || 465, secure: srv.secure !== undefined ? !!srv.secure : Number(srv.port) === 465,
    auth: { user: (cuenta.smtp && cuenta.smtp.usuario) || cuenta.email, pass: clave },
    connectionTimeout: 20000,
  });
  try {
    await t.sendMail({
      from: cuenta.nombre ? { name: cuenta.nombre, address: cuenta.email } : cuenta.email,
      to: para, subject: asunto, text: cuerpo,
      attachments: adjuntos.map((a) => ({ filename: a.nombre, path: a.ruta })),
    });
  } catch (e) {
    if (e && (e.code === 'EAUTH' || e.responseCode === 535)) {
      const s = servidorPara(cuenta.email);
      throw new Error(`El servidor de correo no acepta el usuario o la contraseña. ${s && s.ayuda ? s.ayuda : 'Revisa la contraseña en Ajustes → Correo.'}`);
    }
    if (e && /ENOTFOUND|ETIMEDOUT|ECONNREFUSED|ESOCKET/.test(e.code || '')) throw new Error(`No puedo conectar con el servidor de correo (${srv.host}). Revisa la conexión o el servidor en Ajustes → Correo.`);
    throw e;
  } finally { t.close(); }
  return { ok: true };
}

module.exports = { WEB, urlCorreoWeb, webPara, servidorPara, separarCorreos, detectarGestor, nombreDeProgId, enviarConPrograma, enviarDirecto, mailto, SERVIDORES, PS_MAPI };
