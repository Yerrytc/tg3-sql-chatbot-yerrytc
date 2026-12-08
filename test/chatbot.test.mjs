import test from 'node:test';
import assert from 'node:assert/strict';
import initSqlJs from 'sql.js';
import { crearBase } from '../js/datos.js';
import { prepararBase, responder } from '../js/chatbot.js';

const SQL = await initSqlJs();

function nueva() {
  return prepararBase(crearBase(SQL));
}

function valor(db, sql) {
  return db.exec(sql)[0].values[0][0];
}

test('cuenta los libros del catalogo', () => {
  const db = nueva();
  const r = responder(db, '¿Cuántos libros hay?');
  assert.equal(r.tipo, 'consulta');
  assert.equal(r.tabla.filas[0][0], 13);
});

test('lista los libros de un autor sin importar tildes', () => {
  const db = nueva();
  const r = responder(db, 'Muestra los libros de Borges');
  assert.equal(r.tabla.filas.length, 2);
  const r2 = responder(db, 'libros de garcia marquez');
  assert.equal(r2.tabla.filas.length, 2);
});

test('filtra por genero', () => {
  const db = nueva();
  assert.equal(responder(db, 'Muestra las novelas').tabla.filas.length, 8);
  assert.equal(responder(db, 'dame los cuentos').tabla.filas.length, 2);
  assert.equal(responder(db, 'libros de poesía').tabla.filas.length, 2);
});

test('filtra por año', () => {
  const db = nueva();
  assert.equal(responder(db, 'Libros publicados después de 1960').tabla.filas.length, 5);
  assert.equal(responder(db, 'libros antes de 1930').tabla.filas.length, 3);
  assert.equal(responder(db, 'libros entre 1940 y 1950').tabla.filas.length, 3);
  assert.equal(responder(db, 'libros publicados en 1963').tabla.filas.length, 2);
});

test('informa los ejemplares disponibles de un libro', () => {
  const db = nueva();
  const r = responder(db, '¿Cuántos ejemplares quedan de El Aleph?');
  assert.deepEqual(r.tabla.filas[0], ['El Aleph', 2, 1]);
  assert.match(r.mensaje, /queda 1 ejemplar disponible/);
});

test('acepta nombres parciales de libros', () => {
  const db = nueva();
  const r = responder(db, '¿Hay ejemplares de Cien años?');
  assert.equal(r.tabla.filas[0][0], 'Cien años de soledad');
  const q = responder(db, 'cuantas copias de quijote hay');
  assert.equal(q.tabla.filas[0][0], 'Don Quijote de la Mancha');
});

test('presta un libro a un socio existente', () => {
  const db = nueva();
  const r = responder(db, 'Presta Rayuela a Ana Torres');
  assert.equal(r.tipo, 'cambio');
  assert.equal(r.cambio, true);
  assert.equal(valor(db, "SELECT disponibles FROM libros WHERE titulo = 'Rayuela'"), 1);
  assert.equal(valor(db, 'SELECT COUNT(*) FROM prestamos WHERE devuelto = 0'), 4);
  assert.equal(r.sentencias.length, 2);
});

test('presta a un socio nuevo y lo registra', () => {
  const db = nueva();
  const r = responder(db, 'Préstale Pedro Páramo a Carlos Medina');
  assert.equal(r.tipo, 'cambio');
  assert.equal(valor(db, "SELECT COUNT(*) FROM socios WHERE nombre = 'Carlos Medina'"), 1);
  assert.equal(r.sentencias.length, 3);
});

test('no presta si no hay ejemplares', () => {
  const db = nueva();
  responder(db, 'Presta Trilce a Ana');
  const r = responder(db, 'Presta Trilce a Luis');
  assert.equal(r.tipo, 'aviso');
  assert.equal(valor(db, "SELECT disponibles FROM libros WHERE titulo = 'Trilce'"), 0);
  assert.equal(valor(db, 'SELECT COUNT(*) FROM prestamos WHERE devuelto = 0'), 4);
});

test('registra la devolucion de un libro', () => {
  const db = nueva();
  const r = responder(db, 'Luis Pérez devuelve El Aleph');
  assert.equal(r.tipo, 'cambio');
  assert.equal(valor(db, "SELECT disponibles FROM libros WHERE titulo = 'El Aleph'"), 2);
  assert.equal(valor(db, 'SELECT COUNT(*) FROM prestamos WHERE devuelto = 0'), 2);
  const otra = responder(db, 'Luis Pérez devuelve El Aleph');
  assert.equal(otra.tipo, 'aviso');
});

test('lista los libros que tiene un socio', () => {
  const db = nueva();
  const r = responder(db, '¿Qué libros tiene Ana?');
  assert.equal(r.tabla.filas.length, 1);
  assert.equal(r.tabla.filas[0][1], 'Cien años de soledad');
  const h = responder(db, 'historial de Ana');
  assert.equal(h.tabla.filas.length, 2);
});

test('lista los prestamos pendientes y responde quien tiene un libro', () => {
  const db = nueva();
  assert.equal(responder(db, 'Muestra los préstamos pendientes').tabla.filas.length, 3);
  const q = responder(db, '¿Quién tiene El Aleph?');
  assert.match(q.mensaje, /Luis Pérez/);
});

