/* =========================================================================
   Nexo — lógica de la aplicación (SPA)
   ========================================================================= */

import { mockApi } from './mockapi.js';

const state = {
  view: 'dashboard',
  data: { stats: {}, activity: [], inbox: [], logistics: [] },
  activeEmailId: null,
  detail: null,
  processing: false,
};

// ---------------- iconos ----------------
const ICON = {
  doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z"/>',
  clock: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 11h-4v-2h2V7h2v6z"/>',
  check: '<path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/>',
  layers: '<path d="M12 2 2 7l10 5 10-5-10-5zm0 9L2 6v2l10 5 10-5V6l-10 5zm0 5L2 11v2l10 5 10-5v-2l-10 5z"/>',
  mail: '<path d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z"/>',
  scan: '<path d="M3 5V3h4v2H5v2H3V5zm14-2h4v4h-2V5h-2V3zM3 17h2v2h2v2H3v-4zm16 0h2v4h-4v-2h2v-2zM7 8h10v8H7V8z"/>',
  bolt: '<path d="M13 2 3 14h7l-1 8 10-12h-7z"/>',
  box: '<path d="M12 2 3 7v10l9 5 9-5V7l-9-5zm0 2.3 6 3.3-6 3.3-6-3.3 6-3.3z"/>',
  warn: '<path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/>',
  sync: '<path d="M12 5V2L8 6l4 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/>',
  arrow: '<path d="M4 11h12.2l-5.6-5.6L12 4l8 8-8 8-1.4-1.4 5.6-5.6H4z"/>',
  inbox: '<path d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 12h-4a3 3 0 0 1-6 0H5V5h14v10z"/>',
};
const svg = (name, cls = '') => `<svg viewBox="0 0 24 24" class="${cls}">${ICON[name]}</svg>`;

// ---------------- API ----------------
// BACKEND: null = por determinar, true = servidor real (con n8n en local),
// false = modo cliente (motor en el navegador, p. ej. desplegado en Vercel).
let BACKEND = null;
async function api(path, method = 'GET', body) {
  if (BACKEND === false) return mockApi(path, method, body);
  try {
    const res = await fetch('/api' + path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error('sin backend');
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) throw new Error('respuesta no JSON');
    const data = await res.json();
    if (BACKEND === null) BACKEND = true;
    return data;
  } catch (e) {
    BACKEND = false;
    return mockApi(path, method, body);
  }
}

