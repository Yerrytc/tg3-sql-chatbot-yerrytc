import { crearBase, ESQUEMA } from './datos.js';
import { prepararBase, responder, SUGERENCIAS } from './chatbot.js';

const CLAVE = 'biblioteca-chat-sqlite';

const SQL = await window.initSqlJs({ locateFile: (archivo) => `vendor/${archivo}` });

function aBase64(bytes) {
  let texto = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    texto += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(texto);
}

function desdeBase64(texto) {
  const binario = atob(texto);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

function abrir() {
  const guardada = localStorage.getItem(CLAVE);
  if (guardada) {
    try {
      return prepararBase(new SQL.Database(desdeBase64(guardada)));
    } catch (error) {
      localStorage.removeItem(CLAVE);
    }
  }
  return prepararBase(crearBase(SQL));
}

let db = abrir();

function guardar() {
  localStorage.setItem(CLAVE, aBase64(db.export()));
  prepararBase(db);
}

const mensajes = document.getElementById('mensajes');
const formulario = document.getElementById('formulario');
const entrada = document.getElementById('entrada');
const sugerencias = document.getElementById('sugerencias');
const panel = document.getElementById('panel');
const pestanas = document.getElementById('pestanas');

let tablaActiva = 'libros';

function celda(valor, columna) {
  const td = document.createElement('td');
  if (valor === null || valor === undefined) td.textContent = '—';
  else td.textContent = valor;
  if (typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor)) td.className = 'fecha';
  if ((columna === 'disponibles' || columna === 'libres') && valor === 0) td.className = 'agotado';
  return td;
}

function construirTabla({ columnas, filas }) {
  const tabla = document.createElement('table');
  const cabecera = document.createElement('thead');
  const fila = document.createElement('tr');
  for (const nombre of columnas) {
    const th = document.createElement('th');
    th.textContent = nombre;
    fila.appendChild(th);
  }
  cabecera.appendChild(fila);
  tabla.appendChild(cabecera);
  const cuerpo = document.createElement('tbody');
  for (const datos of filas) {
    const tr = document.createElement('tr');
    datos.forEach((valor, i) => tr.appendChild(celda(valor, columnas[i])));
    cuerpo.appendChild(tr);
  }
  tabla.appendChild(cuerpo);
  return tabla;
}

function leer(sql) {
  const res = db.exec(sql);
  return res.length ? { columnas: res[0].columns, filas: res[0].values } : { columnas: [], filas: [] };
}

const CONSULTAS_PANEL = {
  libros: 'SELECT titulo, autor, genero, anio, ejemplares AS total, disponibles AS libres FROM libros ORDER BY titulo',
  socios: 'SELECT id, nombre FROM socios ORDER BY nombre',
  prestamos: `SELECT l.titulo, s.nombre AS socio, p.fecha, p.fecha_devolucion,
    CASE p.devuelto WHEN 1 THEN 'devuelto' ELSE 'pendiente' END AS estado
    FROM prestamos p JOIN libros l ON l.id = p.libro_id JOIN socios s ON s.id = p.socio_id
    ORDER BY p.id DESC`
};

function pintarPanel(destello) {
  panel.replaceChildren();
  if (tablaActiva === 'esquema') {
    const pre = document.createElement('pre');
    pre.textContent = ESQUEMA.trim();
    panel.appendChild(pre);
  } else {
    panel.appendChild(construirTabla(leer(CONSULTAS_PANEL[tablaActiva])));
  }
  if (destello) {
    panel.classList.remove('actualizado');
    void panel.offsetWidth;
    panel.classList.add('actualizado');
  }
}

function bajar() {
  mensajes.scrollTop = mensajes.scrollHeight;
}

function burbujaUsuario(texto) {
  const div = document.createElement('div');
  div.className = 'burbuja usuario';
  div.textContent = texto;
  mensajes.appendChild(div);
  bajar();
}

function burbujaBot(respuesta) {
  const div = document.createElement('div');
  div.className = `burbuja bot ${respuesta.tipo}`;
  const texto = document.createElement('div');
  texto.textContent = respuesta.mensaje;
  div.appendChild(texto);
  if (respuesta.tabla && respuesta.tabla.filas.length) {
    const contenedor = document.createElement('div');
    contenedor.className = 'tabla-resultado';
    contenedor.appendChild(construirTabla(respuesta.tabla));
    div.appendChild(contenedor);
  }
  if (respuesta.sentencias.length) {
    const detalle = document.createElement('details');
    detalle.className = 'sql';
    detalle.open = true;
    const resumen = document.createElement('summary');
    resumen.textContent = respuesta.sentencias.length > 1 ? 'SQL ejecutado (en una transacción)' : 'SQL ejecutado';
    const pre = document.createElement('pre');
    pre.textContent = respuesta.sentencias.map((s) => `${s};`).join('\n\n');
    detalle.append(resumen, pre);
    div.appendChild(detalle);
  }
  mensajes.appendChild(div);
  if (div.offsetHeight > mensajes.clientHeight - 24) {
    mensajes.scrollTop += div.getBoundingClientRect().top - mensajes.getBoundingClientRect().top - 10;
  } else {
    bajar();
  }
}

function enviar(texto) {
  const limpio = texto.trim();
  if (!limpio) return;
  burbujaUsuario(limpio);
  const espera = document.createElement('div');
  espera.className = 'burbuja bot escribiendo';
  espera.textContent = 'Escribiendo…';
  mensajes.appendChild(espera);
  bajar();
  setTimeout(() => {
    espera.remove();
    const respuesta = responder(db, limpio);
    if (respuesta.cambio) guardar();
    burbujaBot(respuesta);
    pintarPanel(respuesta.cambio);
  }, 350);
}

formulario.addEventListener('submit', (evento) => {
  evento.preventDefault();
  const texto = entrada.value;
  entrada.value = '';
  enviar(texto);
});

for (const texto of SUGERENCIAS) {
  const boton = document.createElement('button');
  boton.type = 'button';
  boton.textContent = texto;
  boton.addEventListener('click', () => enviar(texto));
  sugerencias.appendChild(boton);
}

pestanas.addEventListener('click', (evento) => {
  const boton = evento.target.closest('button');
  if (!boton) return;
  tablaActiva = boton.dataset.tabla;
  for (const b of pestanas.children) b.classList.toggle('activa', b === boton);
  pintarPanel(false);
});

document.getElementById('reiniciar').addEventListener('click', () => {
  localStorage.removeItem(CLAVE);
  db = prepararBase(crearBase(SQL));
  mensajes.replaceChildren();
  saludar();
  pintarPanel(true);
});

function saludar() {
  burbujaBot({
    tipo: 'aviso',
    mensaje: '¡Hola! Soy el bibliotecario virtual. Escribe una pregunta o una orden con tus propias palabras: consulto, presto, devuelvo, agrego o elimino libros sobre una base de datos SQL. Escribe «ayuda» para ver ejemplos.',
    sentencias: [],
    tabla: null
  });
}

saludar();
pintarPanel(false);
