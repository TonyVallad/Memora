app-name = Memora

## Navigation

nav-home = Inicio
nav-gallery = Galería
nav-events = Eventos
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
sidebar-me-set = Indica quién eres
sidebar-me-set-hint = Elígete en la lista de personas.

## Settings

settings-personal = Ajustes personales
settings-personal-hint = Estos ajustes solo se aplican a tu perfil.
settings-language = Idioma
settings-language-system = Idioma del sistema
settings-theme = Tema
settings-tree-zoom = Zoom del árbol
settings-tree-zoom-cursor = Hacia el cursor
settings-tree-zoom-center = Desde el centro
settings-tree-in-profiles = En los perfiles
settings-tree-page = Página Árbol
settings-tree-general = General
settings-tree-default-view = Vista predeterminada
settings-tree-default-generations = Generaciones predeterminadas
settings-tree-depth-hint = Hasta dónde llega el árbol genealógico en la página de una persona. Todos sigue a la familia mientras esté conectada.
settings-family-tree-depth-hint = Hasta dónde llega la página Árbol al abrirse. Todos sigue a la familia mientras esté conectada.
settings-tree-show-partners = Mostrar las parejas de los familiares por defecto
settings-tree-show-partner = Mostrar la familia de la pareja por defecto
settings-sibling-order = Orden de los hermanos
settings-sibling-oldest = Del mayor al menor
settings-sibling-youngest = Del menor al mayor
settings-tab-general = General
settings-tab-library = Biblioteca
settings-tab-people = Personas
settings-tab-tree = Árbol
settings-tab-keywords = Palabras clave
settings-theme-dark = Oscuro
settings-theme-light = Claro
settings-open-tab = Al abrir un álbum o un evento
settings-profile-tab = Al abrir un perfil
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
import-organize = Álbumes y eventos
import-role-root = Carpeta importada
import-role-sub = Subcarpeta
import-as-album = Álbum
import-as-event = Evento
import-name = Nombre
import-date-year = Año
import-date-month = Mes
import-date-day = Día
import-date-suggested = Fecha sugerida: { $date }
import-target-new = Crear
import-target-existing = Añadir a uno existente
import-album-target = Álbum
import-event-target = Evento
import-link-event = Vincular este álbum al evento principal
import-link-waiting = Crea primero el evento de la carpeta principal para vincular este álbum.
import-validate = Crear
import-skip = Omitir
import-loose = Sin álbum ni evento
import-loose-empty = Cada foto de esta importación está en un álbum o en un evento con nombre.
import-continue = Continuar
import-back = Volver
back = Volver
unsaved-title = ¿Guardar los cambios?
unsaved-body = Esta página tiene cambios que todavía no se han guardado.
unsaved-save = Guardar
unsaved-discard = Salir sin guardar
size-preview = Tamaño de las vistas previas
size-pictures = Tamaño de las fotos
import-tag = Nombres sugeridos
import-people = Personas en estos archivos
import-people-hint = Estos nombres ya estaban en las fotos. Añade cada uno, o únelo a alguien que ya tengas. Si un nombre es distinto, elige qué valor conservar.
import-people-count = { $count ->
    [one] En { $count } foto
   *[other] En { $count } fotos
}
import-people-order = Orden del nombre
import-people-person = Persona
import-people-new = Añadir como persona nueva
import-people-given = Nombre
import-people-family = Apellido
import-people-display = Nombre mostrado
import-people-keep = Conservar «{ $value }»
import-people-from-file = Del archivo: «{ $value }»
import-people-blank = Vacío
import-people-save = Guardar esta persona
import-people-skip = Omitir
import-people-capitalize = Mayúscula en la primera letra
import-tag-title = Etiquetar a las personas de estas fotos
import-tag-hint = Confirma o rechaza una sugerencia. En la página siguiente etiquetas a alguien a mano.
import-tag-manual = Etiquetar a mano
import-tag-manual-hint = Abre una foto y etiqueta a las personas.
import-tag-back = Volver a álbumes y eventos
import-tag-done = Listo
import-tag-empty = Todavía no hay nombres sugeridos.
import-tag-scanning = Buscando caras…
import-recap-title = Resumen
import-recap-pictures = { $count ->
    [one] 1 foto en esta importación
   *[other] { $count } fotos en esta importación
}
import-recap-open = { $count ->
    [one] 1 carpeta aún por confirmar
   *[other] { $count } carpetas aún por confirmar
}
import-recap-loose = { $count ->
    [one] 1 foto sin álbum ni evento
   *[other] { $count } fotos sin álbum ni evento
}
import-recap-confirmed = { $count ->
    [one] 1 cara etiquetada
   *[other] { $count } caras etiquetadas
}
import-recap-suggested = { $count ->
    [one] 1 nombre aún sugerido
   *[other] { $count } nombres aún sugeridos
}
event-empty = Todavía no hay eventos con nombre.
event-back = Todos los eventos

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
viewer-people-tag = Etiquetar
viewer-keys = Las flechas cambian de foto. F alterna. N nombres. H fecha y resolución. + y − hacen zoom. 0 ajusta. M lupa. C cambia la comparación. Escape cierra.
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
near-body = Estas fotos recién importadas se parecen a fotos que ya están en la biblioteca. Elige cuál se queda como original. La otra puede recibir un sufijo de archivo, y luego vincularse como versión o quedarse separada.
near-distance = Diferencia { $distance }
near-size = { $width } × { $height }
near-size-unknown = Tamaño desconocido
near-original = Original
near-name = Sufijo del archivo
near-name-placeholder = HD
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
people-alone = Caras sueltas
people-alone-empty = Ninguna cara suelta sin nombre.
people-pictures = { $count ->
    [one] { $count } foto
   *[other] { $count } fotos
}
people-new = Nueva persona
people-back = Todas las personas
people-close = Cerrar
people-tab-gallery = Galería
people-tab-information = Información
people-tab-tree = Árbol genealógico
viewer-people-untagged = Sin etiquetar
people-tab-people = Personas
people-together-empty = Todavía no aparece en fotos con nadie más.
people-save = Guardar
people-delete = Eliminar a esta persona
people-delete-confirm = ¿Eliminar a { $name }? Sus caras siguen en las fotos, sin nombre.
people-display-name = Nombre
people-given = Nombre y segundos nombres
people-family = Apellido
people-maiden = Apellido de soltera
people-nicknames = Apodos, separados por comas
people-nickname = Apodo
people-gender = Género
people-gender-none = Desconocido
people-gender-female = Mujer
people-gender-male = Hombre
people-gender-other = Otro
people-status = Estado
people-status-living = Vivo
people-status-deceased = Fallecido
people-status-unknown = Desconocido
people-birth = Nacimiento
people-death = Fallecimiento
people-date-unknown = Desconocido
people-date-type = DD/MM/AAAA
people-date-pick = Abrir calendario
people-date-done = Hecho
people-date-label = Fecha
people-choose-photo = Haz clic en una foto para usarla como foto de perfil.
people-year = Año
people-month = Mes
people-day = Día
people-place = Lugar
people-required = Obligatorio
date-use-year = Solo el año
date-use-month = Solo el mes
people-notes = Notas
people-me = Soy yo
people-me-clear = No soy yo
people-crops = Recortes de cara
people-full = Fotos completas
people-profile-face = Usar como foto de perfil
people-unknown = Desconocido
people-confirm = Sí, esta persona
people-tag-manual = Etiquetar a mano
people-reject = No es esta persona
people-remove = Quitar cara
people-remove-confirm = ¿Quitar esta detección de cara? Desaparecerá de las sugerencias y de la foto.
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
people-attention-clusters = { $count ->
    [one] { $count } grupo de caras parecidas
   *[other] { $count } grupos de caras parecidas
}
people-attention-alone = { $count ->
    [one] { $count } cara suelta sin nombre
   *[other] { $count } caras sueltas sin nombre
}
people-attention-open = Revisar
settings-faces = Caras
settings-faces-threshold = Seguridad mínima de una sugerencia
settings-faces-threshold-tip = Un número más alto exige un parecido más fuerte antes de proponer una cara como alguien ya nombrado.
settings-faces-threshold-range = 0.1–0.95. Valor predeterminado: 0.36.
settings-faces-seed = Semilla de agrupación
settings-faces-seed-tip = Cambiar este número agrupa de otra forma las caras sin nombre. El mismo número da siempre los mismos grupos.
settings-faces-seed-range = 1 o más. Valor predeterminado: 1.
settings-faces-margin = Espacio alrededor de una cara
settings-faces-margin-hint = 1 se queda cerca de la cara. Un número mayor muestra más de la foto alrededor.
settings-faces-margin-range = 1–3. Valor predeterminado: 1.6.
settings-faces-detect = Puntuación mínima de una cara
settings-faces-detect-hint = Más bajo conserva más caras.
settings-faces-detect-range = 0.3–0.95. Valor predeterminado: 0.8.
settings-reset = Restablecer
settings-open-tab-tip = La primera pestaña al abrir un álbum o un evento.
settings-profile-tab-tip = La primera pestaña al abrir el perfil de una persona.
settings-tree-zoom-tip = La rueda puede ampliar hacia el cursor, o dejar quieto el centro del árbol.
settings-tree-view-tip = La vista con la que se abre la página del árbol genealógico.
settings-tree-profile-view-tip = La vista con la que se abre el árbol genealógico en el perfil de una persona.
settings-sibling-order-tip = Los hermanos en el árbol se ordenan por fecha de nacimiento.
settings-me-tip = Los parentescos como «tu padre» se calculan a partir de esta persona.
settings-metadata-writing-tip = Dónde se guardan las fechas, los lugares, las descripciones y las palabras clave.
settings-faces-hint = Las caras se reconocen en este ordenador. No se envía nada a ningún sitio.
settings-faces-find = Buscar caras
face-scan-running = Buscando caras ({ $processed } / { $total })
face-match-running = Comparando con caras conocidas ({ $processed } / { $total })
people-review-matching = Comparando con las caras que ya etiquetaste…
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
album-back = Todos los álbumes
album-settings = Ajustes del álbum
event-settings = Ajustes del evento
collection-description = Descripción
collection-select = Seleccionar fotos
collection-selected = { $count } seleccionadas
collection-cover = Usar como portada
collection-cover-latest = Usar la foto más reciente
collection-remove-event = Quitar del evento
collection-delete = Eliminar de la biblioteca
collection-move = Mover a un evento
collection-move-choose = Elige un evento
collection-add = Añadir a un álbum
collection-add-choose = Elige un álbum
collection-new-album = Nombre del álbum nuevo
collection-people-empty = Nadie está etiquetado en estas fotos.
collection-person-tags = { $count ->
    [one] { $count } vez
   *[other] { $count } veces
}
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
delete-album-title = ¿Eliminar este álbum?
delete-event-title = ¿Eliminar este evento?
delete-album-only = Eliminar solo el álbum
delete-album-pictures = Eliminar el álbum y sus fotos
delete-event-only = Eliminar solo el evento
delete-event-pictures = Eliminar el evento y sus fotos
delete-album-choice =
    { $count ->
        [one] Este álbum tiene { $count } foto.
       *[other] Este álbum tiene { $count } fotos.
    }
