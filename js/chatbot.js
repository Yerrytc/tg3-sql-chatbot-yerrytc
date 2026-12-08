const NUMEROS = {
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5,
  seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10
};

const COMUNES = new Set([
  'libros', 'libro', 'poemas', 'novela', 'novelas', 'cuento', 'cuentos', 'autor',
  'ejemplares', 'prestamo', 'prestamos', 'socios', 'socio', 'titulos'
]);

const MAYUSCULA = '[A-ZÁÉÍÓÚÜÑ][\\p{L}\'-]*';
const PALABRA_NOMBRE = `${MAYUSCULA}(?:\\s+(?:de\\s+|del\\s+|la\\s+)?${MAYUSCULA}){0,3}`;
const FECHA_HOY = "date('now')";

export function plegar(texto) {
  const base = texto.normalize('NFC');
  let salida = '';
  for (let i = 0; i < base.length; i++) {
    salida += base[i].normalize('NFD')[0].toLowerCase();
  }
  return salida;
}

function limpiar(texto) {
  return plegar(texto).replace(/[¿?¡!,;:()"“”«»'‘’.]/g, ' ');
}

function escapar(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\\-]/g, '\\$&');
}

function plural(n, uno, varios) {
  return `${n} ${n === 1 ? uno : varios}`;
}

function numero(valor) {
  return /^\d+$/.test(valor) ? parseInt(valor, 10) : NUMEROS[valor];
}

function literal(valor) {
  if (valor === null || valor === undefined) return 'NULL';
  if (typeof valor === 'number') return String(valor);
  return `'${String(valor).replace(/'/g, "''")}'`;
}

function mostrarSql(sql, params = []) {
  let i = 0;
  return sql
    .replace(/\?/g, () => literal(params[i++]))
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/ (FROM|WHERE|GROUP BY|ORDER BY|LIMIT|VALUES|SET) /g, '\n$1 ')
    .replace(/ ((?:LEFT )?JOIN) /g, '\n  $1 ');
}

export function prepararBase(db) {
  db.create_function('sin_tildes', (valor) => (valor === null || valor === undefined ? null : plegar(String(valor))));
  return db;
}

function leer(db, sql, params = []) {
  const resultado = db.exec(sql, params);
  if (!resultado.length) return { columnas: [], filas: [] };
  return { columnas: resultado[0].columns, filas: resultado[0].values };
}

function ejecutar(db, sentencias) {
  db.run('BEGIN');
  try {
    for (const [sql, params] of sentencias) db.run(sql, params);
    db.run('COMMIT');
  } catch (error) {
    db.run('ROLLBACK');
    throw error;
  }
}

function contexto(db, texto) {
  const original = String(texto || '').normalize('NFC').trim();
  const libros = leer(db, 'SELECT id, titulo, autor, genero, anio, ejemplares, disponibles FROM libros').filas.map(
    ([id, titulo, autor, genero, anio, ejemplares, disponibles]) => ({ id, titulo, autor, genero, anio, ejemplares, disponibles })
  );
  const socios = leer(db, 'SELECT id, nombre FROM socios').filas.map(([id, nombre]) => ({ id, nombre }));
  return { db, original, f: limpiar(original), libros, socios };
}

function hallar(f, alias) {
  const patron = escapar(alias).replace(/\s+/g, '\\s+');
  const m = new RegExp(`(^|[^a-z0-9])(${patron})(?![a-z0-9])`).exec(f);
  if (!m) return null;
  const inicio = m.index + m[1].length;
  return { inicio, fin: inicio + m[2].length };
}

function aliasLibros(libros) {
  const frecuencia = {};
  for (const l of libros) {
    for (const p of new Set(limpiar(l.titulo).split(/\s+/))) frecuencia[p] = (frecuencia[p] || 0) + 1;
  }
  const lista = [];
  for (const l of libros) {
    const completo = limpiar(l.titulo).replace(/\s+/g, ' ').trim();
    const agregar = (alias) => {
      if (alias && alias.length >= 4) lista.push({ libro: l, alias });
    };
    agregar(completo);
    const sinArticulo = completo.replace(/^(el|la|los|las|un|una)\s+/, '');
    agregar(sinArticulo);
    const palabras = sinArticulo.split(' ');
    if (palabras.length >= 3) agregar(palabras.slice(0, 2).join(' '));
    for (const p of palabras) {
      if (p.length >= 6 && frecuencia[p] === 1 && !COMUNES.has(p)) agregar(p);
    }
  }
  return lista;
}

function mejorCoincidencia(f, candidatos) {
  let mejor = null;
  for (const c of candidatos) {
    const hit = hallar(f, c.alias);
    if (hit && (!mejor || hit.fin - hit.inicio > mejor.fin - mejor.inicio)) mejor = { ...c, ...hit };
  }
  return mejor;
}

