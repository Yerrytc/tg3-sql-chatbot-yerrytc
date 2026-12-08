export const ESQUEMA = `
CREATE TABLE libros (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  titulo TEXT NOT NULL,
  autor TEXT NOT NULL,
  genero TEXT NOT NULL,
  anio INTEGER,
  ejemplares INTEGER NOT NULL DEFAULT 1,
  disponibles INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE socios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL UNIQUE
);
CREATE TABLE prestamos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  libro_id INTEGER NOT NULL REFERENCES libros(id),
  socio_id INTEGER NOT NULL REFERENCES socios(id),
  fecha TEXT NOT NULL,
  fecha_devolucion TEXT,
  devuelto INTEGER NOT NULL DEFAULT 0
);
`;

export const DATOS = `
INSERT INTO libros (titulo, autor, genero, anio, ejemplares, disponibles) VALUES
 ('Cien años de soledad', 'Gabriel García Márquez', 'novela', 1967, 3, 2),
 ('Crónica de una muerte anunciada', 'Gabriel García Márquez', 'novela', 1981, 2, 2),
 ('El Aleph', 'Jorge Luis Borges', 'cuento', 1949, 2, 1),
 ('Ficciones', 'Jorge Luis Borges', 'cuento', 1944, 2, 2),
 ('Rayuela', 'Julio Cortázar', 'novela', 1963, 2, 2),
 ('La ciudad y los perros', 'Mario Vargas Llosa', 'novela', 1963, 2, 1),
 ('Los ríos profundos', 'José María Arguedas', 'novela', 1958, 2, 2),
 ('Pedro Páramo', 'Juan Rulfo', 'novela', 1955, 3, 3),
 ('Don Quijote de la Mancha', 'Miguel de Cervantes', 'novela', 1605, 2, 2),
 ('La casa de los espíritus', 'Isabel Allende', 'novela', 1982, 2, 2),
 ('Trilce', 'César Vallejo', 'poesía', 1922, 1, 1),
 ('Veinte poemas de amor', 'Pablo Neruda', 'poesía', 1924, 2, 2),
 ('El principito', 'Antoine de Saint-Exupéry', 'fábula', 1943, 4, 4);
INSERT INTO socios (nombre) VALUES ('Ana Torres'), ('Luis Pérez'), ('Rosa Quispe');
INSERT INTO prestamos (libro_id, socio_id, fecha, fecha_devolucion, devuelto) VALUES
 (1, 1, date('now', '-9 day'), NULL, 0),
 (3, 2, date('now', '-5 day'), NULL, 0),
 (6, 3, date('now', '-3 day'), NULL, 0),
 (5, 1, date('now', '-20 day'), date('now', '-12 day'), 1),
 (8, 2, date('now', '-15 day'), date('now', '-8 day'), 1);
`;

export function crearBase(SQL) {
  const db = new SQL.Database();
  db.run(ESQUEMA);
  db.run(DATOS);
  return db;
}
