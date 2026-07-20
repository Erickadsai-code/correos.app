// engine.js
// Motor de extraccion y estandarizacion de Nexo.
// Toma el texto crudo de un documento (albaran) tal y como llegaria de un OCR
// o de la exportacion de un PDF, y lo normaliza a un esquema unico, sin importar
// como cada proveedor formatee su documento.

// ---------------------------------------------------------------------------
// Utilidades de parseo tolerante
// ---------------------------------------------------------------------------

// Normaliza una etiqueta/clave para comparar sin ruido (mayusculas, º, puntos).
function normLabel(s) {
  return s.toLowerCase().replace(/[º°#.]/g, '').replace(/\s+/g, ' ').trim();
}

// Busca el valor de un campo con formato "Etiqueta: valor".
// Solo considera etiquetas reales (texto antes del primer ":" de la linea),
// de modo que un titulo o una linea de comentarios nunca se confunda con un
// campo. Primero exige coincidencia exacta de la clave; si no, por prefijo.
function findField(text, labels) {
  const wanted = labels.map(normLabel);
  const rows = [];
  for (const line of text.split('\n')) {
    const ci = line.indexOf(':');
    if (ci === -1) continue;
    const value = line.slice(ci + 1).trim();
    if (!value) continue;
    rows.push({ key: normLabel(line.slice(0, ci)), value });
  }
  // Paso 1: clave identica a la etiqueta buscada.
  for (const row of rows) {
    if (wanted.includes(row.key)) return row.value;
  }
  // Paso 2: la clave empieza por la etiqueta (p.ej. "Peso bruto" -> "Peso").
  for (const row of rows) {
    if (wanted.some((w) => row.key.startsWith(w))) return row.value;
  }
  return null;
}

function parseNumber(str) {
  if (!str) return null;
  // Normaliza formatos "1.234,50" (ES) y "1234.50"
  const cleaned = String(str)
    .replace(/[^\d.,-]/g, '')
    .replace(/\.(?=\d{3}(\D|$))/g, '')
    .replace(',', '.');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

function parseInteger(str) {
  const n = parseNumber(str);
  return n === null ? null : Math.round(n);
}

// Normaliza fechas dd/mm/aaaa, dd-mm-aaaa, "12 de marzo de 2026" -> ISO aaaa-mm-dd
const MESES = {
  enero: '01', febrero: '02', marzo: '03', abril: '04', mayo: '05', junio: '06',
  julio: '07', agosto: '08', septiembre: '09', octubre: '10', noviembre: '11', diciembre: '12',
};
function parseDate(str) {
  if (!str) return null;
  let m = str.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  if (m) {
    let [, d, mo, y] = m;
    if (y.length === 2) y = '20' + y;
    return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  m = str.match(/(\d{1,2})\s+de\s+([a-zç]+)\s+de\s+(\d{4})/i);
  if (m) {
    const mo = MESES[m[2].toLowerCase()];
    if (mo) return `${m[3]}-${mo}-${m[1].padStart(2, '0')}`;
  }
  return null;
}

// Extrae las lineas de articulo del bloque de detalle.
// Soporta dos convenciones frecuentes:
//   1) separadas por ; ->  CODIGO;DESCRIPCION;CANTIDAD;UD
//   2) estilo lista    ->  4 x Pale europeo (PLT-001)  ud
function parseLineItems(text) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const items = [];

  for (const line of lines) {
    // Convencion 1: campos separados por ; con al menos 3 partes
    if (line.includes(';')) {
      const parts = line.split(';').map((p) => p.trim());
      if (parts.length >= 3 && /^[A-Z0-9\-\.]{2,}$/i.test(parts[0]) && parseNumber(parts[2]) !== null) {
        items.push({
          codigo: parts[0],
          descripcion: parts[1],
          cantidad: parseNumber(parts[2]),
          unidad: (parts[3] || 'ud').toUpperCase(),
        });
        continue;
      }
    }
    // Convencion 2: "12 x Descripcion (COD-123) ud"
    const m = line.match(/^(\d+[.,]?\d*)\s*[xX*]\s+(.+?)\s*\(([A-Z0-9\-\.]+)\)\s*([a-zA-Z]+)?\.?$/);
    if (m) {
      items.push({
        codigo: m[3],
        descripcion: m[2].trim(),
        cantidad: parseNumber(m[1]),
        unidad: (m[4] || 'ud').toUpperCase(),
      });
    }
  }
  return items;
}

// ---------------------------------------------------------------------------
// Normalizador principal: texto crudo -> registro estandar
// ---------------------------------------------------------------------------

export function extractDocument(rawText) {
  const proveedor = findField(rawText, [
    'Proveedor', 'Emisor', 'Remitente', 'Empresa', 'Razon social', 'Razón social',
  ]);
  const cif = findField(rawText, ['CIF', 'NIF', 'C.I.F', 'ID fiscal']);
  const numeroAlbaran = findField(rawText, [
    'Nº Albaran', 'Nº Albarán', 'N. Albaran', 'Albaran nº', 'Albarán nº',
    'Numero albaran', 'Número albarán', 'Documento nº', 'Documento', 'Ref. albaran',
    'Referencia albaran', 'Referencia albarán', 'Delivery note',
  ]);
  const fechaRaw = findField(rawText, [
    'Fecha albaran', 'Fecha albarán', 'Fecha de emision', 'Fecha de emisión',
    'Fecha', 'Date',
  ]);
  const referenciaPedido = findField(rawText, [
    'Pedido', 'Nº Pedido', 'Ref. pedido', 'Referencia pedido', 'Orden de compra',
    'OC', 'PO', 'Purchase order',
  ]);
  const origen = findField(rawText, [
    'Origen', 'Almacen origen', 'Almacén origen', 'Punto de carga', 'Carga',
  ]);
  const destino = findField(rawText, [
    'Destino', 'Direccion de entrega', 'Dirección de entrega', 'Punto de descarga',
    'Entregar en', 'Descarga', 'Lugar de entrega',
  ]);
  const transportista = findField(rawText, [
    'Transportista', 'Transporte', 'Agencia', 'Portes', 'Carrier',
  ]);
  const bultos = findField(rawText, [
    'Bultos', 'Nº Bultos', 'Numero de bultos', 'Número de bultos', 'Palets', 'Palés', 'Cajas',
  ]);
  const peso = findField(rawText, [
    'Peso', 'Peso total', 'Peso bruto', 'Kg', 'Kgs', 'Peso (kg)',
  ]);
  const observaciones = findField(rawText, [
    'Observaciones', 'Notas', 'Comentarios', 'Incidencias', 'Remarks',
  ]);

  const lineas = parseLineItems(rawText);

  const record = {
    proveedor: proveedor || null,
    cif: cif || null,
    numeroAlbaran: numeroAlbaran || null,
    fecha: parseDate(fechaRaw),
    referenciaPedido: referenciaPedido || null,
    origen: origen || null,
    destino: destino || null,
    transportista: transportista || null,
    bultos: parseInteger(bultos),
    pesoKg: parseNumber(peso),
    lineas,
    observaciones: observaciones || null,
  };

  // Puntuacion de confianza: proporcion de campos clave detectados.
  const clave = ['proveedor', 'numeroAlbaran', 'fecha', 'destino'];
  const detectados = clave.filter((k) => record[k]).length;
  const baseConfidence = detectados / clave.length;
  const lineBonus = lineas.length > 0 ? 0.1 : 0;
  record._confidence = Math.min(1, baseConfidence * 0.9 + lineBonus + 0.1);

  // Lista de campos que no se pudieron leer, para avisar al operador.
  record._camposFaltantes = [
    ['proveedor', 'Proveedor'], ['numeroAlbaran', 'Nº de albaran'],
    ['fecha', 'Fecha'], ['destino', 'Destino'],
  ]
    .filter(([k]) => !record[k])
    .map(([, label]) => label);

  return record;
}

// Valida un registro ya estandarizado antes de cargarlo al sistema logistico.
export function validateRecord(record) {
  const errores = [];
  if (!record.proveedor) errores.push('Falta el proveedor.');
  if (!record.numeroAlbaran) errores.push('Falta el numero de albaran.');
  if (!record.fecha) errores.push('Falta la fecha del documento.');
  if (!record.destino) errores.push('Falta el destino de entrega.');
  if (!record.lineas || record.lineas.length === 0) {
    errores.push('El albaran no tiene lineas de articulo.');
  }
  return { ok: errores.length === 0, errores };
}
