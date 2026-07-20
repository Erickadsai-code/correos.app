# Desplegar Nexo en Vercel

La plataforma es un **sitio estático** (todo el motor corre en el navegador), así
que se despliega en Vercel sin configuración y **arranca al instante, sin
servidores ni cold starts**. Ideal para que tu compañero solo abra la URL en la
reunión.

> El repositorio ya incluye `vercel.json`, que le dice a Vercel que sirva la
> carpeta `nexo/public`. No hay que tocar nada.

---

## Opción A — Desde GitHub (recomendada, 3 min)

1. Crea un repositorio en GitHub y sube este proyecto:
   ```bash
   git remote add origin https://github.com/TU-USUARIO/nexo.git
   git branch -M main
   git push -u origin main
   ```
2. Entra en **vercel.com → Add New → Project → Import** ese repositorio.
3. Vercel detecta `vercel.json` automáticamente. Pulsa **Deploy**.
4. En ~30 s tendrás una URL tipo `https://nexo-xxx.vercel.app` lista para enseñar.

Cada `git push` vuelve a desplegar solo.

## Opción B — Desde la terminal (Vercel CLI)

```bash
npm i -g vercel     # instala el CLI (una vez)
cd "DEMO DE CORREOS GONZALO"
vercel              # primera vez: login + preguntas → deploy de preview
vercel --prod       # publica en producción
```
La primera vez te abrirá el navegador para iniciar sesión en tu cuenta de Vercel.

---

## Qué se despliega (y qué no)

- **Sí:** toda la interfaz y el flujo completo (bandeja → extracción →
  estandarización → carga en el sistema logístico), funcionando 100% en el
  navegador. El botón **"Simulate inbound email"** procesa en el momento.
- **La automatización real de n8n** (empujar registros en vivo desde n8n) solo
  aplica cuando ejecutas la versión con servidor en local
  (`node nexo/server.js`), porque Vercel es estático. En la reunión, para
  enseñar el "motor real", se ejecuta n8n aparte (ver [nexo/n8n/README.md](nexo/n8n/README.md));
  la versión de Vercel es la **demo visual fiable** que nunca falla.

## Probarlo en local antes de subir

- **Versión estática (igual que Vercel):**
  ```bash
  node nexo/static-preview.mjs      # http://localhost:4380
  ```
- **Versión con servidor + n8n:**
  ```bash
  node nexo/server.js               # http://localhost:4321
  ```