// ---------------- utilidades ----------------
const el = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function fmtTime(iso) {
  const d = new Date(iso);
  const t = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const today = new Date('2026-07-19');
  const same = d.toDateString() === today.toDateString();
  return same ? `Hoy ${t}` : d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' }) + ` ${t}`;
}
function fmtDate(iso) {
  if (!iso) return '—';
  // Interpreta 'aaaa-mm-dd' como fecha local para evitar desfases de zona horaria.
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(iso);
  return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
}
function relTime(iso) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'ahora';
  if (diff < 3600) return `hace ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `hace ${Math.floor(diff / 3600)} h`;
  return fmtDate(iso);
}
const STATUS_LABEL = { nuevo: 'New', validando: 'Standardized', cargado: 'Loaded', ignorado: 'No attachment', procesando: 'Processing' };
const initials = (name) => name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------- toasts ----------------
function toast(msg, kind = 'ok') {
  const wrap = el('#toastWrap');
  const t = document.createElement('div');
  t.className = `toast ${kind}`;
  t.innerHTML = `${svg(kind === 'warn' ? 'warn' : 'check')}<span>${esc(msg)}</span>`;
  wrap.appendChild(t);
  setTimeout(() => { t.classList.add('leaving'); setTimeout(() => t.remove(), 250); }, 2900);
}

// ---------------- carga de datos ----------------
let lastRev = -1;
let lastLogistics = 0;

async function refresh() {
  state.data = await api('/state');
  lastRev = state.data.rev;
  lastLogistics = state.data.logistics.length;
  updateChrome();
}

// Sondeo en vivo: detecta registros que empuja la automatización (n8n) y
// refresca la vista actual sin recargar la página.
async function poll() {
  let d;
  try { d = await api('/state'); } catch { return; }
  if (d.rev === lastRev) return;
  const nuevo = d.logistics.length > lastLogistics ? d.logistics[0] : null;
  state.data = d;
  lastRev = d.rev;
  lastLogistics = d.logistics.length;
  updateChrome();
  if (state.view === 'dashboard' || state.view === 'logistics') render();
  else if (state.view === 'inbox') refreshInboxList();
  if (nuevo) toast(`Delivery note received & processed by the automation · ${nuevo.idInterno}`, 'ok');
}
function updateChrome() {
  const pend = state.data.inbox.filter((e) => e.hasAttachment && e.status !== 'cargado').length;
  const badge = el('#navInboxBadge');
  badge.textContent = pend;
  badge.dataset.zero = pend === 0;
}

// ===================================================================
//  ROUTER
// ===================================================================
const TITLES = {
  dashboard: ['Dashboard', 'Resumen de la operativa documental'],
  inbox: ['Inbox', 'Documentos recibidos por correo · Microsoft 365'],
  logistics: ['Logistics system', 'Registros cargados automáticamente por Nexo'],
  flow: ['Automation', 'Flujo de procesamiento documental de extremo a extremo'],
};

function setView(view) {
  state.view = view;
  document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('is-active', n.dataset.view === view));
  const [t, s] = TITLES[view];
  el('#pageTitle').textContent = t;
  el('#pageSubtitle').textContent = s;
  render();
}

function render() {
  const v = el('#view');
  v.className = 'view fade-in';
  void v.offsetWidth;
  if (state.view === 'dashboard') v.innerHTML = renderDashboard();
  else if (state.view === 'inbox') renderInbox();
  else if (state.view === 'logistics') v.innerHTML = renderLogistics();
  else if (state.view === 'flow') v.innerHTML = renderFlow();
}

// ===================================================================
//  DASHBOARD
// ===================================================================
function renderDashboard() {
  const s = state.data.stats;
  const horas = (s.tiempoAhorradoMin / 60);
  const kpis = [
    { ico: 'box', cls: 'blue', val: s.documentosProcesados, label: 'Delivery notes processed & loaded' },
    { ico: 'clock', cls: 'green', val: `${horas.toFixed(1)}<small> h</small>`, label: 'Manual work time saved' },
    { ico: 'inbox', cls: 'amber', val: s.pendientes, label: 'Documents pending in the inbox' },
    { ico: 'check', cls: 'violet', val: `${s.tasaExitoPct}<small>%</small>`, label: 'Straight-through processing rate' },
  ];
  const activity = state.data.activity.map((a) => `
    <div class="activity-item">
      <div class="activity-dot ${a.actor === 'sistema' ? 'sistema' : 'nexo'}">${svg(a.actor === 'sistema' ? 'sync' : 'bolt')}</div>
      <div class="activity-main"><strong>${esc(a.titulo)}</strong><small>${esc(a.detalle || '')}</small></div>
      <div class="activity-time">${relTime(a.at)}</div>
    </div>`).join('') || '<p class="muted" style="padding:20px 0">Sin actividad todavía.</p>';

  const steps = [
    { ico: 'mail', t: 'Email received', s: 'Microsoft 365 · logistica@grupotransvel.com' },
    { ico: 'scan', t: 'Document extraction', s: 'Lectura del albarán adjunto (OCR + parsing)' },
    { ico: 'layers', t: 'Standardization', s: 'Normalización a formato único de la empresa' },
    { ico: 'box', t: 'Loaded into logistics', s: 'Alta automática del registro en el WMS / ERP' },
  ].map((x) => `
    <div class="flow-step">
      <div class="flow-step-ico">${svg(x.ico)}</div>
      <div class="flow-step-txt"><strong>${x.t}</strong><small>${x.s}</small></div>
    </div>`).join('');

  return `
    <div class="kpi-grid">
      ${kpis.map((k) => `
        <div class="kpi">
          <div class="kpi-ico ${k.cls}">${svg(k.ico)}</div>
          <div class="kpi-value">${k.val}</div>
          <div class="kpi-label">${k.label}</div>
        </div>`).join('')}
    </div>
    <div class="dash-grid">
      <div class="card">
        <div class="card-head"><div><h2>Recent activity</h2></div><span class="badge-live">● Live</span></div>
        <div class="card-body" style="padding-top:6px;padding-bottom:6px"><div class="activity-list">${activity}</div></div>
      </div>
      <div class="card">
        <div class="card-head"><h2>Automation flow</h2></div>
        <div class="card-body"><div class="flow-mini">${steps}</div></div>
      </div>
    </div>`;
}

// ===================================================================
//  INBOX
// ===================================================================
function renderInbox() {
  const v = el('#view');
  const emails = state.data.inbox;
  const withAttach = emails.filter((e) => e.hasAttachment && e.status !== 'cargado' && e.status !== 'ignorado').length;

  const list = emails.map((e) => {
    const active = e.id === state.activeEmailId ? 'is-active' : '';
    const unread = e.unread ? 'unread' : '';
    const badge = `<span class="badge ${e.status}">${STATUS_LABEL[e.status]}</span>`;
    const attach = e.hasAttachment
      ? `<span class="mail-attach">${svg('doc')}${esc(e.attachmentName)}</span>`
      : '';
    return `
      <div class="mail-row ${active} ${unread}" data-mail="${e.id}">
        <div class="mail-row-top">
          <span class="mail-from">${esc(e.fromName)}</span>
          <span class="mail-time">${fmtTime(e.receivedAt)}</span>
        </div>
        <div class="mail-subject">${esc(e.subject)}</div>
        <div class="mail-row-foot">${badge}${attach}</div>
      </div>`;
  }).join('');

  v.innerHTML = `
    <div class="inbox">
      <div class="mail-list">
        <div class="mail-list-head">
          <div><h2>Inbox</h2></div>
          <button class="btn btn-primary" id="btnAutoAll" ${withAttach === 0 ? 'disabled' : ''}>
            ${svg('bolt', 'ico')} Auto-process (${withAttach})
          </button>
        </div>
        <div class="mail-scroll">${list}</div>
      </div>
      <div class="mail-detail" id="mailDetail">${renderDetailPane()}</div>
    </div>`;
}

function renderDetailPane() {
  const d = state.detail;
  if (!d) {
    return `<div class="detail-empty"><div>${svg('mail')}<p>Select an email to preview the document<br/>and process it automatically.</p></div></div>`;
  }
  const e = d;
  let attachSection = '';
  if (e.attachment) {
    attachSection = `
      <div class="attach-box">
        <div class="attach-head">
          <div class="attach-fileico">PDF</div>
          <div class="attach-info"><strong>${esc(e.attachment.filename)}</strong><small>${esc(e.attachment.kind)} · attachment</small></div>
          <span class="badge ${e.status}">${STATUS_LABEL[e.status]}</span>
        </div>
        <div class="doc-preview">${esc(e.attachment.rawText)}</div>
      </div>`;
  } else {
    attachSection = `<div class="valid-alert warn" style="margin:20px 24px;border-radius:10px">${svg('warn')} Este correo no contiene ningún documento adjunto. Nexo lo descarta del flujo automático.</div>`;
  }

  const pipeline = e.attachment ? `<div class="pipeline" id="pipeline"></div>` : '';
  const draft = state.detail.draft;
  const validation = draft ? renderValidationPanel(draft) : '';

  let actions = '';
  if (e.attachment && e.status !== 'cargado') {
    if (!draft) {
      actions = `<div class="detail-actions"><button class="btn btn-primary btn-lg" id="btnProcess" data-id="${e.id}">${svg('bolt', 'ico')} Process automatically</button></div>`;
    }
  }

  return `
    <div class="detail-head">
      <div class="detail-subject">${esc(e.subject)}</div>
      <div class="detail-meta">
        <div class="detail-avatar">${initials(e.fromName)}</div>
        <div class="detail-meta-txt"><strong>${esc(e.fromName)}</strong><small>${esc(e.from)} · ${fmtTime(e.receivedAt)}</small></div>
      </div>
    </div>
    <div class="detail-body">${esc(e.body)}</div>
    ${attachSection}
    ${pipeline}
    ${validation}
    ${actions}`;
}

function renderValidationPanel(rec) {
  const conf = Math.round((rec._confidence || 1) * 100);
  const missing = rec._camposFaltantes || [];
  const isMissing = (label) => missing.includes(label);
  const f = (key, label, value) => `
    <div class="field ${isMissing(label) ? 'missing' : ''}">
      <label>${label}</label>
      <input data-field="${key}" value="${esc(value ?? '')}" placeholder="—" />
    </div>`;

  const lines = (rec.lineas || []).map((l) => `
    <tr>
      <td class="code">${esc(l.codigo)}</td>
      <td>${esc(l.descripcion)}</td>
      <td class="num">${esc(l.cantidad)}</td>
      <td>${esc(l.unidad)}</td>
    </tr>`).join('') || `<tr><td colspan="4" class="muted" style="text-align:center;padding:16px">No line items detected</td></tr>`;

  const alert = missing.length
    ? `<div class="valid-alert warn">${svg('warn')} Review the highlighted fields — they couldn't be read automatically (${missing.join(', ')}).</div>`
    : `<div class="valid-alert ok">${svg('check')} All key fields were extracted and standardized successfully.</div>`;

  const loaded = rec._loaded;

  return `
    <div class="valid-panel">
      <div class="valid-head">
        <strong>Standardized document</strong>
        <div class="confidence">Read confidence
          <div class="conf-bar"><div class="conf-fill" style="width:${conf}%"></div></div>
          <b>${conf}%</b>
        </div>
      </div>
      ${alert}
      <div class="field-grid">
        ${f('proveedor', 'Proveedor', rec.proveedor)}
        ${f('cif', 'CIF / NIF', rec.cif)}
        ${f('numeroAlbaran', 'Nº de albarán', rec.numeroAlbaran)}
        ${f('fecha', 'Fecha', rec.fecha)}
        ${f('referenciaPedido', 'Referencia de pedido', rec.referenciaPedido)}
        ${f('transportista', 'Transportista', rec.transportista)}
        ${f('origen', 'Origen', rec.origen)}
        ${f('destino', 'Destino', rec.destino)}
        <div class="field"><label>Bultos</label><input data-field="bultos" value="${esc(rec.bultos ?? '')}" /></div>
        <div class="field"><label>Peso (kg)</label><input data-field="pesoKg" value="${esc(rec.pesoKg ?? '')}" /></div>
        ${f('observaciones', 'Observaciones', rec.observaciones)}
      </div>
      <table class="lines-table">
        <thead><tr><th>Code</th><th>Description</th><th style="text-align:right">Qty</th><th>Unit</th></tr></thead>
        <tbody>${lines}</tbody>
      </table>
    </div>
    <div class="detail-actions">
      ${loaded
        ? `<div class="valid-alert ok" style="border-radius:10px">${svg('check')} Loaded into the logistics system with ID <b>&nbsp;${esc(loaded.idInterno)}</b>.</div>`
        : `<button class="btn btn-success btn-lg" id="btnPush" data-id="${state.detail.id}">${svg('check', 'ico')} Confirm &amp; load into logistics</button>`}
    </div>`;
}