function detectarLibro(c) {
  const hit = mejorCoincidencia(c.f, aliasLibros(c.libros));
  return hit ? { libro: hit.libro, inicio: hit.inicio, fin: hit.fin } : null;
}

function detectarSocio(c) {
  const candidatos = [];
  for (const s of c.socios) {
    const completo = limpiar(s.nombre).replace(/\s+/g, ' ').trim();
    candidatos.push({ socio: s, alias: completo });
    const primero = completo.split(' ')[0];
    if (primero.length >= 3) candidatos.push({ socio: s, alias: primero });
  }
  const hit = mejorCoincidencia(c.f, candidatos);
  return hit ? { socio: hit.socio, inicio: hit.inicio, fin: hit.fin } : null;
}

function detectarAutor(c) {
  const autores = [...new Set(c.libros.map((l) => l.autor))];
  const candidatos = [];
  for (const a of autores) {
    const completo = limpiar(a).replace(/\s+/g, ' ').trim();
    const partes = completo.split(' ');
    candidatos.push({ autor: a, alias: completo });
    if (partes.length >= 3) candidatos.push({ autor: a, alias: partes.slice(-2).join(' ') });
    const ultimo = partes[partes.length - 1];
    if (ultimo.length >= 4) candidatos.push({ autor: a, alias: ultimo });
  }
  const hit = mejorCoincidencia(c.f, candidatos);
  return hit ? hit.autor : null;
}

function detectarGenero(c) {
  const generos = [...new Set(c.libros.map((l) => l.genero))];
  const candidatos = [];
  for (const g of generos) {
    const base = limpiar(g).trim();
    candidatos.push({ genero: g, alias: base }, { genero: g, alias: `${base}s` }, { genero: g, alias: `${base}es` });
    if (base === 'poesia') candidatos.push({ genero: g, alias: 'poemas' }, { genero: g, alias: 'poemarios' });
  }
  const hit = mejorCoincidencia(c.f, candidatos);
  return hit ? hit.genero : null;
}

function nombreCapitalizado(texto) {
  const m = new RegExp(`(?<![\\p{L}])(?:a|para|al socio|a la socia|socio|socia)\\s+(${PALABRA_NOMBRE})`, 'u').exec(texto);
  return m ? m[1].trim() : null;
}

function citado(original) {
  const m = /[«“"]([^»”"]{2,})[»”"]/.exec(original);
  return m ? { texto: m[1].trim(), completo: m[0] } : null;
}

function sinTramo(original, hit) {
  return `${original.slice(0, hit.inicio)} ${original.slice(hit.fin)}`;
}

function resultado(tipo, mensaje, sentencias = [], tabla = null, cambio = false) {
  return { tipo, mensaje, sentencias, tabla, cambio };
}

function aviso(mensaje) {
  return resultado('aviso', mensaje);
}

function seleccionar(c, sql, params, mensaje) {
  const tabla = leer(c.db, sql, params);
  const texto = typeof mensaje === 'function'
    ? mensaje(tabla)
    : mensaje || (tabla.filas.length ? `Encontré ${tabla.filas.length} ${tabla.filas.length === 1 ? 'resultado' : 'resultados'}.` : 'No encontré resultados con esos datos.');
  return resultado('consulta', texto, [mostrarSql(sql, params)], tabla.filas.length ? tabla : { columnas: tabla.columnas, filas: [] });
}

function cambiar(c, sentencias, mensaje) {
  try {
    ejecutar(c.db, sentencias);
  } catch (error) {
    return resultado('error', `No pude ejecutar el cambio: ${error.message}`);
  }
  return resultado('cambio', mensaje, sentencias.map(([sql, params]) => mostrarSql(sql, params)), null, true);
}

function saludo(c) {
  if (/^(hola|buenas|buenos dias|buenas tardes|buenas noches|hey|buen dia)\b/.test(c.f) && c.f.split(/\s+/).length <= 4) {
    return aviso('¡Hola! Soy el bibliotecario virtual. Puedo consultar y modificar la base de datos de la biblioteca con frases normales. Escribe «ayuda» para ver ejemplos.');
  }
  return null;
}

function ayuda(c) {
  if (!/\b(ayuda|que puedes hacer|que sabes hacer|como funciona|comandos|ejemplos)\b/.test(c.f)) return null;
  return aviso([
    'Puedes escribirme cosas como:',
    '• ¿Cuántos libros hay?',
    '• Muestra los libros de Borges',
    '• ¿Cuántos ejemplares quedan de El Aleph?',
    '• Libros publicados después de 1960',
    '• Presta Rayuela a Ana Torres',
    '• Luis Pérez devuelve El Aleph',
    '• ¿Qué libros tiene Ana?',
    '• ¿Cuál es el libro más prestado?',
    '• Agrega el libro "Hamlet" de William Shakespeare con 3 ejemplares',
    '• Agrega 2 ejemplares de Pedro Páramo',
    '• Cambia el año de El Aleph a 1950',
    '• Elimina el libro "Hamlet"'
  ].join('\n'));
}

