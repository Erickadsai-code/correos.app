# Nexo · Automatización documental para logística

Demo funcional de una plataforma que automatiza el flujo:

> **Correo entrante (Microsoft 365) → extracción del documento → estandarización a un formato único → carga automática en el software logístico.**

Construida para presentar al cliente como caso propio ya desarrollado. Todo el
procesamiento es real (extrae y normaliza documentos de verdad); el buzón y el
sistema logístico van simulados dentro de la propia app para que la demo no
dependa de accesos de terceros.

---

## Cómo arrancarla

Requiere **Node.js 18+** (no necesita instalar nada, no hay dependencias).

```bash
cd nexo
node server.js
```

Luego abre en el navegador: **http://localhost:4321**

Para pararla: `Ctrl + C` en la terminal.

Para conectar la **automatización real de n8n** (opcional), arranca apuntando al
webhook de tu n8n:

```bash
N8N_WEBHOOK_URL="https://TU-N8N/webhook/nexo-demo" node server.js
```

Sin esa variable, el botón "Simular correo entrante" funciona igualmente en modo
autónomo. Guía completa en [n8n/README.md](n8n/README.md).

---

## Qué enseñar en la reunión (guion de 3 minutos)

1. **Panel** — KPIs de la operativa: albaranes procesados, horas de trabajo
   manual ahorradas, documentos pendientes y tasa de carga sin intervención.
2. **Bandeja** — la bandeja de correo (estilo Microsoft 365). Abre un correo:
   se ve el albarán adjunto tal cual llega, con el formato de cada proveedor.
3. Pulsa **Procesar automáticamente** — se ve el pipeline en vivo
   (Recibido → Extrayendo → Estandarizando → Validando) y el documento queda
   normalizado a un formato único, con puntuación de confianza de lectura.
4. **Confirmar y cargar** — el registro se da de alta en el sistema logístico.
5. **Sistema logístico** — aparece el albarán ya cargado, con su ID interno.
6. **Auto-procesar** (en la bandeja) — procesa y carga TODOS los pendientes de
   una sola vez: el "wow" de la automatización de extremo a extremo.
7. **Simular correo entrante** (botón arriba a la derecha) — dispara la
   **automatización real en n8n**: llega un correo, n8n lo procesa y el registro
   aparece **solo, en vivo** en el panel (sin recargar). Ver
   [n8n/README.md](n8n/README.md).
8. **Automatización** — el diagrama del flujo completo para explicar la arquitectura.

> Botón **Reiniciar demo** (arriba a la derecha): deja todo en el estado inicial
> para volver a presentarlo.

El valor diferencial a destacar: **cada proveedor manda el albarán con un formato
distinto** (etiquetas, orden de campos, estilo de líneas) y Nexo los unifica
todos al mismo esquema automáticamente.

---

## Marca

La plataforma ya está personalizada con la identidad de **Lo Digitalizo**
(colores, tipografías Plus Jakarta Sans + Inter y logo real de la web
lodigitalizo.com). El producto se presenta como **"Nexo · una solución de Lo
Digitalizo"**. La paleta corporativa está centralizada en las variables CSS al
inicio de `public/styles.css` (teal `#10CFC9`, oscuro `#1D252C`, amarillo y
melocotón de acento).

## Personalización antes de la reunión

- **Datos del cliente:** el buzón y los proveedores de ejemplo están en
  `seed.js`. Ajusta nombres, correos y el contenido de los albaranes para que
  encajen con el sector real del cliente.
- **Campos del documento:** el esquema estándar y las reglas de extracción están
  en `engine.js`.
- **Nombre del producto:** si quieres cambiar "Nexo", edita el bloque `.brand`
  en `public/index.html`.

---

## De la demo al proyecto real

Los tres bloques simulados se sustituyen por integraciones reales sin cambiar la
interfaz:

| Bloque de la demo        | En producción                                             |
|--------------------------|----------------------------------------------------------|
| Buzón simulado           | Microsoft Graph API (buzón real de Microsoft 365)        |
| Extracción sobre texto   | OCR/parsing de PDF (documentos escaneados o nativos)     |
| Sistema logístico simulado | API o importación del WMS/ERP que use el cliente       |

## Estructura del proyecto

```
nexo/
├── server.js        Servidor HTTP + API (Node puro, sin dependencias)
├── engine.js        Motor de extracción y estandarización
├── seed.js          Correos y albaranes de ejemplo
└── public/
    ├── index.html   Interfaz
    ├── styles.css   Sistema de diseño
    ├── app.js       Lógica de la aplicación
    └── assets/      Logo e iconos
```