// ---------------- interacción inbox ----------------
async function openMail(id) {
  state.activeEmailId = id;
  document.querySelectorAll('.mail-row').forEach((r) => r.classList.toggle('is-active', r.dataset.mail === id));
  state.detail = await api('/inbox/' + id);
  el('#mailDetail').innerHTML = renderDetailPane();
}

const PIPELINE_STEPS = [
  { ico: 'mail', label: 'Received' },
  { ico: 'scan', label: 'Extracting' },
  { ico: 'layers', label: 'Standardizing' },
  { ico: 'check', label: 'Validating' },
];

function renderPipeline(activeIdx, doneUpTo) {
  const track = PIPELINE_STEPS.map((s, i) => {
    const cls = i < doneUpTo ? 'done' : i === activeIdx ? 'active' : '';
    const inner = i === activeIdx ? '<div class="spinner"></div>' : svg(s.ico);
    return `<div class="pstep ${cls}"><div class="pstep-dot">${inner}</div><div class="pstep-label">${s.label}</div></div>`;
  }).join('');
  return `<div class="pipeline-track">${track}</div>`;
}

async function processMail(id, opts = {}) {
  if (state.processing) return;
  state.processing = true;
  const pipeEl = el('#pipeline');
  const btn = el('#btnProcess');
  if (btn) btn.disabled = true;

  // animación del pipeline
  if (pipeEl) {
    for (let i = 0; i < PIPELINE_STEPS.length; i++) {
      pipeEl.innerHTML = renderPipeline(i, i);
      await sleep(opts.fast ? 320 : 620);
    }
    pipeEl.innerHTML = renderPipeline(-1, PIPELINE_STEPS.length);
  }

  const resp = await api('/process/' + id, 'POST');
  state.processing = false;
  if (resp.error) { toast(resp.error, 'warn'); return null; }

  // recargar detalle con el borrador
  state.detail = await api('/inbox/' + id);
  el('#mailDetail').innerHTML = renderDetailPane();
  await refresh();
  refreshInboxList();
  if (!opts.silent) toast(`Document extracted · ${(resp.record._confidence * 100).toFixed(0)}% confidence`);
  return resp.record;
}