function devolver(c) {
  if (!/\b(devuelve|devuelvo|devolver|devolvio|devolvieron|devolucion|regresa|regreso|retorna)\b/.test(c.f)) return null;
  if (/\b(por devolver|sin devolver|faltan|deben|pendientes? de devolver)\b/.test(c.f)) return null;
  const hit = detectarLibro(c);
  const quien = detectarSocio(c);
  const cita = citado(c.original);
  if (!hit && cita) return aviso(`No encuentro «${cita.texto}» en el catálogo. Revisa el título.`);
  if (!hit) return aviso('¿Qué libro se devuelve? Por ejemplo: «Ana Torres devuelve Cien años de soledad».');
  const params = [hit.libro.id];
  let filtro = '';
  if (quien) {
    filtro = ' AND p.socio_id = ?';
    params.push(quien.socio.id);
  }
  const pendientes = leer(
    c.db,
    `SELECT p.id, s.nombre FROM prestamos p JOIN socios s ON s.id = p.socio_id WHERE p.libro_id = ? AND p.devuelto = 0${filtro} ORDER BY p.fecha, p.id`,
    params
  ).filas;
  if (!pendientes.length) {
    const de = quien ? ` de ${quien.socio.nombre}` : '';
    return aviso(`No hay un préstamo pendiente${de} para «${hit.libro.titulo}».`);
  }
  const [prestamoId, nombre] = pendientes[0];
  return cambiar(
    c,
    [
      [`UPDATE prestamos SET devuelto = 1, fecha_devolucion = ${FECHA_HOY} WHERE id = ?`, [prestamoId]],
      ['UPDATE libros SET disponibles = disponibles + 1 WHERE id = ?', [hit.libro.id]]
    ],
    `Listo, ${nombre} devolvió «${hit.libro.titulo}». Ahora hay ${plural(hit.libro.disponibles + 1, 'ejemplar disponible', 'ejemplares disponibles')}.`
  );
}

function prestar(c) {
  if (!/\b(presta|prestar|prestale|prestame|prestamelo|alquila|alquilar|prestamo de|prestamo para|nuevo prestamo)\b/.test(c.f)) return null;
  const hit = detectarLibro(c);
  const cita = citado(c.original);
  if (!hit && cita) return aviso(`No encuentro «${cita.texto}» en el catálogo. Revisa el título o agrégalo primero.`);
  if (!hit) return aviso('¿Qué libro quieres prestar? Por ejemplo: «Presta El Aleph a Ana Torres».');
  const conocido = detectarSocio(c);
  let nombre = conocido ? conocido.socio.nombre : null;
  if (!nombre) nombre = nombreCapitalizado(sinTramo(c.original, hit));
  if (!nombre) return aviso(`¿A quién le presto «${hit.libro.titulo}»? Por ejemplo: «Presta ${hit.libro.titulo} a Ana Torres».`);
  if (hit.libro.disponibles <= 0) {
    return aviso(`No quedan ejemplares disponibles de «${hit.libro.titulo}»: los ${hit.libro.ejemplares} están prestados.`);
  }
  const sentencias = [];
  if (!conocido) sentencias.push(['INSERT INTO socios (nombre) VALUES (?)', [nombre]]);
  sentencias.push(
    [
      `INSERT INTO prestamos (libro_id, socio_id, fecha) VALUES (?, (SELECT id FROM socios WHERE nombre = ?), ${FECHA_HOY})`,
      [hit.libro.id, nombre]
    ],
    ['UPDATE libros SET disponibles = disponibles - 1 WHERE id = ?', [hit.libro.id]]
  );
  const restantes = hit.libro.disponibles - 1;
  const nuevo = conocido ? '' : ` (socio nuevo registrado)`;
  return cambiar(
    c,
    sentencias,
    `Listo, presté «${hit.libro.titulo}» a ${nombre}${nuevo}. ${restantes === 0 ? 'Ya no quedan ejemplares disponibles.' : `Quedan ${plural(restantes, 'ejemplar disponible', 'ejemplares disponibles')}.`}`
  );
}