delete-event-choice =
    { $count ->
        [one] Este evento tiene { $count } foto.
       *[other] Este evento tiene { $count } fotos.
    }
delete-event-keep-note = Las fotos que se quedan vuelven a la carpeta de su propia fecha.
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
error-import-choice = Esa opción de importación ya no está disponible.

## Genealogy

kin-you = Tú
kin-label = Tu { $person }
kin-with-side = { $side ->
    [paternal] { $label } (por parte de padre)
    [maternal] { $label } (por parte de madre)
   *[other] { $label }
}
kin-adoptive = { $label } (por adopción)
kin-partner-of = Pareja de { $who }
kin-in-law = { $person } de tu pareja
kin-noun-parent = { $adoptive ->
    [yes] { $gender ->
        [female] madre adoptiva
        [male] padre adoptivo
       *[other] padre adoptivo
    }
   *[other] { $gender ->
        [female] madre
        [male] padre
       *[other] padre o madre
    }
}
kin-noun-child = { $adoptive ->
    [yes] { $gender ->
        [female] hija adoptiva
        [male] hijo adoptivo
       *[other] hijo adoptivo
    }
   *[other] { $gender ->
        [female] hija
        [male] hijo
       *[other] hijo
    }
}
kin-noun-sibling = { $half ->
    [yes] { $gender ->
        [female] hermanastra
        [male] hermanastro
       *[other] hermanastro
    }
   *[other] { $gender ->
        [female] hermana
        [male] hermano
       *[other] hermano
    }
}
kin-noun-ancestor = { $greats ->
    [0] { $gender ->
        [female] abuela
        [male] abuelo
       *[other] abuelo
    }
    [1] { $gender ->
        [female] bisabuela
        [male] bisabuelo
       *[other] bisabuelo
    }
   *[other] { $gender ->
        [female] tatarabuela ({ $greats })
        [male] tatarabuelo ({ $greats })
       *[other] tatarabuelo ({ $greats })
    }
}
kin-noun-descendant = { $greats ->
    [0] { $gender ->
        [female] nieta
        [male] nieto
       *[other] nieto
    }
    [1] { $gender ->
        [female] bisnieta
        [male] bisnieto
       *[other] bisnieto
    }
   *[other] { $gender ->
        [female] tataranieta ({ $greats })
        [male] tataranieto ({ $greats })
       *[other] tataranieto ({ $greats })
    }
}
kin-noun-pibling = { $greats ->
    [0] { $gender ->
        [female] tía
        [male] tío
       *[other] tío
    }
    [1] { $gender ->
        [female] tía abuela
        [male] tío abuelo
       *[other] tío abuelo
    }
   *[other] { $gender ->
        [female] tía bisabuela ({ $greats })
        [male] tío bisabuelo ({ $greats })
       *[other] tío bisabuelo ({ $greats })
    }
}
kin-noun-nibling = { $greats ->
    [0] { $gender ->
        [female] sobrina
        [male] sobrino
       *[other] sobrino
    }
    [1] { $gender ->
        [female] sobrina nieta
        [male] sobrino nieto
       *[other] sobrino nieto
    }
   *[other] { $gender ->
        [female] sobrina bisnieta ({ $greats })
        [male] sobrino bisnieto ({ $greats })
       *[other] sobrino bisnieto ({ $greats })
    }
}
kin-noun-cousin = { $degree ->
    [1] { $removal ->
        [0] { $gender ->
            [female] prima
            [male] primo
           *[other] primo
        }
        [1] primo segundo
       *[other] primo ({ $removal } generaciones)
    }
    [2] { $removal ->
        [0] primo en 2.º grado
        [1] primo en 2.º grado, una generación
       *[other] primo en 2.º grado ({ $removal } generaciones)
    }
    [3] { $removal ->
        [0] primo en 3.º grado
        [1] primo en 3.º grado, una generación
       *[other] primo en 3.º grado ({ $removal } generaciones)
    }
   *[other] { $removal ->
        [0] primo en { $degree }.º grado
        [1] primo en { $degree }.º grado, una generación
       *[other] primo en { $degree }.º grado ({ $removal } generaciones)
    }
}
kin-noun-partner = pareja
kin-noun-step-parent = { $gender ->
    [female] madrastra
    [male] padrastro
   *[other] padrastro
}
kin-noun-step-child = { $gender ->
    [female] hijastra
    [male] hijastro
   *[other] hijastro
}
kin-noun-step-sibling = { $gender ->
    [female] hermanastra
    [male] hermanastro
   *[other] hermanastro
}
tree-hourglass = Reloj de arena
tree-full = Toda la familia
tree-ancestors = Antepasados
tree-descendants = Descendientes
tree-generations = Generaciones
tree-generations-all = Todos
tree-zoom-in = Acercar
tree-zoom-out = Alejar
tree-add-menu = Añadir un pariente
tree-add-parent = Padre o madre
tree-add-father = Padre
tree-add-mother = Madre
tree-add-partner = Pareja
tree-add-child = Hijo
tree-add-sibling = Hermano
tree-add-title = Añadir { $who }
tree-add-for = Para { $name }
tree-add-create = Crear un nuevo { $who }
tree-add-existing = Elegir de la biblioteca
tree-add-suggested = De esta familia
tree-add-change = Elegir a otra persona
tree-add-clear-pick = Crear una persona nueva
tree-center = Centrar el árbol aquí
tree-add-new = Una persona nueva
tree-add-biological = Padre o madre
tree-add-adoptive = Adoptivo
tree-add-step = Por matrimonio
tree-add-full = Hermano
tree-add-half = Medio hermano
tree-add-start = Juntos desde
tree-add-end = Hasta
tree-union = Unión
tree-union-none = Sin unión oficial
tree-union-marriage = Matrimonio
tree-union-pacs = PACS
tree-union-year = Año de la unión
tree-union-save = Guardar
tree-add-save = Guardar cambios
tree-add-save-relation = Guardar relación
tree-add-or = o
tree-add-cancel = Cancelar
tree-empty = El árbol aún está vacío. Añade un padre, una pareja, un hijo o un hermano, o pon nombre a una cara en una foto.
tree-pick = Centrado en
tree-pick-hint = Elige la persona alrededor de la cual se construye el árbol. La búsqueda usa el nombre, el apellido o el apodo.
tree-pick-search = Nombre, apellido o apodo
people-search = Buscar personas
tree-view-hint = Qué parientes incluir.
tree-open = Abrir el árbol completo
tree-collapse = Ocultar
tree-present = Presente
tree-age =
    { $years ->
        [one] { $years } año
       *[other] { $years } años
    }
