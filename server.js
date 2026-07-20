// server.js
// Servidor de Nexo. Node puro, sin dependencias externas.
// Arranca con:  node server.js   (o  npm start)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { seedEmails } from './public/seed.js';
import { extractDocument, validateRecord } from './public/engine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = process.env.PORT || 4321;

// Minutos que tardaba un operador en tramitar un albaran a mano (para el KPI).
const MINUTOS_MANUALES_POR_DOC = 7;

// URL del webhook de n8n (self-hosted). Si esta definida, el boton "Simular
// correo entrante" dispara la automatizacion real en n8n; si no, la demo
// procesa el correo localmente (modo autonomo de respaldo).
const N8N_WEBHOOK_URL = process.env.N8N_WEBHOOK_URL || '';

// Contador de revision del estado: el frontend lo consulta para refrescarse
// en vivo cuando n8n empuja un registro nuevo.
let rev = 0;

// ---------------------------------------------------------------------------
// Estado en memoria (se reinicia con /api/reset)
// ---------------------------------------------------------------------------

let emails = [];
let drafts = {};        // email.id -> registro estandarizado pendiente de validar
let logistics = [];     // registros ya cargados en el sistema logistico
let activity = [];      // registro de actividad para el dashboard
let seq = 1000;

function resetState() {
  emails = JSON.parse(JSON.stringify(seedEmails)).map((e) => ({
    ...e,
    status: e.attachment ? 'nuevo' : 'ignorado',
  }));
  drafts = {};
  logistics = [];
  activity = [];
  seq = 1000;
  logActivity('sistema', 'Inbox synced with Microsoft 365', `${emails.filter((e) => e.attachment).length} documentos detectados`);
}

function logActivity(actor, titulo, detalle) {
  activity.unshift({
    id: `ACT-${seq++}`,
    at: new Date().toISOString(),
    actor,
    titulo,
    detalle,
  });
  activity = activity.slice(0, 40);
  rev++;
}

// Da de alta un registro estandarizado en el sistema logistico. Lo usan tanto
// el endpoint /api/ingest (que recibe de n8n) como el modo local de respaldo.
function ingestRecord({ record, rawText, emailId, via }) {
  let rec = record;
  if (!rec && rawText) rec = extractDocument(rawText);
  if (!rec || (!rec.numeroAlbaran && !rec.proveedor)) {
    throw new Error('Datos insuficientes para dar de alta el registro.');
  }
  const loaded = {
    idInterno: `WMS-${String(70000 + logistics.length + 1)}`,
    cargadoAt: new Date().toISOString(),
    estado: 'Registered',
    ...rec,
  };
  delete loaded._confidence;
  delete loaded._camposFaltantes;
  logistics.unshift(loaded);

  const email = emailId ? emails.find((e) => e.id === emailId) : null;
  if (email) {
    email.status = 'cargado';
    email.unread = false;
    drafts[email.id] = rec;
  }
  const viaN8n = via === 'n8n';
  logActivity(viaN8n ? 'n8n' : 'nexo',
    `Albarán ${rec.numeroAlbaran || 's/n'} procesado y cargado en el sistema logístico`,
    `${loaded.idInterno} · ${rec.proveedor || ''}${viaN8n ? ' · vía n8n' : ''}`);
  return loaded;
}

function stats() {
  const cargados = logistics.length;
  return {
    documentosProcesados: cargados,
    pendientes: emails.filter((e) => e.attachment && e.status !== 'cargado').length,
    tiempoAhorradoMin: cargados * MINUTOS_MANUALES_POR_DOC,
    tasaExitoPct: cargados === 0 ? 100 : Math.round((cargados / (cargados)) * 100),
    buzon: emails.length,
  };
}

// ---------------------------------------------------------------------------
// Utilidades HTTP
// ---------------------------------------------------------------------------

function sendJSON(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        resolve({});
      }
    });
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function serveStatic(req, res) {
  let urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.join(PUBLIC_DIR, path.normalize(urlPath));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  fs.readFile(filePath, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('No encontrado');
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(buf);
  });
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

