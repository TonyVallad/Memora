app-name = Memora

## Navigation

nav-home = Inicio
nav-gallery = Galería
nav-albums = Álbumes
nav-map = Mapa
nav-people = Personas
nav-tree = Árbol genealógico
nav-import = Importar
nav-settings = Ajustes
section-not-available = Esta sección todavía no está disponible.

## Library setup

library-setup-title = Bienvenido a Memora
library-setup-intro = Elige una carpeta para tu biblioteca de fotos. Memora copia en ella las fotos importadas y las mantiene organizadas.
library-setup-choose = Elegir carpeta de la biblioteca
library-missing-title = No se encuentra la carpeta de la biblioteca
library-missing-body = No se ha encontrado la carpeta de la biblioteca { $path }. Si está en un disco externo, conéctalo y vuelve a intentarlo, o elige otra carpeta.
library-locked-title = Biblioteca ya abierta
library-locked-body = { $user } ya tiene abierta esta biblioteca en { $machine }. Cierra Memora allí y vuelve a intentarlo.
library-locked-body-unknown = Esta biblioteca ya está abierta en otra ventana de Memora. Ciérrala y vuelve a intentarlo.
library-failed-title = No se pudo abrir la biblioteca
library-failed-body = No se pudo abrir la biblioteca { $path }.
retry = Reintentar
choose-another-folder = Elegir otra carpeta
cancel = Cancelar
loading = Cargando…

## Profiles

profile-picker-title = ¿Quién está usando Memora?
profile-first-title = Crea tu perfil
profile-first-intro = Cada persona que usa Memora en este ordenador puede tener su propio perfil, con su idioma, su tema y su punto de vista en el árbol genealógico.
profile-name-label = Nombre
profile-create = Crear perfil
profile-add = Añadir perfil
profile-switch = Cambiar de perfil

## Settings

settings-personal = Ajustes personales
settings-personal-hint = Estos ajustes solo se aplican a tu perfil.
settings-language = Idioma
settings-language-system = Idioma del sistema
settings-theme = Tema
settings-theme-dark = Oscuro
settings-theme-light = Claro
settings-profile-name = Nombre del perfil
settings-save = Guardar
settings-profiles = Perfiles de usuario
settings-profiles-hint = Todos los perfiles comparten las mismas fotos, personas y árbol genealógico.
settings-profile-current = actual
settings-profile-delete = Eliminar
settings-profile-delete-confirm = ¿Eliminar «{ $name }»? Solo se eliminan sus ajustes personales. Las fotos y el resto de datos de la biblioteca se conservan.
settings-profile-delete-yes = Eliminar perfil
settings-library = Biblioteca
settings-library-folder = Carpeta de la biblioteca
settings-library-change = Elegir otra carpeta de biblioteca
library-not-empty-title = Esta carpeta no está vacía
library-not-empty-body = Memora funciona mejor con una carpeta vacía. Los archivos que ya contiene no formarán parte de tu biblioteca. Para añadirlos, impórtalos.
library-not-empty-continue = Usar esta carpeta de todos modos

## Pictures

picture-count = { $count ->
    [one] 1 foto
   *[other] { $count } fotos
}
thumbnail-unavailable = Sin vista previa
date-undated = Sin fecha
date-decade = Años { $decade }
home-empty = Tu biblioteca está vacía. Importa fotos para empezar.
home-recent-title = Importadas recientemente
gallery-empty = Todavía no hay fotos.

## Import