function collectEditedRecord() {
  const rec = { ...state.detail.draft };
  document.querySelectorAll('.valid-panel [data-field]').forEach((inp) => {
    const key = inp.dataset.field;
    let val = inp.value.trim();
    if (key === 'bultos') val = val ? parseInt(val, 10) : null;
    else if (key === 'pesoKg') val = val ? parseFloat(val.replace(',', '.')) : null;
    rec[key] = val === '' ? null : val;
  });
  return rec;
}

async function pushMail(id, opts = {}) {
  const record = opts.record || collectEditedRecord();
  const btn = el('#btnPush');
  if (btn) { btn.disabled = true; btn.innerHTML = '<div class="spinner"></div> Loading…'; }
  const resp = await api('/push/' + id, 'POST', { record });
  if (resp.error) {
    toast(resp.error, 'warn');
    if (btn) { btn.disabled = false; btn.innerHTML = `${svg('check', 'ico')} Confirm &amp; load into logistics`; }
    return false;
  }
  if (state.detail && state.detail.id === id) {
    state.detail.draft._loaded = resp.loaded;
    state.detail.status = 'cargado';
    el('#mailDetail').innerHTML = renderDetailPane();
  }
  await refresh();
  refreshInboxList();
  if (!opts.silent) toast(`Delivery note loaded · ${resp.loaded.idInterno}`, 'ok');
  return true;
}