async function handleApi(req, res, url) {
  const parts = url.split('/').filter(Boolean); // ['api', ...]
  const resource = parts[1];
  const id = parts[2];

  // GET /api/state  -> todo lo que el dashboard necesita
  if (resource === 'state' && req.method === 'GET') {
    return sendJSON(res, 200, {
      rev,
      stats: stats(),
      activity,
      inbox: emails.map(publicEmail),
      logistics,
    });
  }

  // GET /api/config -> indica al frontend si n8n esta conectado
  if (resource === 'config' && req.method === 'GET') {
    return sendJSON(res, 200, { n8n: !!N8N_WEBHOOK_URL });
  }

  // POST /api/ingest -> entrada de la automatizacion (n8n empuja el registro ya estandarizado)
  if (resource === 'ingest' && req.method === 'POST') {
    const body = await readBody(req);
    try {
      const loaded = ingestRecord({
        record: body.record,
        rawText: body.rawText,
        emailId: body.emailId,
        via: body.via || 'n8n',
      });
      return sendJSON(res, 200, { ok: true, loaded });
    } catch (e) {
      return sendJSON(res, 422, { error: e.message });
    }
  }

  // POST /api/demo-email -> dispara la automatizacion con el siguiente correo de ejemplo
  if (resource === 'demo-email' && req.method === 'POST') {
    const email = emails.find((e) => e.attachment && e.status !== 'cargado' && e.status !== 'procesando');
    if (!email) {
      return sendJSON(res, 409, { error: 'No quedan correos de ejemplo pendientes. Pulsa "Reiniciar demo".' });
    }
    if (N8N_WEBHOOK_URL) {
      email.status = 'procesando';
      rev++;
      // Dispara n8n; n8n procesara y devolvera el registro a /api/ingest.
      fetch(N8N_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          emailId: email.id,
          from: email.from,
          fromName: email.fromName,
          subject: email.subject,
          filename: email.attachment.filename,
          rawText: email.attachment.rawText,
        }),
      }).catch((err) => {
        console.error('Error llamando al webhook de n8n:', err.message);
        email.status = 'validando';
        rev++;
      });
      return sendJSON(res, 200, { via: 'n8n', emailId: email.id });
    }
    // Modo autonomo de respaldo: procesa localmente.
    const loaded = ingestRecord({ rawText: email.attachment.rawText, emailId: email.id, via: 'local' });
    return sendJSON(res, 200, { via: 'local', emailId: email.id, loaded });
  }

  // GET /api/inbox
  if (resource === 'inbox' && !id && req.method === 'GET') {
    return sendJSON(res, 200, emails.map(publicEmail));
  }

  // GET /api/inbox/:id  -> incluye documento crudo + borrador si existe
  if (resource === 'inbox' && id && req.method === 'GET') {
    const email = emails.find((e) => e.id === id);
    if (!email) return sendJSON(res, 404, { error: 'Correo no encontrado' });
    email.unread = false;
    return sendJSON(res, 200, {
      ...publicEmail(email),
      body: email.body,
      attachment: email.attachment,
      draft: drafts[id] || null,
    });
  }

  // POST /api/process/:id  -> extrae y estandariza
  if (resource === 'process' && id && req.method === 'POST') {
    const email = emails.find((e) => e.id === id);
    if (!email) return sendJSON(res, 404, { error: 'Correo no encontrado' });
    if (!email.attachment) {
      email.status = 'ignorado';
      return sendJSON(res, 422, { error: 'El correo no contiene un documento adjunto.' });
    }
    const record = extractDocument(email.attachment.rawText);
    record._sourceEmail = email.id;
    record._sourceFile = email.attachment.filename;
    drafts[id] = record;
    email.status = 'validando';
    logActivity('nexo', `Documento extraído de ${email.attachment.filename}`,
      `${record.numeroAlbaran || 's/n'} · confianza ${(record._confidence * 100).toFixed(0)}%`);
    return sendJSON(res, 200, { record, validation: validateRecord(record) });
  }

  // POST /api/push/:id  -> valida y carga al sistema logistico
  if (resource === 'push' && id && req.method === 'POST') {
    const email = emails.find((e) => e.id === id);
    if (!email) return sendJSON(res, 404, { error: 'Correo no encontrado' });
    const body = await readBody(req);
    // El operador puede haber corregido campos en la validacion.
    const record = body.record || drafts[id];
    if (!record) return sendJSON(res, 422, { error: 'No hay documento procesado para este correo.' });
    const validation = validateRecord(record);
    if (!validation.ok) return sendJSON(res, 422, { error: 'El documento no supera la validación.', validation });

    const loaded = {
      idInterno: `WMS-${String(70000 + logistics.length + 1)}`,
      cargadoAt: new Date().toISOString(),
      estado: 'Registered',
      ...record,
    };
    delete loaded._confidence;
    delete loaded._camposFaltantes;
    logistics.unshift(loaded);
    drafts[id] = record;
    email.status = 'cargado';
    logActivity('nexo', `Albarán ${record.numeroAlbaran || 's/n'} cargado en el sistema logístico`,
      `${loaded.idInterno} · ${record.proveedor || ''}`);
    return sendJSON(res, 200, { loaded });
  }

  // GET /api/logistics
  if (resource === 'logistics' && req.method === 'GET') {
    return sendJSON(res, 200, logistics);
  }

  // GET /api/stats
  if (resource === 'stats' && req.method === 'GET') {
    return sendJSON(res, 200, stats());
  }

  // POST /api/reset
  if (resource === 'reset' && req.method === 'POST') {
    resetState();
    return sendJSON(res, 200, { ok: true });
  }

  return sendJSON(res, 404, { error: 'Ruta de API no encontrada' });
}

function publicEmail(e) {
  return {
    id: e.id,
    from: e.from,
    fromName: e.fromName,
    subject: e.subject,
    receivedAt: e.receivedAt,
    unread: e.unread,
    status: e.status,
    hasAttachment: !!e.attachment,
    attachmentName: e.attachment ? e.attachment.filename : null,
    attachmentKind: e.attachment ? e.attachment.kind : null,
  };
}

// ---------------------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------------------

resetState();

const server = http.createServer((req, res) => {
  const urlPath = req.url.split('?')[0];
  if (urlPath.startsWith('/api/')) {
    handleApi(req, res, urlPath).catch((err) => {
      console.error(err);
      sendJSON(res, 500, { error: 'Error interno del servidor' });
    });
  } else {
    serveStatic(req, res);
  }
});

server.listen(PORT, () => {
  console.log('\n  Nexo — Automatización documental para logística');
  console.log('  ------------------------------------------------');
  console.log(`  Servidor listo en:  http://localhost:${PORT}\n`);
});