import-intro = Memora copia las fotos en la carpeta de tu biblioteca y las organiza por fecha y evento. Tus archivos originales no se modifican.
import-folder = Importar carpetas…
import-files = Importar archivos…
import-file-filter = Fotos
import-drop-hint = También puedes arrastrar fotos o carpetas a la ventana.
import-drop-overlay = Suelta para importar
import-scanning = Buscando fotos…
import-progress = { $processed } de { $total } archivos
import-running-indicator = Importando… { $processed }/{ $total }
import-cancel = Cancelar importación
import-done-title = Importación terminada
import-cancelled-title = Importación cancelada
import-dismiss = Aceptar
import-stat-imported = { $count ->
    [one] 1 foto importada
   *[other] { $count } fotos importadas
}
import-stat-duplicates = { $count ->
    [one] 1 foto ya estaba en la biblioteca
   *[other] { $count } fotos ya estaban en la biblioteca
}
import-stat-skipped = { $count ->
    [one] 1 archivo ignorado (no es una foto)
   *[other] { $count } archivos ignorados (no son fotos)
}
import-stat-failed = { $count ->
    [one] 1 archivo no se pudo importar
   *[other] { $count } archivos no se pudieron importar
}
import-failure-unreadable = No se pudo leer
import-failure-unsupportedFormat = Formato de imagen no compatible
import-failure-copyFailed = No se pudo copiar a la biblioteca
import-failure-copyMismatch = La copia no coincide con el original
import-failure-database = No se pudo guardar en la biblioteca

## Errors

error-invalid-profile-name = Introduce un nombre de entre 1 y { $max } caracteres.
error-profile-name-taken = Ya existe un perfil con este nombre.
error-database-too-new = Esta biblioteca se creó con una versión más reciente de Memora. Actualiza Memora para abrirla.
error-generic = Algo ha salido mal. Vuelve a intentarlo.
error-import-running = Ya hay una importación en curso. Espera a que termine o cancélala.
error-import-source-inside-library = Estas fotos ya están dentro de la carpeta de la biblioteca. Elige fotos de otra ubicación.
error-rescan-running = Se está comprobando la carpeta de la biblioteca. Espera a que termine o cancélalo.
error-not-found = Este elemento ya no existe. La vista se actualizará.
error-event-folder-taken = Otro evento ya usa la carpeta { $folder }. Elige otro nombre u otra fecha.
error-invalid-date = Esta fecha no existe.

## Picture details and editing

details-title = Detalles
details-close = Cerrar
details-edit = Editar
details-date = Fecha
details-time = Hora
details-description = Descripción
details-keywords = Palabras clave
details-keywords-hint = Separa las palabras clave con comas
details-place = Lugar
details-place-location = Ubicación (calle, edificio…)
details-place-city = Ciudad
details-place-region = Región
details-place-country = País
details-gps = Posición GPS
details-latitude = Latitud
details-longitude = Longitud
details-camera = Cámara
details-files = Archivos
details-not-set = Sin indicar
date-precision = Precisión de la fecha
date-precision-day = Día exacto
date-precision-month = Mes
date-precision-year = Año
date-precision-decade = Década
date-precision-unknown = Desconocida
date-month = Mes
date-year = Año
edit-error-invalidDate = Introduce una fecha completa o elige «Desconocida».
edit-error-invalidGps = Introduce una latitud entre -90 y 90 y una longitud entre -180 y 180, o deja ambas vacías.
event-edit = Editar
event-edit-title = Editar evento
event-edit-tab-event = Evento
event-edit-tab-pictures = Todas las fotos
event-edit-label = Nombre
event-edit-hint = Las fotos con la misma fecha que el evento toman su nueva fecha. La carpeta del evento se renombra en consecuencia.
event-location = Lugar
event-location-current = Lugar actual
event-location-clear = Quitar el lugar
event-location-hint = Se guarda solo en el evento. Las fotos que ya tienen un lugar lo conservan. Las que no tienen se muestran aquí, y este lugar no se escribe en sus archivos.
bulk-apply = Cambiar en cada foto
bulk-edit-hint = { $count ->
    [one] Los campos marcados se cambian en la foto de este evento. Un valor vacío borra el campo.
   *[other] Los campos marcados se cambian en las { $count } fotos de este evento. Un valor vacío borra el campo.
}
bulk-keywords-add = Añadir palabras clave
bulk-keywords-remove = Quitar palabras clave
bulk-edit-result = { $edited } editadas, { $unchanged } sin cambios, { $failed } con error.
bulk-edit-save = { $count ->
    [one] Aplicar a 1 foto
   *[other] Aplicar a { $count } fotos
}

## Metadata settings and rescan

