# EstudIA · Sello Sergio Moral

App de estudio para **Windows 10 y 11**. El alumno adjunta sus apuntes (PDF, Word, fotos JPG/PNG o páginas de sus libros del Aula Virtual) y la app prepara, adaptado a su edad y curso:

- **Resúmenes**, **esquemas**, **hojas de ejercicios** y **exámenes**.
- **Exportación A4** a PDF o Word, en **color** o en **blanco y negro**, con o sin hoja de soluciones.
- **Ejercicios en el ordenador**: sonido de acierto y de fallo, **segunda oportunidad**, y si vuelve a fallar se muestra la solución con la explicación. Al final, **nota sobre 10**, sonido de bloque bien/mal y **premio** configurado por los padres.
- **Inglés**: ejercicios de pronunciación (escuchar el modelo, grabarse y comparar).
- **Descansos** configurables (minutos de estudio y de descanso).
- **Varios alumnos**, cada uno con su edad, curso, premios y descansos guardados.
- **Interfaz infantil o juvenil** según la edad.
- **🎬 Vídeos para estudiar (v0.10)**: a partir de los apuntes, un vídeo MP4 con animaciones sencillas (portada, listas, pasos de un proceso, comparaciones, vocabulario, «Recuerda» y una pregunta con cuenta atrás) y una **voz** que lo explica. Con IA, Claude escribe el guion; sin IA, se monta con el resumen automático. La voz incluida es gratis y funciona sin Internet; también se pueden usar las voces de Google (más naturales) con su clave.
- **Clave del programa**: sin clave solo funciona el **modo muestra** (resúmenes y esquemas, 2 al día).

## Aula Virtual
El botón **🌐 Libros del Aula Virtual** abre una ventana de navegador dentro de la app. El alumno entra **con su propia cuenta**, abre su libro y pulsa **📸 Importar como imagen** o **📄 Importar texto** en cada página que quiera estudiar. La app no guarda ni lee la cuenta ni la contraseña, y no descarga libros enteros: importa solo la página que se ve. **Cerrar sesión** borra la sesión de ese equipo.

## Inteligencia artificial
La app usa Claude (Anthropic). Los padres pegan su clave de la API en **Ajustes** (se consigue en console.anthropic.com → API Keys). Se guarda solo en el ordenador.

## Vídeos para estudiar
Pestaña **🎬 Vídeo** del paso 2: se elige la duración (unos 2, 4 o 7 minutos) y la app hace el vídeo en uno o dos minutos. Se ve dentro de la app, se guarda en MP4 (**🎬 Guardar MP4**) y se puede descargar o enviar como los demás materiales (el MP4 y su guion en PDF o Word).
- **Voz incluida (gratis, sin Internet)**: [Piper](https://github.com/rhasspy/piper) (MIT) con la voz española *sharvard* (datos CC BY 3.0, Universidad de Edimburgo). Si fallase en algún equipo, se usa la voz de Windows.
- **Voces de Google (opcional)**: ⚙ Ajustes → 🎬 Voz de los vídeos. Hace falta una clave de Google Cloud con la API *Cloud Text-to-Speech* activada. Google regala 1 millón de letras al mes; un vídeo de 4 minutos usa unas 3.500.
- El vídeo se monta con ffmpeg (incluido, paquete `ffmpeg-static`).

## Para desarrolladores
```
npm install
npm run preparar-voz   # descarga la voz incluida en recursos/voz (la compilación de Actions lo hace sola)
npm start          # abrir la app
npm test           # pruebas
npm run dist:win   # instalador .exe (en Windows)
```
Cada cambio en GitHub compila el instalador de Windows (pestaña Actions → artefacto *EstudIA-Windows*).

© Sergio Moral