// refresca solo la lista de correos manteniendo el detalle
function refreshInboxList() {
  if (state.view !== 'inbox') return;
  const scroll = document.querySelector('.mail-scroll');
  if (!scroll) return;
  const emails = state.data.inbox;
  scroll.innerHTML = emails.map((e) => {
    const active = e.id === state.activeEmailId ? 'is-active' : '';
    const unread = e.unread ? 'unread' : '';
    const attach = e.hasAttachment ? `<span class="mail-attach">${svg('doc')}${esc(e.attachmentName)}</span>` : '';
    return `
      <div class="mail-row ${active} ${unread}" data-mail="${e.id}">
        <div class="mail-row-top"><span class="mail-from">${esc(e.fromName)}</span><span class="mail-time">${fmtTime(e.receivedAt)}</span></div>
        <div class="mail-subject">${esc(e.subject)}</div>
        <div class="mail-row-foot"><span class="badge ${e.status}">${STATUS_LABEL[e.status]}</span>${attach}</div>
      </div>`;
  }).join('');
  const btn = el('#btnAutoAll');
  const withAttach = emails.filter((e) => e.hasAttachment && e.status !== 'cargado' && e.status !== 'ignorado').length;
  if (btn) { btn.disabled = withAttach === 0; btn.innerHTML = `${svg('bolt', 'ico')} Auto-process (${withAttach})`; }
}