settings-metadata = Información de las fotos
settings-metadata-writing = Dónde se guardan tus cambios
settings-metadata-writing-inFile = En los archivos de las fotos (recomendado)
settings-metadata-writing-sidecarOnly = En archivos .xmp junto a las fotos
settings-metadata-writing-databaseOnly = Solo en Memora
settings-metadata-writing-inFile-hint = Las fechas, lugares, descripciones y palabras clave viajan con tus fotos y otros programas pueden leerlos. La imagen en sí nunca se modifica.
settings-metadata-writing-sidecarOnly-hint = Los archivos de las fotos nunca se tocan. Conserva los archivos .xmp junto a las fotos al copiarlas.
settings-metadata-writing-databaseOnly-hint = Los cambios solo se guardan en la base de datos de Memora y se pierden si se reconstruye a partir de los archivos.
settings-rescan = Comprobar la carpeta de la biblioteca
settings-rescan-hint = Actualiza Memora después de que se hayan añadido, movido, editado o eliminado fotos de la carpeta de la biblioteca con otros programas.
rescan-scanning = Listando archivos…
rescan-cancelled = Comprobación cancelada.
rescan-result = Biblioteca comprobada: { $updated } actualizadas, { $moved } movidas, { $added } añadidas, { $removed } quitadas.
rescan-failed = { $count ->
    [one] No se pudo leer 1 archivo.
   *[other] No se pudieron leer { $count } archivos.
}
home-changes = Se modificaron fotos de la carpeta de la biblioteca fuera de Memora ({ $changed } modificadas, { $added } nuevas, { $missing } que faltan).
home-changes-rescan = Actualizar ahora

## Viewer and versions