function eliminar(c) {
  if (!/\b(elimina|eliminar|borra|borrar|quita|quitar|retira|retirar)\b/.test(c.f)) return null;
  if (/\bprestamos?\b/.test(c.f) && /\bdevuelt/.test(c.f)) {
    const total = leer(c.db, 'SELECT COUNT(*) FROM prestamos WHERE devuelto = 1').filas[0][0];
    return cambiar(
      c,
      [['DELETE FROM prestamos WHERE devuelto = 1', []]],
      `Listo, eliminé ${plural(total, 'préstamo devuelto', 'préstamos devueltos')} del historial.`
    );
  }
  const hit = detectarLibro(c);
  if (hit) {
    const pendientes = leer(c.db, 'SELECT COUNT(*) FROM prestamos WHERE libro_id = ? AND devuelto = 0', [hit.libro.id]).filas[0][0];
    if (pendientes > 0) {
      return aviso(`No puedo eliminar «${hit.libro.titulo}» porque tiene ${plural(pendientes, 'préstamo pendiente', 'préstamos pendientes')}. Primero se debe devolver.`);
    }
    return cambiar(
      c,
      [
        ['DELETE FROM prestamos WHERE libro_id = ?', [hit.libro.id]],
        ['DELETE FROM libros WHERE id = ?', [hit.libro.id]]
      ],
      `Listo, eliminé el libro «${hit.libro.titulo}» del catálogo.`
    );
  }
  const quien = detectarSocio(c);
  if (quien && /\b(socio|socia|lector|lectora)\b/.test(c.f)) {
    const pendientes = leer(c.db, 'SELECT COUNT(*) FROM prestamos WHERE socio_id = ? AND devuelto = 0', [quien.socio.id]).filas[0][0];
    if (pendientes > 0) {
      return aviso(`No puedo eliminar a ${quien.socio.nombre} porque aún tiene ${plural(pendientes, 'libro', 'libros')} sin devolver.`);
    }
    return cambiar(
      c,
      [
        ['DELETE FROM prestamos WHERE socio_id = ?', [quien.socio.id]],
        ['DELETE FROM socios WHERE id = ?', [quien.socio.id]]
      ],
      `Listo, eliminé al socio ${quien.socio.nombre}.`
    );
  }
  return aviso('¿Qué quieres eliminar? Por ejemplo: «Elimina el libro "Hamlet"» o «Elimina los préstamos devueltos».');
}

const CAMPOS = [
  { patron: /\b(anio|ano|publicacion)\b/, columna: 'anio', nombre: 'año', numerico: true },
  { patron: /\bgenero\b/, columna: 'genero', nombre: 'género' },
  { patron: /\bautor(a)?\b/, columna: 'autor', nombre: 'autor' },
  { patron: /\btitulo\b/, columna: 'titulo', nombre: 'título' },
  { patron: /\b(ejemplares|copias|unidades)\b/, columna: 'ejemplares', nombre: 'número de ejemplares', numerico: true }
];

function actualizar(c) {
  if (!/\b(cambia|cambiar|actualiza|actualizar|modifica|modificar|corrige|corregir)\b/.test(c.f)) return null;
  const hit = detectarLibro(c);
  const campo = CAMPOS.find((x) => x.patron.test(c.f));
  if (!hit || !campo) {
    return aviso('Dime qué dato cambiar y de qué libro. Por ejemplo: «Cambia el año de El Aleph a 1950».');
  }
  const cola = c.original.slice(hit.fin);
  const m = /^\s*(?:a|por|en|=)\s+(.+?)\s*$/i.exec(cola) || /(?:\ba|\bpor)\s+(.+?)\s*$/i.exec(c.original.slice(hit.fin));
  if (!m) return aviso(`¿Cuál es el nuevo valor para el ${campo.nombre} de «${hit.libro.titulo}»?`);
  let valor = m[1].replace(/^[«“"]|[»”"]$/g, '').trim();
  if (campo.numerico) {
    const n = parseInt(valor, 10);
    if (Number.isNaN(n) || n < 0) return aviso(`El ${campo.nombre} debe ser un número.`);
    if (campo.columna === 'ejemplares') {
      const prestados = leer(c.db, 'SELECT COUNT(*) FROM prestamos WHERE libro_id = ? AND devuelto = 0', [hit.libro.id]).filas[0][0];
      if (n < prestados) {
        return aviso(`No puedo dejar ${plural(n, 'ejemplar', 'ejemplares')} porque ${plural(prestados, 'está prestado', 'están prestados')} ahora.`);
      }
      return cambiar(
        c,
        [['UPDATE libros SET ejemplares = ?, disponibles = ? WHERE id = ?', [n, n - prestados, hit.libro.id]]],
        `Listo, «${hit.libro.titulo}» ahora tiene ${plural(n, 'ejemplar', 'ejemplares')} (${n - prestados} disponibles).`
      );
    }
    return cambiar(
      c,
      [[`UPDATE libros SET ${campo.columna} = ? WHERE id = ?`, [n, hit.libro.id]]],
      `Listo, el ${campo.nombre} de «${hit.libro.titulo}» ahora es ${n}.`
    );
  }
  if (campo.columna === 'genero') valor = valor.toLowerCase();
  return cambiar(
    c,
    [[`UPDATE libros SET ${campo.columna} = ? WHERE id = ?`, [valor, hit.libro.id]]],
    `Listo, el ${campo.nombre} de «${hit.libro.titulo}» ahora es ${valor}.`
  );
}