tree-expand = Mostrar
tree-export = Exportar GEDCOM
tree-show = Vista
tree-settings = Ajustes del árbol
tree-show-partners = Parejas de los familiares
tree-show-partners-hint = Muestra los cónyuges y parejas de las personas del árbol. Desactívalo para ver solo la línea de sangre.
tree-show-partner = Familia de la pareja
tree-show-partner-hint = Incluye la línea de sangre de las parejas de la persona centrada: padres, hermanos, tíos, sobrinos y más allá. Desactivado, el árbol se queda en su línea de sangre.
tree-calculator = ¿Qué parentesco hay entre dos personas?
tree-calculator-from = Primera persona
tree-calculator-to = Segunda persona
tree-calculator-go = Mostrar el parentesco
tree-unrelated = Estas dos personas no están unidas en el árbol.
tree-remove = ¿Quitar el vínculo familiar con { $name }?
tree-role-parent = Padre o madre
tree-role-child = Hijo
tree-role-partner = Pareja
tree-role-sibling = Hermano
tree-role-half-sibling = Medio hermano
tree-role-adoptive-parent = Padre adoptivo
tree-role-adoptive-child = Hijo adoptivo
tree-role-step-parent = Padrastro o madrastra
tree-role-step-child = Hijastro
viewer-who = ¿Quién sale en esta foto?
viewer-who-empty = Nadie etiquetado en esta foto está todavía en el árbol.
viewer-relate = Añadir al árbol
life-birth = Nacimiento
life-birth-place = Nacimiento en { $place }
life-death = Fallecimiento
life-death-place = Fallecimiento en { $place }
life-marriage = Con { $name }
life-separation = Separación de { $name }
life-child = Nacimiento de { $name }
life-move = Traslado a { $place }
life-event = Acontecimiento
people-links = Vínculos familiares
people-links-partners = Parejas
people-links-parents = Padres
people-links-children = Hijos
people-links-siblings = Hermanos
people-residences = Lugares donde vivió
people-residence-place = Lugar
people-residence-year = Año
people-residence-add = Añadir un lugar
timeline-age = { $age } años
settings-me = Soy yo
settings-me-pick = Elegir quién soy
settings-me-clear = Quitar quién soy
error-relationship-cycle = Eso haría que alguien fuera su propio antepasado.
error-relationship-exists = Ese parentesco ya está guardado.
error-relationship-invalid = Esas personas no se pueden vincular así.