viewer-title = Foto
viewer-back = Volver
viewer-previous = Anterior
viewer-next = Siguiente
viewer-names = Nombres
viewer-compare = Comparar
viewer-mode-side = Lado a lado
viewer-mode-slider = Deslizador
viewer-mode-fade = Fundido
viewer-mode-toggle = Alternar
viewer-zoom-linked = Zoom vinculado
viewer-zoom-independent = Zoom independiente
viewer-magnifier = Lupa
viewer-details = Detalles
viewer-people = Personas
viewer-align = Alinear versiones
viewer-align-adjust = Ajustar la alineación
viewer-align-hint = Arrastra para mover esta versión. La rueda cambia su escala.
viewer-align-save = Guardar la alineación
viewer-align-reset = Restablecer
viewer-people-empty = Nadie está etiquetado en esta foto todavía.
viewer-people-rescan = Buscar caras de nuevo
viewer-people-detect = Sensibilidad de la detección
viewer-people-detect-hint = Un número más bajo encuentra más caras, incluidas formas que no lo son.
viewer-keys = Las flechas cambian de foto. F alterna. N nombres. + y − hacen zoom. 0 ajusta. M lupa. C cambia la comparación. Escape cierra.
version-add = Añadir versión
version-kind-original = Original
version-kind-restored = Restaurada
version-kind-colorized = Coloreada
version-kind-upscaled = Ampliada
version-kind-cropped = Recortada
version-kind-edited = Editada
version-kind-other = Otra
version-primary = Mostrada en la galería
version-make-primary = Mostrar en la galería
version-remove = Quitar
version-remove-yes = Quitar esta versión
version-remove-body = ¿Quitar la versión { $kind } de la biblioteca? El original se conserva y el archivo del que se importó no se elimina.
version-add-title = Añadir una versión
version-add-kind = Tipo
version-add-tool = Herramienta
version-add-notes = Notas
version-add-primary = Mostrar esta versión en la galería
version-add-save = Añadir versión
near-title = Versiones posibles
near-body = Estas fotos recién importadas se parecen a fotos que ya están en la biblioteca. Puede vincular una como versión, o mantenerlas separadas.
near-distance = Diferencia { $distance }
near-link = Vincular como versión
near-dismiss = Mantener separadas
error-cannot-remove-original = La versión original permanece en la biblioteca.
error-picture-has-several-versions = Esta foto ya tiene varias versiones, así que no se puede vincular como una sola versión de otra foto.
error-image-already-in-library = Esta foto ya está en la biblioteca.
error-invalid-version-kind = Elija un tipo de versión distinto de original.
error-unsupported-picture = Este archivo no es una foto compatible.
error-face-scan-running = Memora todavía está buscando caras.
error-person-not-found = Esa persona ya no está en la biblioteca.
error-face-not-found = Esa cara ya no está en la foto.
error-invalid-person-name = Escriba un nombre de 80 caracteres como máximo.
error-invalid-face-box = Dibuje el recuadro dentro de la foto.
people-empty = Todavía no hay nadie en la biblioteca. Las caras con nombre aparecen aquí.
people-review = Sugerencias
people-review-empty = No hay sugerencias que revisar.
people-clusters = Caras parecidas
people-clusters-empty = No hay un grupo de caras parecidas sin nombre.
people-pictures = { $count ->
    [one] { $count } foto
   *[other] { $count } fotos
}
people-new = Nueva persona
people-back = Todas las personas
people-close = Cerrar
people-tab-gallery = Galería
people-tab-information = Información
people-tab-people = Personas
people-together-empty = Todavía no aparece en fotos con nadie más.
people-save = Guardar
people-delete = Eliminar a esta persona
people-delete-confirm = ¿Eliminar a { $name }? Sus caras siguen en las fotos, sin nombre.
people-display-name = Nombre
people-given = Nombre de pila
people-family = Apellido
people-maiden = Apellido de soltera
people-nicknames = Apodos, separados por comas
people-nickname = Apodo
people-gender = Género
people-gender-none = Sin indicar
people-gender-female = Mujer
people-gender-male = Hombre
people-gender-other = Otro
people-birth = Nacimiento
people-death = Fallecimiento
people-date-unknown = Desconocido
people-date-done = Hecho
people-choose-photo = Haz clic en una foto para usarla como foto de perfil.
people-year = Año
people-month = Mes
people-day = Día
people-place = Lugar
people-notes = Notas
people-me = Soy yo
people-me-clear = No soy yo
people-crops = Recortes de cara
people-full = Fotos completas
people-profile-face = Usar como foto de perfil
people-unknown = Sin nombre
people-confirm = Sí, esta persona
people-reject = No es esta persona
people-remove = Quitar cara
people-clear = Quitar nombre
people-open = Abrir
people-name-cluster = Nombre para estas caras
people-select-all = Seleccionar todo
people-selected = { $count } seleccionadas
people-add-face = Dibujar una cara
people-add-face-hint = Arrastre un recuadro alrededor de la cara.
people-attention-unknown = { $count ->
    [one] { $count } cara no tiene nombre
   *[other] { $count } caras no tienen nombre
}
people-attention-suggested = { $count ->
    [one] { $count } sugerencia por revisar
   *[other] { $count } sugerencias por revisar
}
people-attention-open = Revisar
settings-faces = Caras
settings-faces-threshold = Seguridad mínima de una sugerencia
settings-faces-seed = Semilla de agrupación
settings-faces-margin = Espacio alrededor de una cara
settings-faces-margin-hint = 1 se queda cerca de la cara. Un número mayor muestra más de la foto alrededor.
settings-faces-detect = Puntuación mínima de una cara
settings-faces-detect-hint = Más bajo conserva más caras. El valor predeterminado es 0,8.
settings-faces-hint = Las caras se reconocen en este ordenador. No se envía nada a ningún sitio.
settings-faces-find = Buscar caras
face-scan-running = Buscando caras ({ $processed } / { $total })
file-write-people = Actualizando los nombres en las fotos ({ $processed } / { $total })
file-write-metadata = Actualizando las fotos ({ $processed } / { $total })
face-scan-cancel = Detener

## Mapa