test('calcula el libro mas prestado', () => {
  const db = nueva();
  const r = responder(db, '¿Cuál es el libro más prestado?');
  assert.equal(r.tabla.filas.length, 1);
  assert.equal(r.tabla.filas[0][1], 1);
  assert.equal(responder(db, 'ranking de libros más prestados').tabla.filas.length, 5);
});

test('agrega ejemplares a un libro existente', () => {
  const db = nueva();
  const r = responder(db, 'Agrega 5 ejemplares de El Aleph');
  assert.equal(r.tipo, 'cambio');
  assert.equal(valor(db, "SELECT ejemplares FROM libros WHERE titulo = 'El Aleph'"), 7);
  assert.equal(valor(db, "SELECT disponibles FROM libros WHERE titulo = 'El Aleph'"), 6);
});

test('agrega un libro nuevo con sus datos', () => {
  const db = nueva();
  const r = responder(db, 'Agrega el libro "Hamlet" de William Shakespeare, género teatro, año 1603, con 3 ejemplares');
  assert.equal(r.tipo, 'cambio');
  const fila = db.exec("SELECT titulo, autor, genero, anio, ejemplares, disponibles FROM libros WHERE titulo = 'Hamlet'")[0].values[0];
  assert.deepEqual(fila, ['Hamlet', 'William Shakespeare', 'teatro', 1603, 3, 3]);
  assert.equal(valor(db, 'SELECT COUNT(*) FROM libros'), 14);
});

test('pide comillas cuando falta el titulo del libro nuevo', () => {
  const db = nueva();
  const r = responder(db, 'Agrega el libro Hamlet');
  assert.equal(r.tipo, 'aviso');
  assert.equal(valor(db, 'SELECT COUNT(*) FROM libros'), 13);
});

test('cambia datos de un libro', () => {
  const db = nueva();
  responder(db, 'Cambia el año de El Aleph a 1950');
  assert.equal(valor(db, "SELECT anio FROM libros WHERE titulo = 'El Aleph'"), 1950);
  responder(db, 'Cambia el autor de Rayuela a Julio Cortazar');
  assert.equal(valor(db, "SELECT autor FROM libros WHERE titulo = 'Rayuela'"), 'Julio Cortazar');
  const r = responder(db, 'Cambia el número de ejemplares de El Aleph a 0');
  assert.equal(r.tipo, 'aviso');
  responder(db, 'Cambia los ejemplares de El Aleph a 5');
  assert.deepEqual(db.exec("SELECT ejemplares, disponibles FROM libros WHERE titulo = 'El Aleph'")[0].values[0], [5, 4]);
});

test('elimina un libro sin prestamos pendientes', () => {
  const db = nueva();
  const r = responder(db, 'Elimina el libro Ficciones');
  assert.equal(r.tipo, 'cambio');
  assert.equal(valor(db, 'SELECT COUNT(*) FROM libros'), 12);
  const bloqueado = responder(db, 'Elimina el libro El Aleph');
  assert.equal(bloqueado.tipo, 'aviso');
  assert.equal(valor(db, 'SELECT COUNT(*) FROM libros'), 12);
});

test('elimina los prestamos devueltos', () => {
  const db = nueva();
  responder(db, 'Elimina los préstamos devueltos');
  assert.equal(valor(db, 'SELECT COUNT(*) FROM prestamos'), 3);
});

test('busca por texto libre y lista socios', () => {
  const db = nueva();
  assert.equal(responder(db, 'busca Neruda').tabla.filas.length, 1);
  assert.equal(responder(db, 'Lista los socios').tabla.filas.length, 3);
  assert.match(responder(db, '¿Cuántos socios hay?').mensaje, /3 socios/);
});

test('muestra la ayuda y reconoce saludos', () => {
  const db = nueva();
  assert.equal(responder(db, 'hola').tipo, 'aviso');
  assert.match(responder(db, 'ayuda').mensaje, /Puedes escribirme/);
  assert.match(responder(db, 'asdf qwer').mensaje, /No entendí/);
});

test('cada cambio muestra el SQL ejecutado', () => {
  const db = nueva();
  const r = responder(db, 'Presta Rayuela a Ana Torres');
  assert.match(r.sentencias[0], /INSERT INTO prestamos/);
  assert.match(r.sentencias[1], /UPDATE libros\nSET disponibles = disponibles - 1/);
});

test('los cambios sobreviven a exportar y reabrir la base', () => {
  const db = nueva();
  responder(db, 'Presta Rayuela a Ana Torres');
  const copia = prepararBase(new SQL.Database(db.export()));
  assert.equal(valor(copia, "SELECT disponibles FROM libros WHERE titulo = 'Rayuela'"), 1);
  prepararBase(db);
  assert.equal(responder(copia, 'busca garcia').tabla.filas.length, 2);
  assert.equal(responder(db, 'busca borges').tabla.filas.length, 2);
});

test('avisa cuando el libro citado no existe', () => {
  const db = nueva();
  const r = responder(db, 'Presta "Hamlet" a Pedro');
  assert.equal(r.tipo, 'aviso');
  assert.match(r.mensaje, /No encuentro «Hamlet»/);
});
