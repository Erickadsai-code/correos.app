// mockapi.js
// Backend en el navegador: replica la API del servidor Node para que la
// plataforma funcione como sitio 100% estático (p. ej. desplegada en Vercel),
// sin depender de ningún servidor. Usa el mismo motor que el backend real.

import { seedEmails } from './seed.js';
import { extractDocument, validateRecord } from './engine.js';

const MINUTOS_MANUALES_POR_DOC = 7;

let emails = [];
let drafts = {};
let logistics = [];
let activity = [];
let seq = 1000;
let rev = 0;

function resetState() {
  emails = JSON.parse(JSON.stringify(seedEmails)).map((e) => ({
    ...e,
    status: e.attachment ? 'nuevo' : 'ignorado',
  }));
  drafts = {};
  logistics = [];
  activity = [];
  seq = 1000;
  rev = 0;
  logActivity('sistema', 'Inbox synced with Microsoft 365',
    `${emails.filter((e) => e.attachment).length} documentos detectados`);
}

function logActivity(actor, titulo, detalle) {
  activity.unshift({ id: `ACT-${seq++}`, at: new Date().toISOString(), actor, titulo, detalle });
  activity = activity.slice(0, 40);
  rev++;
}

function stats() {
  const cargados = logistics.length;
  return {
    documentosProcesados: cargados,
    pendientes: emails.filter((e) => e.attachment && e.status !== 'cargado').length,
    tiempoAhorradoMin: cargados * MINUTOS_MANUALES_POR_DOC,
    tasaExitoPct: 100,
    buzon: emails.length,
  };
}

function publicEmail(e) {
  return {
    id: e.id, from: e.from, fromName: e.fromName, subject: e.subject,
    receivedAt: e.receivedAt, unread: e.unread, status: e.status,
    hasAttachment: !!e.attachment,
    attachmentName: e.attachment ? e.attachment.filename : null,
    attachmentKind: e.attachment ? e.attachment.kind : null,
  };
}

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
  if (email) { email.status = 'cargado'; email.unread = false; drafts[email.id] = rec; }
  const viaN8n = via === 'n8n';
  logActivity(viaN8n ? 'n8n' : 'nexo',
    `Albarán ${rec.numeroAlbaran || 's/n'} procesado y cargado en el sistema logístico`,
    `${loaded.idInterno} · ${rec.proveedor || ''}${viaN8n ? ' · vía n8n' : ''}`);
  return loaded;
}

resetState();

// Enrutador: misma forma de respuesta que el servidor real.
export function mockApi(path, method = 'GET', body = null) {
  const parts = path.split('/').filter(Boolean); // sin el prefijo /api
  const resource = parts[0];
  const id = parts[1];

  if (resource === 'state') {
    return { rev, stats: stats(), activity, inbox: emails.map(publicEmail), logistics };
  }
  if (resource === 'config') return { n8n: false };

  if (resource === 'inbox' && !id) return emails.map(publicEmail);

  if (resource === 'inbox' && id) {
    const email = emails.find((e) => e.id === id);
    if (!email) return { error: 'Correo no encontrado' };
    email.unread = false;
    return { ...publicEmail(email), body: email.body, attachment: email.attachment, draft: drafts[id] || null };
  }

  if (resource === 'process' && id) {
    const email = emails.find((e) => e.id === id);
    if (!email) return { error: 'Correo no encontrado' };
    if (!email.attachment) { email.status = 'ignorado'; return { error: 'El correo no contiene un documento adjunto.' }; }
    const record = extractDocument(email.attachment.rawText);
    record._sourceEmail = email.id;
    record._sourceFile = email.attachment.filename;
    drafts[id] = record;
    email.status = 'validando';
    logActivity('nexo', `Documento extraído de ${email.attachment.filename}`,
      `${record.numeroAlbaran || 's/n'} · confianza ${(record._confidence * 100).toFixed(0)}%`);
    return { record, validation: validateRecord(record) };
  }

  if (resource === 'push' && id) {
    const email = emails.find((e) => e.id === id);
    if (!email) return { error: 'Correo no encontrado' };
    const record = (body && body.record) || drafts[id];
    if (!record) return { error: 'No hay documento procesado para este correo.' };
    const validation = validateRecord(record);
    if (!validation.ok) return { error: 'El documento no supera la validación.', validation };
    const loaded = ingestRecord({ record, emailId: id, via: 'app' });
    drafts[id] = record;
    return { loaded };
  }

  if (resource === 'demo-email') {
    const email = emails.find((e) => e.attachment && e.status !== 'cargado' && e.status !== 'procesando');
    if (!email) return { error: 'No quedan correos de ejemplo pendientes. Pulsa "Reset demo".' };
    const loaded = ingestRecord({ rawText: email.attachment.rawText, emailId: email.id, via: 'local' });
    return { via: 'local', emailId: email.id, loaded };
  }

  if (resource === 'ingest') {
    try {
      const loaded = ingestRecord({ record: body && body.record, rawText: body && body.rawText, emailId: body && body.emailId, via: (body && body.via) || 'n8n' });
      return { ok: true, loaded };
    } catch (e) { return { error: e.message }; }
  }

  if (resource === 'reset') { resetState(); return { ok: true }; }

  return { error: 'Ruta no encontrada' };
}
