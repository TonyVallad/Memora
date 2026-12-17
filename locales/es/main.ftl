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