map-empty = Ninguna foto tiene un lugar todavía.
map-strip-resize = Arrastra para cambiar el tamaño de las fotos
map-style-map = Mapa
map-style-satellite = Satélite
map-style-dark = Oscuro
map-style-grey = Gris
map-filters-show = Mostrar los filtros
map-filters-hide = Ocultar los filtros
map-search = Buscar un lugar
map-search-empty = Ningún lugar coincide.
map-precision = Precisión
map-precision-exact = Exacta
map-precision-city = Ciudad
map-precision-region = Región
map-precision-country = País
map-year-from = Desde
map-year-to = Hasta
map-include-undated = Incluir las fotos sin fecha
map-people = Personas
map-people-placeholder = Filtrar por una persona
map-keyword = Palabra clave
map-version = Versión
map-version-any = Cualquier versión
map-located = { $count ->
    [one] { $count } foto en el mapa
   *[other] { $count } fotos en el mapa
}
map-legend-exact = Lugar exacto
map-legend-approximate = Ciudad, región o país
map-attribution = © OpenStreetMap
map-attribution-satellite = Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community
map-attribution-dark = Tiles © Esri — Esri, DeLorme, NAVTEQ
map-attribution-grey = Tiles © Esri — Esri, DeLorme, NAVTEQ
error-invalid-location = Ese punto no se puede guardar como lugar.

nav-search = Búsqueda
nav-groups = Grupos
view-grid = Cuadrícula
view-map = Mapa
view-timeline = Línea de tiempo
search-placeholder = Buscar personas, lugares, fechas, etiquetas…
search-kind-person = Persona
search-kind-place = Lugar
search-kind-decade = Década
search-kind-year = Año
search-kind-keyword = Etiqueta
search-kind-album = Álbum
search-kind-version = Versión
search-kind-status = Estado
search-decade = Años { $year }
search-status-untaggedFaces = Caras sin nombre
search-status-noLocation = Sin lugar
search-status-noDate = Sin fecha
timeline-zoom-decade = Décadas
timeline-zoom-year = Años
timeline-zoom-month = Meses
timeline-zoom-day = Días
timeline-year = Año
timeline-month = Mes
timeline-clear-range = Quitar fechas
timeline-undated = Sin fecha ({ $count })
timeline-undated-hint = Arrastra una foto a una fecha para fecharla.
timeline-person = Persona
album-name = Nombre del álbum
album-create = Crear álbum
album-empty = Todavía no hay álbumes.
album-rename = Renombrar
album-delete = Eliminar álbum
album-link = Evento vinculado
album-link-none = Sin vínculo
album-link-hint = Vincular un álbum a un evento no añade las fotos de ese evento. Incluye el evento abajo para añadirlas todas.
album-events = Eventos incluidos
album-remove-picture = Quitar del álbum
album-location = Lugar del álbum
album-location-hint = Se usa en el mapa solo para fotos que no tienen lugar y cuyo evento tampoco lo tiene. Gana el álbum más antiguo. No se escribe en las fotos.
album-membership = Álbumes
group-hint = Un grupo es un conjunto de personas con nombre, como compañeros o una clase. Los lazos familiares siguen en el árbol.
group-name = Nombre del grupo
group-note = Nota
group-create = Crear grupo
group-delete = Eliminar grupo
event-end = Fecha de fin
event-end-hint = Opcional. La carpeta del evento conserva el nombre de la fecha de inicio y las fechas de las fotos no cambian.
event-people = Personas
event-groups = Grupos
event-assign-hint = Un evento sin fotos se conserva mientras esté asignado a alguien o incluido en un álbum.
event-delete = Eliminar
delete-title = ¿Eliminar fotos?
delete-confirm = Eliminar
delete-pictures = { $count ->
    [one] Se quitará { $count } foto de la biblioteca, con todas sus versiones.
   *[other] Se quitarán { $count } fotos de la biblioteca, con todas sus versiones.
}
delete-other-albums = Estas fotos también pertenecen a: { $names }. Saldrán de esos álbumes también.
delete-removed-albums = Estos álbumes solo contenían esto y se quitarán: { $names }.
picture-delete = Eliminar foto
keywords-title = Palabras clave
keywords-hint = Renombrar o quitar una palabra clave reescribe los archivos de las fotos.
keywords-rename = Renombrar
keywords-remove = Quitar
home-missing-date = { $count ->
    [one] { $count } foto sin fecha
   *[other] { $count } fotos sin fecha
}
home-missing-location = { $count ->
    [one] { $count } foto sin lugar
   *[other] { $count } fotos sin lugar
}
home-untagged = Fotos con caras sin nombre
home-featured = Personas destacadas
home-recent-people = Personas recién identificadas
home-recent-versions = Versiones nuevas
error-invalid-name = Escribe un nombre de 80 caracteres como máximo.
