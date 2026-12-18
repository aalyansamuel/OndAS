# Onda

Reproductor de música personal que se instala como app en el móvil (iPhone y Android) y en el ordenador. Guarda tus canciones dentro de la app, funciona sin conexión y muestra la letra de cada canción, sincronizada cuando es posible.

## Qué hace

- **Biblioteca**: canciones, álbumes, artistas, géneros y listas. Lee automáticamente el título, artista, álbum y carátula de los archivos (MP3, M4A/AAC, FLAC, OGG/Opus, WAV).
- **Reproductor tipo Spotify**: cola, reproducir a continuación, aleatorio, repetir, favoritas, lo más escuchado, controles en la pantalla de bloqueo y en los auriculares.
- **Letras**:
  1. Si el archivo ya trae la letra, se usa esa.
  2. Si no, se busca automáticamente en [LRCLIB](https://lrclib.net) (letras sincronizadas gratuitas).
  3. Si tampoco está, la puedes **generar con IA** (Whisper) en el propio móvil, o escribirla o pegarla tú.
- **Búsqueda** por título, artista, álbum y también por frases de la letra.
- **Copia de seguridad** de listas, favoritas y letras en un archivo JSON.

## Publicarla en GitHub Pages

1. Entra en [github.com](https://github.com) y crea un repositorio nuevo, por ejemplo `onda`. Con una cuenta gratuita tiene que ser **público** para usar GitHub Pages. Tu música no se sube: el repositorio solo contiene la app.
2. Sube todos los archivos de esta carpeta a la raíz del repositorio: **Add file › Upload files**.
   - Desde el iPhone: descomprime el .zip en la app Archivos, entra en la carpeta, selecciona todos los archivos y súbelos.
3. En el repositorio, ve a **Settings › Pages**. En *Source* elige **Deploy from a branch**, rama **main** y carpeta **/ (root)**. Pulsa **Save**.
4. En uno o dos minutos la app estará en `https://TU-USUARIO.github.io/onda/`.

## Instalarla

- **iPhone**: abre la dirección en **Safari** › botón Compartir › **Añadir a pantalla de inicio**. Es importante: así iOS no borra la música guardada.
- **Android**: abre la dirección en **Chrome** › menú ⋮ › **Instalar aplicación** (o *Añadir a pantalla de inicio*).
- **Ordenador**: en Chrome o Edge, icono de instalar en la barra de direcciones.

## Añadir canciones

- **iPhone**: botón **+** › elige las canciones en la app Archivos (Descargas, iCloud Drive…). Safari no permite vigilar carpetas, así que este paso es manual.
- **Android**: botón **+**, o desde el gestor de archivos u otra app: **Compartir › Onda** (con la app instalada) y se guardan solas.
- **Ordenador**: botón **+**, arrastrar archivos a la ventana, o **Ajustes › Vincular una carpeta** (Chrome/Edge): cada vez que abras la app se añaden las canciones nuevas de esa carpeta.

Las canciones se guardan solo en ese dispositivo. Las canciones repetidas (mismo nombre y tamaño) no se duplican.

## Letras con IA

- La primera vez se descarga el modelo (Rápido ≈ 41 MB, Más preciso ≈ 77 MB). Después funciona sin conexión.
- Tarda más o menos lo que dura la canción en un móvil reciente y gasta batería.
- Con mucha instrumentación puede equivocarse: la app marca estas letras como «Generada con IA».
- Puedes elegir el modelo y el idioma en **Ajustes › Letras**, y activar que se genere sola cuando LRCLIB no tenga la letra.
- Si una letra sincronizada va adelantada o retrasada, ajústala desde el reproductor: **⋯ › Opciones de la letra**.

## Privacidad

- La música, las listas y las letras viven en el almacenamiento del navegador de cada dispositivo. No hay servidor ni cuentas.
- Para buscar letras, la app envía a LRCLIB el título, el artista, el álbum y la duración de la canción.
- La transcripción con IA se hace en el propio dispositivo; el audio no sale de él.

## Actualizar la app

Si cambias algún archivo, sube también el número de `VERSION` en `sw.js` (por ejemplo, `onda-1.0.1`). Así los móviles descargan la versión nueva la próxima vez que abran la app.

## Límites conocidos

- En iPhone, la reproducción con la pantalla bloqueada funciona, pero es menos fiable que en una app nativa.
- El fundido entre canciones no está incluido porque iOS no permite cambiar el volumen desde una web.
- Algunos formatos dependen del dispositivo (por ejemplo, OGG en versiones antiguas de iOS).
- Si borras los datos de Safari o Chrome, se borra también la música de la app. Usa la copia de seguridad para conservar listas y letras.

## Créditos

Letras de [LRCLIB](https://lrclib.net). Transcripción con Whisper (OpenAI) mediante [Transformers.js](https://github.com/huggingface/transformers.js) de Hugging Face.
