import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('.', import.meta.url));
const puerto = process.env.PORT || 8080;

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.json': 'application/json'
};

http
  .createServer(async (req, res) => {
    const ruta = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const archivo = normalize(join(raiz, ruta === '/' ? 'index.html' : ruta));
    if (!archivo.startsWith(raiz)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const contenido = await readFile(archivo);
      res.writeHead(200, { 'Content-Type': TIPOS[extname(archivo)] || 'application/octet-stream' });
      res.end(contenido);
    } catch {
      res.writeHead(404).end('No encontrado');
    }
  })
  .listen(puerto, () => console.log(`Biblioteca en conversación en http://localhost:${puerto}`));
