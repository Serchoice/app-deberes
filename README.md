# EstudIA · Sello Sergio Moral

App de estudio para **Windows 10 y 11**. El alumno adjunta sus apuntes (PDF, Word, fotos JPG/PNG o páginas de sus libros del Aula Virtual) y la app prepara, adaptado a su edad y curso:

- **Resúmenes**, **esquemas**, **hojas de ejercicios** y **exámenes**.
- **Exportación A4** a PDF o Word, en **color** o en **blanco y negro**, con o sin hoja de soluciones.
- **Ejercicios en el ordenador**: sonido de acierto y de fallo, **segunda oportunidad**, y si vuelve a fallar se muestra la solución con la explicación. Al final, **nota sobre 10**, sonido de bloque bien/mal y **premio** configurado por los padres.
- **Inglés**: ejercicios de pronunciación (escuchar el modelo, grabarse y comparar).
- **Descansos** configurables (minutos de estudio y de descanso).
- **Varios alumnos**, cada uno con su edad, curso, premios y descansos guardados.
- **Interfaz infantil o juvenil** según la edad.
- **Clave del programa**: sin clave solo funciona el **modo muestra** (resúmenes y esquemas, 2 al día).

## Aula Virtual
El botón **🌐 Libros del Aula Virtual** abre una ventana de navegador dentro de la app. El alumno entra **con su propia cuenta**, abre su libro y pulsa **📸 Importar como imagen** o **📄 Importar texto** en cada página que quiera estudiar. La app no guarda ni lee la cuenta ni la contraseña, y no descarga libros enteros: importa solo la página que se ve. **Cerrar sesión** borra la sesión de ese equipo.

## Inteligencia artificial
La app usa Claude (Anthropic). Los padres pegan su clave de la API en **Ajustes** (se consigue en console.anthropic.com → API Keys). Se guarda solo en el ordenador.

## Para desarrolladores
```
npm install
npm start          # abrir la app
npm test           # pruebas
npm run dist:win   # instalador .exe (en Windows)
```
Cada cambio en GitHub compila el instalador de Windows (pestaña Actions → artefacto *EstudIA-Windows*).

© Sergio Moral
