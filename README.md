# Biblioteca en conversación: SQL Chatbot App

Nombre: Yerry Maycol Tarqui Collatupa

Curso: Base de Datos II (SI783), Universidad Privada de Tacna. Actividad Grupal 01-U3: SQL Chatbot App development.

## Descripción

Aplicación web de una biblioteca que se maneja conversando. El usuario escribe frases normales en español, como "¿Cuántos ejemplares quedan de El Aleph?" o "Presta Rayuela a Ana Torres", y el chatbot las convierte en sentencias SQL que ejecuta sobre una base de datos SQLite real. Cada respuesta muestra el resultado y el SQL que se ejecutó.

El chatbot interpreta el lenguaje natural con reglas (expresiones regulares y reconocimiento de títulos, autores y socios guardados en la base), por lo que no necesita ninguna API key ni servicios externos.

## Enlaces

* Aplicación publicada: https://yerrytc.github.io/tg3-sql-chatbot-yerrytc/
* Repositorio público: https://github.com/Yerrytc/tg3-sql-chatbot-yerrytc
* Despliegue automático: https://github.com/Yerrytc/tg3-sql-chatbot-yerrytc/actions

## Arquitectura

* **Interfaz:** HTML, CSS y JavaScript sin frameworks (`index.html`, `css/estilos.css`, `js/app.js`).
* **Base de datos:** SQLite compilado a WebAssembly con [sql.js](https://github.com/sql-js/sql.js). Las tablas son `libros`, `socios` y `prestamos`. Los cambios se guardan en el navegador (localStorage) y el botón "Reiniciar datos" restaura los datos de ejemplo.
* **Chatbot:** `js/chatbot.js` normaliza la frase (sin tildes ni mayúsculas), detecta la intención y las entidades, arma la sentencia SQL con parámetros y la ejecuta dentro de una transacción.
* **Pruebas:** 24 pruebas automáticas con `node:test` en `test/chatbot.test.mjs`.
* **Despliegue:** GitHub Actions ejecuta las pruebas y publica el sitio en GitHub Pages en cada push a `main` (`.github/workflows/pages.yml`).

## Qué entiende el chatbot

| Intención | Ejemplo | Operación SQL |
|---|---|---|
| Contar | ¿Cuántos libros hay? | `SELECT COUNT(*)` |
| Listar con filtros | Muestra los libros de Borges / Libros publicados después de 1960 / Muestra las novelas | `SELECT ... WHERE autor / anio / genero` |
| Disponibilidad | ¿Cuántos ejemplares quedan de El Aleph? | `SELECT ejemplares, disponibles` |
| Prestar | Presta Rayuela a Ana Torres | `INSERT INTO prestamos` + `UPDATE libros` |
| Devolver | Luis Pérez devuelve El Aleph | `UPDATE prestamos` + `UPDATE libros` |
| Consultar préstamos | ¿Qué libros tiene Ana? / ¿Quién tiene El Aleph? | `SELECT ... JOIN` |
| Ranking | ¿Cuál es el libro más prestado? | `GROUP BY` + `ORDER BY` |
| Agregar | Agrega el libro "Hamlet" de William Shakespeare con 3 ejemplares / Agrega 2 ejemplares de Pedro Páramo | `INSERT INTO libros` / `UPDATE libros` |
| Cambiar | Cambia el año de El Aleph a 1950 | `UPDATE libros SET anio` |
| Eliminar | Elimina el libro Ficciones | `DELETE FROM libros` |

Escribir "ayuda" en el chat muestra más ejemplos.

## Estructura del repositorio

```
index.html
css/estilos.css
js/app.js          interfaz y persistencia
js/chatbot.js      interprete de lenguaje natural
js/datos.js        esquema y datos de ejemplo
vendor/            sql.js (sql-wasm.js y sql-wasm.wasm)
test/chatbot.test.mjs
servidor.mjs       servidor local sin dependencias
.github/workflows/pages.yml
evidencias/        capturas del procedimiento
```

## Ejecución local

```
npm install
npm test
npm start
```

La aplicación queda en http://localhost:8080.

## Procedimiento

### 1. Estructura del proyecto

Proyecto abierto en Visual Studio Code con las carpetas del repositorio.

![paso01](evidencias/paso01_estructura_proyecto.png)

### 2. Código del chatbot

Archivo `js/chatbot.js`, donde se normaliza la frase y se detectan las intenciones.

![paso02](evidencias/paso02_codigo_chatbot.png)

### 3. Workflow de despliegue

Archivo `.github/workflows/pages.yml`: primero el trabajo `probar` (instala dependencias y ejecuta las pruebas) y después `desplegar` (publica en GitHub Pages).

![paso03](evidencias/paso03_workflow_despliegue.png)

### 4. Pruebas automáticas

Ejecución de `npm test` con las 24 pruebas aprobadas.

![paso04](evidencias/paso04_pruebas_npm_test.png)

### 5. Commit

Primer commit del proyecto con `git add .` y `git commit -m "TG3 - Version 1"`.

![paso05](evidencias/paso05_commit_version1.png)

### 6. Repositorio público y GitHub Pages

Creación del repositorio público con GitHub CLI y habilitación de GitHub Pages con origen GitHub Actions.

![paso06](evidencias/paso06_repositorio_y_pages.png)

### 7. Subida del código

Envío del código a GitHub con `git push -u origin main`.

![paso07](evidencias/paso07_push_a_github.png)

### 8. Repositorio en GitHub

Repositorio público con el código subido.

![paso08](evidencias/paso08_repositorio_github.png)

### 9. Workflows ejecutados

Lista de ejecuciones de GitHub Actions.

![paso09](evidencias/paso09_actions_lista.png)

### 10. Despliegue automático exitoso

Ejecución con los trabajos `probar` y `desplegar` completados, y el enlace de la aplicación publicada.

![paso10](evidencias/paso10_actions_run_exitoso.png)

### 11. Aplicación publicada

Aplicación abierta desde la URL pública de GitHub Pages.

![paso11](evidencias/paso11_app_publicada.png)

### 12. Consulta: cantidad de libros

Frase "¿Cuántos libros hay?" y el `SELECT COUNT(*)` ejecutado.

![paso12](evidencias/paso12_consulta_conteo.png)

### 13. Consulta: libros de un autor

Frase "Muestra los libros de Borges" y su consulta con `WHERE autor`.

![paso13](evidencias/paso13_consulta_autor.png)

### 14. Consulta: libros por año

Frase "Libros publicados después de 1960" y su consulta con `WHERE anio > 1960`.

![paso14](evidencias/paso14_consulta_anio.png)

### 15. Consulta: ejemplares disponibles

Frase "¿Cuántos ejemplares quedan de El Aleph?".

![paso15](evidencias/paso15_consulta_ejemplares.png)

### 16. Préstamo de un libro

Frase "Presta Rayuela a Ana Torres": se insertó el préstamo y se descontó un ejemplar disponible dentro de una transacción.

![paso16](evidencias/paso16_prestamo_registrado.png)

### 17. Panel de préstamos

Pestaña Préstamos del panel de la base de datos con el préstamo nuevo.

![paso17](evidencias/paso17_panel_prestamos.png)

### 18. Devolución de un libro

Frase "Luis Pérez devuelve El Aleph": se marcó el préstamo como devuelto y se sumó un ejemplar disponible.

![paso18](evidencias/paso18_devolucion_registrada.png)

### 19. Libros que tiene un socio

Frase "¿Qué libros tiene Ana?".

![paso19](evidencias/paso19_libros_de_un_socio.png)

### 20. Libro nuevo

Frase con el título entre comillas: se insertó "Hamlet" con autor, género, año y ejemplares.

![paso20](evidencias/paso20_libro_agregado.png)

### 21. Cambio de un dato

Frase "Cambia el año de El Aleph a 1950" y el `UPDATE` ejecutado.

![paso21](evidencias/paso21_dato_actualizado.png)

### 22. Eliminación de un libro

Frase "Elimina el libro Ficciones" con sus sentencias `DELETE`.

![paso22](evidencias/paso22_libro_eliminado.png)

### 23. Libro más prestado

Frase "¿Cuál es el libro más prestado?" resuelta con `GROUP BY`.

![paso23](evidencias/paso23_libro_mas_prestado.png)

### 24. Esquema de la base de datos

Pestaña Esquema con las sentencias `CREATE TABLE` de `libros`, `socios` y `prestamos`.

![paso24](evidencias/paso24_esquema_base.png)
