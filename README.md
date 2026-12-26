# EstudIA · Sello Sergio Moral

App de estudio para **Windows 10 y 11**. El alumno adjunta sus apuntes (PDF, Word, fotos JPG/PNG o páginas de sus libros del Aula Virtual) y la app prepara, adaptado a su edad y curso:

- **Resúmenes**, **esquemas**, **hojas de ejercicios** y **exámenes**.
- **Exportación A4** a PDF o Word, en **color** o en **blanco y negro**, con o sin hoja de soluciones.
- **Ejercicios en el ordenador**: sonido de acierto y de fallo, **segunda oportunidad**, y si vuelve a fallar se muestra la solución con la explicación. Al final, **nota sobre 10**, sonido de bloque bien/mal y **premio** configurado por los padres.
- **Inglés**: ejercicios de pronunciación (escuchar el modelo, grabarse y comparar).
- **Descansos** configurables (minutos de estudio y de descanso).
- **Varios alumnos**, cada uno con su edad, curso, premios y descansos guardados.
- **Interfaz infantil o juvenil** según la edad.
- **✅ Test online (v0.12)**: de los apuntes sale, una sola vez, un banco de 20, 40 o 60 preguntas tipo test. Con él el alumno entrena solo las veces que quiera, sin gastar más: **practicar** (primero lo que falló y lo nuevo), **examen** (se corrige al entregar) o **repasar sus fallos**. La app recuerda cómo va en cada pregunta.
- **🖨 Imprimir** cualquier material sin salir de la app; los tests, además, en dos columnas y con solo las preguntas que se elijan.
- **🎬 Vídeos para estudiar (v0.10)**: a partir de los apuntes, un vídeo MP4 con animaciones sencillas (portada, listas, pasos de un proceso, comparaciones, vocabulario, «Recuerda» y una pregunta con cuenta atrás) y una **voz** que lo explica. Con IA, Claude escribe el guion; sin IA, se monta con el resumen automático. La voz incluida es gratis y funciona sin Internet; también se pueden usar las voces de Google (más naturales) con su clave.
- **Clave del programa**: sin clave solo funciona el **modo muestra** (resúmenes y esquemas, 2 al día).

## Aula Virtual
El botón **🌐 Libros del Aula Virtual** abre una ventana de navegador dentro de la app. El alumno entra **con su propia cuenta**, abre su libro y pulsa **📸 Importar como imagen** o **📄 Importar texto** en cada página que quiera estudiar. La app no guarda ni lee la cuenta ni la contraseña, y no descarga libros enteros: importa solo la página que se ve. **Cerrar sesión** borra la sesión de ese equipo.

## Inteligencia artificial
La app usa Claude (Anthropic). Los padres pegan su clave de la API en **Ajustes** (se consigue en console.anthropic.com → API Keys). Se guarda solo en el ordenador.

## Con mi Claude Pro (sin API)
Tercer botón del paso 2: **🤝 Mi Claude Pro**. Sirve para resúmenes, esquemas, ejercicios, exámenes y el guion de los vídeos, sin gastar saldo de la API:
1. La app copia al portapapeles las mismas instrucciones que usa con la API y prepara una carpeta con los apuntes (si hay más de 20 fotos, las junta en un PDF).
2. Se abre Claude (app de escritorio o claude.ai), se pega con Ctrl+V, se arrastran los archivos y se pulsa Enviar.
3. Se pulsa «Copiar» en la respuesta de Claude. En tests, ejercicios y exámenes, al volver a EstudIA la respuesta entra sola; en lo demás se pulsa «📋 Pegar la respuesta de Claude».

La app **no maneja** la app de Claude: las condiciones de las cuentas Pro no permiten usarla con bots o scripts, así que es la persona quien pega y envía.

## Vídeos para estudiar
Pestaña **🎬 Vídeo** del paso 2: se elige la duración (unos 3, 6 o 10 minutos) y la app hace el vídeo en unos minutos. El guion explica cada concepto (qué es, por qué y un ejemplo), con ejercicios resueltos, errores típicos y preguntas repartidas; debajo del vídeo hay un índice para saltar a cada apartado. Se ve dentro de la app, se guarda en MP4 (**🎬 Guardar MP4**) y se puede descargar o enviar como los demás materiales (el MP4 y su guion en PDF o Word).
- **Voz incluida (gratis, sin Internet)**: [Piper](https://github.com/rhasspy/piper) (MIT) con la voz española *sharvard* (datos CC BY 3.0, Universidad de Edimburgo). Si fallase en algún equipo, se usa la voz de Windows.
- **Voces de Google (opcional)**: ⚙ Ajustes → 🎬 Voz de los vídeos. Hace falta una clave de Google Cloud con la API *Cloud Text-to-Speech* activada. Google regala 1 millón de letras al mes; un vídeo de 6 minutos usa unas 5.000.
- El vídeo se monta con ffmpeg (incluido, paquete `ffmpeg-static`).

## Matemáticas paso a paso

Botón «Entrar en Matemáticas» de la pantalla principal:

1. **Explícame una operación**: se escribe (`845 : 7`, `3/4 + 5/6`, `2x + 3 = 11`…) y la app la hace paso a paso. Con «Hacerla juntos» el alumno contesta cada paso antes de verlo. Admite sumas, restas, multiplicaciones, divisiones, decimales, fracciones, operaciones combinadas, porcentajes, mcm y mcd y ecuaciones de primer grado.
2. **Aprende a resolver problemas**: problemas guiados (datos, qué piden, plan, cuenta, comprobación). Para un problema de los deberes, escrito o en foto, lo explica Claude (con IA o con Claude Pro) y añade 5 parecidos para practicar.
3. **Practica**: 11 temas con 3 niveles, en el ordenador o en una ficha para imprimir. Cada ejercicio se puede ver paso a paso y se guarda el progreso.

Las cuentas las hace la propia app con números exactos (`renderer/mates.js`), sin Internet y sin gasto. Solo «Explícame este problema» usa Claude.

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