async function autoProcessAll() {
  const btn = el('#btnAutoAll');
  if (btn) { btn.disabled = true; btn.innerHTML = '<div class="spinner"></div> Procesando…'; }
  const pending = state.data.inbox.filter((e) => e.hasAttachment && e.status !== 'cargado' && e.status !== 'ignorado');
  for (const e of pending) {
    await openMail(e.id);
    await processMail(e.id, { fast: true, silent: true });
    await pushMail(e.id, { record: collectEditedRecord(), silent: true });
    await sleep(220);
  }
  toast(`${pending.length} delivery notes processed & loaded automatically`, 'ok');
  await refresh();
  refreshInboxList();
}

// ===================================================================
//  LOGISTICS
// ===================================================================
function renderLogistics() {
  const rows = state.data.logistics;
  if (rows.length === 0) {
    return `<div class="card"><div class="table-empty">${svg('box')}<p><strong>No records loaded yet.</strong></p><p class="muted" style="margin-top:6px">Procesa un albarán desde la bandeja y aparecerá aquí automáticamente.</p></div></div>`;
  }
  const body = rows.map((r) => `
    <tr>
      <td class="mono">${esc(r.idInterno)}</td>
      <td class="mono">${esc(r.numeroAlbaran || '—')}</td>
      <td>${esc(r.proveedor || '—')}</td>
      <td>${fmtDate(r.fecha)}</td>
      <td>${esc(r.destino || '—')}</td>
      <td class="num">${r.bultos ?? '—'}</td>
      <td class="num">${r.pesoKg != null ? r.pesoKg.toLocaleString('es-ES') + ' kg' : '—'}</td>
      <td class="num">${(r.lineas || []).length}</td>
      <td><span class="badge cargado">${esc(r.estado)}</span></td>
    </tr>`).join('');

  return `
    <div class="card">
      <div class="card-head">
        <div><h2>Records in the logistics system</h2><p>${rows.length} delivery notes registered automatically</p></div>
        <span class="badge cargado">Synced</span>
      </div>
      <div style="overflow-x:auto">
        <table class="data-table">
          <thead><tr>
            <th>Internal ID</th><th>Delivery note</th><th>Supplier</th><th>Date</th>
            <th>Destination</th><th style="text-align:right">Packages</th><th style="text-align:right">Weight</th>
            <th style="text-align:right">Lines</th><th>Status</th>
          </tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>
    </div>`;
}

// ===================================================================
//  AUTOMATION / FLOW
// ===================================================================
function renderFlow() {
  const nodes = [
    { ico: 'mail', color: 'linear-gradient(135deg,#0078d4,#106ebe)', t: 'Trigger · Inbound email (Microsoft 365)', d: 'Nexo vigila el buzón logistica@grupotransvel.com. Cada correo nuevo con documento adjunto inicia el flujo automáticamente.', tag: 'Microsoft Graph API' },
    { ico: 'doc', color: 'linear-gradient(135deg,#e5484d,#c93b3f)', t: 'Document extraction', d: 'Se lee el PDF adjunto (texto nativo u OCR) y se identifican los datos del albarán con independencia del proveedor.', tag: 'OCR + parsing' },
    { ico: 'layers', color: 'linear-gradient(135deg,#12e0d9,#0a7d79)', t: 'Standardization to a single format', d: 'Los distintos formatos de cada proveedor se normalizan a un esquema común: proveedor, nº albarán, fecha, destino, bultos, peso y líneas.', tag: 'Normalization engine' },
    { ico: 'check', color: 'linear-gradient(135deg,#f0a020,#dd8f10)', t: 'Validation & quality control', d: 'Se comprueban los campos obligatorios y la confianza de lectura. Si algo no es fiable, se marca para revisión humana; el resto continúa solo.', tag: 'Validation rules' },
    { ico: 'box', color: 'linear-gradient(135deg,#12b886,#0e9d74)', t: 'Load into the logistics system', d: 'El registro estandarizado se da de alta automáticamente en el software logístico del cliente (WMS/ERP) vía API o importación.', tag: 'WMS integration' },
  ];
  const canvas = nodes.map((n, i) => `
    <div class="flow-node">
      <div class="flow-node-rail">
        <div class="flow-node-badge" style="background:${n.color}">${svg(n.ico)}</div>
        ${i < nodes.length - 1 ? '<div class="flow-node-line"></div>' : ''}
      </div>
      <div class="flow-node-card">
        <h3>${n.t}</h3><p>${n.d}</p><span class="flow-node-tag">${n.tag}</span>
      </div>
    </div>`).join('');

  return `
    <div class="card" style="margin-bottom:22px">
      <div class="card-body" style="display:flex;align-items:center;gap:16px">
        <div class="kpi-ico blue" style="margin:0">${svg('bolt')}</div>
        <div><h2 style="font-size:15px">Active flow · 100% automated</h2><p class="muted" style="font-size:13px;margin-top:2px">Desde que el correo llega hasta que el registro está en el sistema logístico, sin intervención manual.</p></div>
      </div>
    </div>
    <div class="flow-canvas">${canvas}</div>`;
}