const GENEROS_CONOCIDOS = {
  novela: 'novela', cuento: 'cuento', poesia: 'poesía', ensayo: 'ensayo', teatro: 'teatro',
  fabula: 'fábula', biografia: 'biografía', historia: 'historia', ciencia: 'ciencia',
  terror: 'terror', fantasia: 'fantasía', misterio: 'misterio'
};

function agregar(c) {
  if (!/\b(agrega|agregar|agregale|anade|anadir|suma|sumar|registra|registrar|inserta|insertar|incorpora|incorporar|crea|crear|nuevo|nueva)\b/.test(c.f)) return null;
  const hit = detectarLibro(c);
  const cita = citado(c.original);
  const palabrasCantidad = /\b(\d{1,3}|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s+(?:ejemplares|ejemplar|copias|copia|unidades|unidad)\b/.exec(c.f);
  if (hit) {
    const pideCopias = palabrasCantidad || /\b(ejemplares|ejemplar|copias|copia|unidades|unidad)\b/.test(c.f);
    if (!pideCopias) {
      return aviso(`«${hit.libro.titulo}» ya está en el catálogo. Si quieres más copias di, por ejemplo: «Agrega 2 ejemplares de ${hit.libro.titulo}».`);
    }
    let n = palabrasCantidad ? numero(palabrasCantidad[1]) : null;
    if (n === null) {
      const suelto = /\b(\d{1,3})\b/.exec(c.f);
      n = suelto ? parseInt(suelto[1], 10) : 1;
    }
    if (!n) return aviso('La cantidad de ejemplares debe ser mayor que cero.');
    return cambiar(
      c,
      [['UPDATE libros SET ejemplares = ejemplares + ?, disponibles = disponibles + ? WHERE id = ?', [n, n, hit.libro.id]]],
      `Listo, agregué ${plural(n, 'ejemplar', 'ejemplares')} de «${hit.libro.titulo}». Ahora hay ${hit.libro.ejemplares + n} en total.`
    );
  }
  if (/\b(socio|socia|lector|lectora)\b/.test(c.f) && !cita) {
    const nombre = nombreCapitalizado(c.original.replace(/^\S+\s+/, 'a '));
    const limpio = nombre || (/(?:socio|socia|lector|lectora)\s+(.+)$/i.exec(c.original) || [])[1];
    if (!limpio) return aviso('¿Cómo se llama el socio? Por ejemplo: «Agrega al socio Pedro Ramos».');
    const existe = c.socios.some((s) => plegar(s.nombre) === plegar(limpio.trim()));
    if (existe) return aviso(`${limpio.trim()} ya es socio de la biblioteca.`);
    return cambiar(c, [['INSERT INTO socios (nombre) VALUES (?)', [limpio.trim()]]], `Listo, registré a ${limpio.trim()} como socio.`);
  }
  if (!cita) {
    return aviso('Para agregar un libro nuevo escribe el título entre comillas. Por ejemplo: «Agrega el libro "Hamlet" de William Shakespeare con 3 ejemplares».');
  }
  const resto = c.original.replace(cita.completo, ' ');
  const restoPlegado = limpiar(resto);
  const autorMatch = new RegExp(`(?<![\\p{L}])(?:de|del|escrito por|autor|autora)\\s+(${PALABRA_NOMBRE})`, 'u').exec(resto);
  const autor = autorMatch ? autorMatch[1].trim() : 'Autor desconocido';
  const cantidadMatch = /\b(\d{1,3}|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s+(?:ejemplares|ejemplar|copias|copia|unidades|unidad)\b/.exec(restoPlegado);
  const ejemplares = cantidadMatch ? numero(cantidadMatch[1]) : 1;
  if (!ejemplares) return aviso('La cantidad de ejemplares debe ser mayor que cero.');
  const anioMatch = /\b(1[0-9]{3}|20[0-9]{2})\b/.exec(restoPlegado);
  const anio = anioMatch ? parseInt(anioMatch[1], 10) : null;
  let genero = 'general';
  const explicito = /g[eé]nero\s+(\p{L}+)/iu.exec(resto);
  if (explicito) genero = explicito[1].toLowerCase();
  else {
    const clave = Object.keys(GENEROS_CONOCIDOS).find((g) => new RegExp(`\\b${g}s?\\b`).test(restoPlegado));
    if (clave) genero = GENEROS_CONOCIDOS[clave];
  }
  return cambiar(
    c,
    [
      [
        'INSERT INTO libros (titulo, autor, genero, anio, ejemplares, disponibles) VALUES (?, ?, ?, ?, ?, ?)',
        [cita.texto, autor, genero, anio, ejemplares, ejemplares]
      ]
    ],
    `Listo, agregué «${cita.texto}» de ${autor} con ${plural(ejemplares, 'ejemplar', 'ejemplares')}.`
  );
}

const COLUMNAS_LIBRO = 'titulo, autor, genero, anio, ejemplares AS total, disponibles AS libres';
const SELECT_PRESTAMOS = `SELECT p.id, l.titulo, s.nombre AS socio, p.fecha, p.fecha_devolucion,
  CASE p.devuelto WHEN 1 THEN 'devuelto' ELSE 'pendiente' END AS estado
  FROM prestamos p JOIN libros l ON l.id = p.libro_id JOIN socios s ON s.id = p.socio_id`;

function filtros(c) {
  const donde = [];
  const params = [];
  const autor = detectarAutor(c);
  if (autor) {
    donde.push('autor = ?');
    params.push(autor);
  } else {
    const m = new RegExp(`(?<![\\p{L}])(?:de|del|escritos por|autor|autora)\\s+(${PALABRA_NOMBRE})`, 'u').exec(c.original);
    const detectado = m ? m[1].trim() : null;
    const esTitulo = detectado && c.libros.some((l) => limpiar(l.titulo).includes(limpiar(detectado)));
    if (detectado && !esTitulo && !/^(Mexico|Peru|Chile|Argentina|Colombia)$/.test(detectado)) {
      donde.push('sin_tildes(autor) LIKE ?');
      params.push(`%${plegar(detectado)}%`);
    }
  }
  const genero = detectarGenero(c);
  if (genero) {
    donde.push('genero = ?');
    params.push(genero);
  }
  let m;
  if ((m = /\b(?:entre|de)\s+(\d{4})\s+(?:y|a|hasta)\s+(\d{4})\b/.exec(c.f))) {
    donde.push('anio BETWEEN ? AND ?');
    params.push(parseInt(m[1], 10), parseInt(m[2], 10));
  } else if ((m = /\b(?:despues de|posteriores? a|posterior a|mayores? a|mas nuevos que)\s+(?:el\s+)?(?:ano\s+)?(\d{4})\b/.exec(c.f))) {
    donde.push('anio > ?');
    params.push(parseInt(m[1], 10));
  } else if ((m = /\b(?:desde|a partir de)\s+(?:el\s+)?(?:ano\s+)?(\d{4})\b/.exec(c.f))) {
    donde.push('anio >= ?');
    params.push(parseInt(m[1], 10));
  } else if ((m = /\b(?:antes de|anteriores? a|anterior a|previos? a|menores? a)\s+(?:el\s+)?(?:ano\s+)?(\d{4})\b/.exec(c.f))) {
    donde.push('anio < ?');
    params.push(parseInt(m[1], 10));
  } else if ((m = /\b(?:hasta)\s+(?:el\s+)?(?:ano\s+)?(\d{4})\b/.exec(c.f))) {
    donde.push('anio <= ?');
    params.push(parseInt(m[1], 10));
  } else if ((m = /\b(?:publicados?\s+en|del\s+ano|en\s+el\s+ano|en)\s+(\d{4})\b/.exec(c.f))) {
    donde.push('anio = ?');
    params.push(parseInt(m[1], 10));
  }
  if (/\b(agotados?|sin ejemplares|sin stock|sin disponibilidad|no hay ejemplares)\b/.test(c.f)) donde.push('disponibles = 0');
  else if (/\bdisponibles?\b/.test(c.f)) donde.push('disponibles > 0');
  return { donde, params, clausula: donde.length ? ` WHERE ${donde.join(' AND ')}` : '' };
}

function orden(c) {
  if (/\bpor (anio|ano|fecha)\b|\bmas antiguos primero\b/.test(c.f)) return 'anio, titulo';
  if (/\bpor autor\b/.test(c.f)) return 'autor, titulo';
  return 'titulo';
}

function consultar(c) {
  const f = c.f;
  const hit = detectarLibro(c);
  const quien = detectarSocio(c);

  if (/\b(mas prestado|mas prestados|mas popular|mas populares|mas solicitado|mas solicitados|ranking)\b/.test(f)) {
    const uno = /\b(el|cual es)\b.*\b(libro|titulo)\b.*\bmas (prestado|popular|solicitado)\b/.test(f) && !/\bmas prestados\b/.test(f);
    return seleccionar(
      c,
      `SELECT l.titulo, COUNT(p.id) AS veces_prestado FROM libros l JOIN prestamos p ON p.libro_id = l.id GROUP BY l.id ORDER BY veces_prestado DESC, l.titulo LIMIT ${uno ? 1 : 5}`,
      [],
      (t) => (t.filas.length
        ? uno
          ? `El libro más prestado es «${t.filas[0][0]}» con ${plural(t.filas[0][1], 'préstamo', 'préstamos')}.`
          : 'Estos son los libros más prestados.'
        : 'Todavía no hay préstamos registrados.')
    );
  }

  if (/\bquien(es)?\b.*\b(tiene|tienen|lleva|llevo|presto|prestado|lo tiene)\b/.test(f) && hit) {
    return seleccionar(
      c,
      `SELECT s.nombre AS socio, p.fecha FROM prestamos p JOIN socios s ON s.id = p.socio_id WHERE p.libro_id = ? AND p.devuelto = 0 ORDER BY p.fecha`,
      [hit.libro.id],
      (t) => (t.filas.length
        ? `«${hit.libro.titulo}» lo tiene ${t.filas.map((x) => x[0]).join(' y ')}.`
        : `Nadie tiene «${hit.libro.titulo}» en este momento.`)
    );
  }

  if (/\b(antiguo|viejo|reciente|nuevo)\b/.test(f) && /\blibro\b/.test(f) && /\b(mas)\b/.test(f) && /\b(cual|que)\b/.test(f)) {
    const antiguo = /\b(antiguo|viejo)\b/.test(f);
    return seleccionar(
      c,
      `SELECT ${COLUMNAS_LIBRO} FROM libros WHERE anio IS NOT NULL ORDER BY anio ${antiguo ? 'ASC' : 'DESC'} LIMIT 1`,
      [],
      (t) => `El libro más ${antiguo ? 'antiguo' : 'reciente'} es «${t.filas[0][0]}» (${t.filas[0][3]}).`
    );
  }

  const preguntaCantidad = /\b(cuantos|cuantas|total de|numero de|cantidad de)\b/.test(f);

  if (preguntaCantidad && /\bsocios?\b|\blectores\b/.test(f)) {
    return seleccionar(c, 'SELECT COUNT(*) AS socios FROM socios', [], (t) => `La biblioteca tiene ${plural(t.filas[0][0], 'socio', 'socios')}.`);
  }

  if (preguntaCantidad && /\b(prestamos|prestados)\b/.test(f)) {
    if (quien) {
      return seleccionar(
        c,
        'SELECT COUNT(*) AS prestamos_pendientes FROM prestamos WHERE socio_id = ? AND devuelto = 0',
        [quien.socio.id],
        (t) => `${quien.socio.nombre} tiene ${plural(t.filas[0][0], 'libro prestado', 'libros prestados')} ahora.`
      );
    }
    const todos = /\b(historial|registrados|en total|todos)\b/.test(f);
    return seleccionar(
      c,
      todos ? 'SELECT COUNT(*) AS prestamos FROM prestamos' : 'SELECT COUNT(*) AS prestamos_pendientes FROM prestamos WHERE devuelto = 0',
      [],
      (t) => (todos
        ? `Hay ${plural(t.filas[0][0], 'préstamo registrado', 'préstamos registrados')} en total.`
        : `Hay ${plural(t.filas[0][0], 'préstamo pendiente', 'préstamos pendientes')} de devolución.`)
    );
  }

  const disponibilidad = /\b(ejemplares|ejemplar|copias|copia|quedan|queda|hay|disponible|disponibles|unidades|stock|tiene)\b/.test(f);
  if (hit && disponibilidad && !/\b(presta|prestar)\b/.test(f)) {
    return seleccionar(
      c,
      'SELECT titulo, ejemplares, disponibles FROM libros WHERE id = ?',
      [hit.libro.id],
      (t) => {
        const [titulo, total, libres] = t.filas[0];
        return libres > 0
          ? `Sí. De «${titulo}» ${libres === 1 ? 'queda' : 'quedan'} ${plural(libres, 'ejemplar disponible', 'ejemplares disponibles')} de ${total} en total.`
          : `No quedan ejemplares disponibles de «${titulo}»: los ${total} están prestados.`;
      }
    );
  }

  const esPrestamosPendientes = /\b(prestamos|libros|ejemplares)\b.*\b(pendientes?|sin devolver|por devolver|prestados|vigentes?|activos?)\b/.test(f)
    || /\b(pendientes?|vigentes?|activos?)\b.*\bprestamos\b/.test(f)
    || /\bque libros (tiene|tienen|lleva|llevan|se llevo|debe|deben)\b/.test(f)
    || /\bprestamos pendientes\b/.test(f)
    || /\bfaltan\b.*\bdevolver\b/.test(f);
  if (quien && /\b(prestamos|libros|tiene|lleva|llevo|historial|debe)\b/.test(f)) {
    const historial = /\b(historial|todos|alguna vez|devueltos|ha prestado)\b/.test(f);
    return seleccionar(
      c,
      `${SELECT_PRESTAMOS} WHERE p.socio_id = ?${historial ? '' : ' AND p.devuelto = 0'} ORDER BY p.fecha DESC, p.id DESC`,
      [quien.socio.id],
      (t) => (t.filas.length
        ? `${quien.socio.nombre} ${historial ? 'tiene' : 'tiene ahora'} ${plural(t.filas.length, 'préstamo', 'préstamos')}${historial ? ' en su historial' : ' sin devolver'}.`
        : `${quien.socio.nombre} no tiene libros prestados ahora.`)
    );
  }
  if (esPrestamosPendientes) {
    return seleccionar(
      c,
      `${SELECT_PRESTAMOS} WHERE p.devuelto = 0 ORDER BY p.fecha, p.id`,
      [],
      (t) => (t.filas.length ? `Hay ${plural(t.filas.length, 'libro prestado', 'libros prestados')} pendientes de devolución.` : 'No hay libros pendientes de devolución.')
    );
  }
  if (/\b(historial|prestamos)\b/.test(f)) {
    return seleccionar(
      c,
      `${SELECT_PRESTAMOS} ORDER BY p.fecha DESC, p.id DESC`,
      [],
      (t) => `Estos son los ${plural(t.filas.length, 'préstamo registrado', 'préstamos registrados')}.`
    );
  }

  if (/\b(socios|lectores|miembros|usuarios)\b/.test(f)) {
    return seleccionar(
      c,
      'SELECT s.nombre, COUNT(p.id) AS prestamos, COALESCE(SUM(1 - p.devuelto), 0) AS pendientes FROM socios s LEFT JOIN prestamos p ON p.socio_id = s.id GROUP BY s.id ORDER BY s.nombre',
      [],
      (t) => `Hay ${plural(t.filas.length, 'socio registrado', 'socios registrados')}.`
    );
  }

  const fil = filtros(c);
  const hayFiltro = fil.donde.length > 0;
  const menciona = /\b(libros|libro|obras|titulos|novelas|cuentos|poesia|poemas|catalogo|ejemplares)\b/.test(f);

  if (preguntaCantidad) {
    if (/\b(ejemplares|copias|unidades)\b/.test(f)) {
      return seleccionar(
        c,
        `SELECT SUM(ejemplares) AS ejemplares, SUM(disponibles) AS disponibles FROM libros${fil.clausula}`,
        fil.params,
        (t) => `Hay ${plural(t.filas[0][0] || 0, 'ejemplar', 'ejemplares')} en total y ${t.filas[0][1] || 0} disponibles.`
      );
    }
    if (menciona || hayFiltro) {
      return seleccionar(
        c,
        `SELECT COUNT(*) AS libros FROM libros${fil.clausula}`,
        fil.params,
        (t) => `Hay ${plural(t.filas[0][0], 'libro', 'libros')}${hayFiltro ? ' con ese criterio' : ' en el catálogo'}.`
      );
    }
  }

  if (/\b(agotados?|sin ejemplares|sin stock)\b/.test(f) || menciona || hayFiltro || /\b(muestra|mostrar|lista|listar|ver|dame|ensename|que hay|todo|catalogo)\b/.test(f)) {
    return seleccionar(
      c,
      `SELECT ${COLUMNAS_LIBRO} FROM libros${fil.clausula} ORDER BY ${orden(c)}`,
      fil.params,
      (t) => (t.filas.length ? `Encontré ${plural(t.filas.length, 'libro', 'libros')}.` : 'No encontré libros con ese criterio.')
    );
  }

  if (hit) {
    return seleccionar(c, `SELECT ${COLUMNAS_LIBRO} FROM libros WHERE id = ?`, [hit.libro.id], `Estos son los datos de «${hit.libro.titulo}».`);
  }

  const buscar = /\b(busca|buscar|buscame|encuentra)\s+(.+)$/i.exec(c.original);
  if (buscar) {
    const termino = buscar[2].replace(/[«»“”"]/g, '').replace(/^(el|la|los|las|un|una)\s+/i, '').trim();
    return seleccionar(
      c,
      `SELECT ${COLUMNAS_LIBRO} FROM libros WHERE sin_tildes(titulo) LIKE ? OR sin_tildes(autor) LIKE ? ORDER BY titulo`,
      [`%${plegar(termino)}%`, `%${plegar(termino)}%`],
      (t) => (t.filas.length ? `Encontré ${plural(t.filas.length, 'libro', 'libros')} para «${termino}».` : `No encontré nada para «${termino}».`)
    );
  }

  return null;
}

function noEntendido() {
  return aviso('No entendí esa frase. Prueba con «¿Cuántos libros hay?», «Presta Rayuela a Ana» o escribe «ayuda» para ver más ejemplos.');
}

export function responder(db, texto) {
  const c = contexto(db, texto);
  if (!c.original) return aviso('Escribe una pregunta o una orden.');
  const pasos = [saludo, ayuda, devolver, prestar, eliminar, actualizar, agregar, consultar];
  for (const paso of pasos) {
    const respuesta = paso(c);
    if (respuesta) return respuesta;
  }
  return noEntendido();
}

export const SUGERENCIAS = [
  '¿Cuántos libros hay?',
  'Muestra los libros de Borges',
  '¿Cuántos ejemplares quedan de El Aleph?',
  'Presta Rayuela a Ana Torres',
  '¿Qué libros tiene Ana?',
  'Libros publicados después de 1960'
];