// ===================================================================
//  EVENTOS
// ===================================================================
document.addEventListener('click', async (ev) => {
  const nav = ev.target.closest('.nav-item');
  if (nav) { setView(nav.dataset.view); return; }

  const mail = ev.target.closest('[data-mail]');
  if (mail) { openMail(mail.dataset.mail); return; }

  if (ev.target.closest('#btnProcess')) { processMail(ev.target.closest('#btnProcess').dataset.id); return; }
  if (ev.target.closest('#btnPush')) { pushMail(ev.target.closest('#btnPush').dataset.id); return; }
  if (ev.target.closest('#btnAutoAll')) { autoProcessAll(); return; }

  if (ev.target.closest('#btnDemoEmail')) {
    const b = ev.target.closest('#btnDemoEmail');
    const orig = b.innerHTML;
    b.disabled = true;
    b.innerHTML = '<div class="spinner"></div> Receiving…';
    const resp = await api('/demo-email', 'POST');
    if (resp.error) {
      toast(resp.error, 'warn');
    } else if (resp.via === 'local') {
      await refresh();
      if (state.view === 'inbox') refreshInboxList(); else render();
      toast(`Email processed automatically · ${resp.loaded.idInterno}`);
    } else {
      // Vía n8n: el registro llegará solo por el sondeo en vivo.
      await refresh();
      if (state.view === 'inbox') refreshInboxList();
      toast('Email sent to the automation (n8n)…');
    }
    b.disabled = false;
    b.innerHTML = orig;
    return;
  }

  if (ev.target.closest('#btnSync')) {
    const b = ev.target.closest('#btnSync');
    b.disabled = true;
    const orig = b.innerHTML;
    b.innerHTML = '<div class="spinner"></div> Syncing…';
    await sleep(900);
    await refresh();
    if (state.view === 'inbox') refreshInboxList(); else render();
    b.disabled = false; b.innerHTML = orig;
    toast('Inbox synced with Microsoft 365');
    return;
  }

  if (ev.target.closest('#btnReset')) {
    await api('/reset', 'POST');
    state.activeEmailId = null; state.detail = null;
    await refresh();
    setView('dashboard');
    toast('Demo reset');
    return;
  }
});

// ===================================================================
//  INIT
// ===================================================================
(async function init() {
  await refresh();
  setView('dashboard');
  // Etiqueta el botón según si la automatización real (n8n) está conectada.
  try {
    const cfg = await api('/config');
    const b = el('#btnDemoEmail');
    if (b) b.title = cfg.n8n
      ? 'Dispara la automatización real en n8n con un correo de ejemplo'
      : 'Procesa un correo de ejemplo (modo autónomo; conecta n8n con la variable N8N_WEBHOOK_URL)';
  } catch { /* opcional */ }
  // Sondeo en vivo cada 3 s para reflejar lo que empuja la automatización.
  setInterval(poll, 3000);
})();
