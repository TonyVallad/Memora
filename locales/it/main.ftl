app-name = Memora

## Navigation

nav-home = Home
nav-gallery = Galleria
nav-events = Eventi
nav-albums = Album
nav-map = Mappa
nav-people = Persone
nav-tree = Albero genealogico
nav-import = Importa
nav-settings = Impostazioni
section-not-available = Questa sezione non è ancora disponibile.

## Library setup

library-setup-title = Benvenuto in Memora
library-setup-intro = Scegli una cartella per la tua libreria di foto. Memora vi copia le foto importate e le mantiene organizzate.
library-setup-choose = Scegli la cartella della libreria
library-missing-title = Cartella della libreria non trovata
library-missing-body = Impossibile trovare la cartella della libreria { $path }. Se si trova su un disco esterno, collegalo e riprova, oppure scegli un'altra cartella.
library-locked-title = Libreria già aperta
library-locked-body = Questa libreria è già aperta da { $user } su { $machine }. Chiudi Memora su quel computer, poi riprova.
library-locked-body-unknown = Questa libreria è già aperta in un'altra finestra di Memora. Chiudila, poi riprova.
library-failed-title = Impossibile aprire la libreria
library-failed-body = Impossibile aprire la libreria { $path }.
retry = Riprova
choose-another-folder = Scegli un'altra cartella
cancel = Annulla
loading = Caricamento…

## Profiles

profile-picker-title = Chi sta usando Memora?
profile-first-title = Crea il tuo profilo
profile-first-intro = Ogni persona che usa Memora su questo computer può avere il proprio profilo, con la propria lingua, il proprio tema e il proprio punto di vista nell'albero genealogico.
profile-name-label = Nome
profile-create = Crea profilo
profile-add = Aggiungi profilo
profile-switch = Cambia profilo
sidebar-me-set = Indica chi sei
sidebar-me-set-hint = Scegliti dall'elenco delle persone.

## Settings

settings-personal = Impostazioni personali
settings-personal-hint = Queste impostazioni valgono solo per il tuo profilo.
settings-language = Lingua
settings-language-system = Lingua di sistema
settings-theme = Tema
settings-tree-zoom = Zoom dell'albero
settings-tree-zoom-cursor = Verso il cursore
settings-tree-zoom-center = Dal centro
settings-tree-in-profiles = Nei profili
settings-tree-page = Pagina Albero
settings-tree-general = Generale
settings-tree-default-view = Vista predefinita
settings-tree-default-generations = Generazioni predefinite
settings-tree-depth-hint = Quanto lontano arriva l'albero genealogico nella pagina di una persona. Tutti segue la famiglia finché è collegata.
settings-family-tree-depth-hint = Quanto lontano arriva la pagina Albero all'apertura. Tutti segue la famiglia finché è collegata.
settings-tree-show-partners = Mostra i partner dei familiari per impostazione predefinita
settings-tree-show-partner = Mostra la famiglia del partner per impostazione predefinita
settings-sibling-order = Ordine dei fratelli
settings-sibling-oldest = Dal più grande al più piccolo
settings-sibling-youngest = Dal più piccolo al più grande
settings-tab-general = Generale
settings-tab-library = Biblioteca
settings-tab-people = Persone
settings-tab-tree = Albero
settings-tab-keywords = Parole chiave
settings-theme-dark = Scuro
settings-theme-light = Chiaro
settings-open-tab = All'apertura di un album o di un evento
settings-profile-tab = All'apertura di un profilo
settings-profile-name = Nome del profilo
settings-save = Salva
settings-profiles = Profili utente
settings-profiles-hint = Tutti i profili condividono le stesse foto, persone e albero genealogico.
settings-profile-current = attuale
settings-profile-delete = Elimina
settings-profile-delete-confirm = Eliminare «{ $name }»? Vengono rimosse solo le sue impostazioni personali. Le foto e gli altri dati della libreria vengono conservati.
settings-profile-delete-yes = Elimina profilo
settings-library = Libreria
settings-library-folder = Cartella della libreria
settings-library-change = Scegli un'altra cartella per la libreria
library-not-empty-title = Questa cartella non è vuota
library-not-empty-body = Memora funziona meglio con una cartella vuota. I file già presenti non faranno parte della libreria. Per aggiungerli, importali.
library-not-empty-continue = Usa comunque questa cartella

## Pictures

picture-count = { $count ->
    [one] 1 foto
   *[other] { $count } foto
}
thumbnail-unavailable = Nessuna anteprima
date-undated = Senza data
date-decade = Anni { $decade }
home-empty = La tua libreria è vuota. Importa delle foto per iniziare.
home-recent-title = Importate di recente
gallery-empty = Ancora nessuna foto.

## Import

import-intro = Memora copia le foto nella cartella della libreria e le organizza per data ed evento. I file originali non vengono modificati.
import-folder = Importa cartelle…
import-files = Importa file…
import-file-filter = Foto
import-drop-hint = Puoi anche trascinare foto o cartelle sulla finestra.
import-drop-overlay = Rilascia per importare
import-scanning = Ricerca delle foto…
import-progress = { $processed } di { $total } file
import-running-indicator = Importazione… { $processed }/{ $total }
import-cancel = Annulla importazione
import-done-title = Importazione completata
import-cancelled-title = Importazione annullata
import-dismiss = OK
import-stat-imported = { $count ->
    [one] 1 foto importata
   *[other] { $count } foto importate
}
import-stat-duplicates = { $count ->
    [one] 1 foto era già nella libreria
   *[other] { $count } foto erano già nella libreria
}
import-stat-skipped = { $count ->
    [one] 1 file ignorato (non è una foto)
   *[other] { $count } file ignorati (non sono foto)
}
import-stat-failed = { $count ->
    [one] 1 file non è stato importato
   *[other] { $count } file non sono stati importati
}
import-failure-unreadable = Impossibile leggere il file
import-failure-unsupportedFormat = Formato immagine non supportato
import-failure-copyFailed = Impossibile copiare nella libreria
import-failure-copyMismatch = La copia non corrisponde all'originale
import-failure-database = Impossibile salvare nella libreria
import-organize = Album ed eventi
import-role-root = Cartella importata
import-role-sub = Sottocartella
import-as-album = Album
import-as-event = Evento
import-name = Nome
import-date-year = Anno
import-date-month = Mese
import-date-day = Giorno
import-date-suggested = Data suggerita: { $date }
import-target-new = Crea
import-target-existing = Aggiungi a uno esistente
import-album-target = Album
import-event-target = Evento
import-link-event = Collega questo album all'evento principale
import-link-waiting = Crea prima l'evento della cartella principale per collegare questo album.
import-validate = Crea
import-skip = Salta
import-loose = Senza album né evento
import-loose-empty = Ogni foto di questa importazione è in un album o in un evento con nome.
import-continue = Continua
import-back = Indietro
back = Indietro
unsaved-title = Salvare le modifiche?
unsaved-body = Questa pagina ha modifiche non ancora salvate.
unsaved-save = Salva
unsaved-discard = Esci senza salvare
size-preview = Dimensione delle anteprime
size-pictures = Dimensione delle foto
import-tag = Nomi suggeriti
import-people = Persone in questi file
import-people-hint = Questi nomi erano già nelle foto. Aggiungi ognuno, o uniscilo a qualcuno che hai già. Se un nome è diverso, scegli quale valore tenere.
import-people-count = { $count ->
    [one] In { $count } foto
   *[other] In { $count } foto
}
import-people-order = Ordine del nome
import-people-person = Persona
import-people-new = Aggiungi come nuova persona
import-people-given = Nome
import-people-family = Cognome
import-people-display = Nome mostrato
import-people-keep = Tieni «{ $value }»
import-people-from-file = Dal file: «{ $value }»
import-people-blank = Vuoto
import-people-save = Salva questa persona
import-people-skip = Salta
import-people-capitalize = Maiuscola alla prima lettera
import-tag-title = Indica le persone in queste foto
import-tag-hint = Conferma o rifiuta un suggerimento. Nella pagina successiva indichi qualcuno a mano.
import-tag-manual = Indica qualcuno a mano
import-tag-manual-hint = Apri una foto e indica le persone.
import-tag-back = Torna ad album ed eventi
import-tag-done = Fatto
import-tag-empty = Nessun nome suggerito per ora.
import-tag-scanning = Ricerca dei volti…
import-recap-title = Riepilogo
import-recap-pictures = { $count ->
    [one] 1 foto in questa importazione
   *[other] { $count } foto in questa importazione
}
import-recap-open = { $count ->
    [one] 1 cartella ancora da confermare
   *[other] { $count } cartelle ancora da confermare
}
import-recap-loose = { $count ->
    [one] 1 foto senza album né evento
   *[other] { $count } foto senza album né evento
}
import-recap-confirmed = { $count ->
    [one] 1 volto indicato
   *[other] { $count } volti indicati
}
import-recap-suggested = { $count ->
    [one] 1 nome ancora suggerito
   *[other] { $count } nomi ancora suggeriti
}
event-empty = Nessun evento con nome, per ora.
event-back = Tutti gli eventi

## Errors

error-invalid-profile-name = Inserisci un nome da 1 a { $max } caratteri.
error-profile-name-taken = Esiste già un profilo con questo nome.
error-database-too-new = Questa libreria è stata creata con una versione più recente di Memora. Aggiorna Memora per aprirla.
error-generic = Si è verificato un errore. Riprova.
error-import-running = È già in corso un'importazione. Attendi che finisca o annullala.
error-import-source-inside-library = Queste foto si trovano già nella cartella della libreria. Scegli foto da un'altra posizione.
error-rescan-running = È in corso il controllo della cartella della libreria. Attendi che finisca o annullalo.
error-not-found = Questo elemento non esiste più. La vista verrà aggiornata.
error-event-folder-taken = Un altro evento usa già la cartella { $folder }. Scegli un altro nome o un'altra data.
error-invalid-date = Questa data non esiste.

## Picture details and editing

details-title = Dettagli
details-close = Chiudi
details-edit = Modifica
details-date = Data
details-time = Ora
details-description = Descrizione
details-keywords = Parole chiave
details-keywords-hint = Separa le parole chiave con virgole
details-place = Luogo
details-place-location = Posizione (via, edificio…)
details-place-city = Città
details-place-region = Regione
details-place-country = Paese
details-gps = Posizione GPS
details-latitude = Latitudine
details-longitude = Longitudine
details-camera = Fotocamera
details-files = File
details-not-set = Non indicato
date-precision = Precisione della data
date-precision-day = Giorno esatto
date-precision-month = Mese
date-precision-year = Anno
date-precision-decade = Decennio
date-precision-unknown = Sconosciuta
date-month = Mese
date-year = Anno
edit-error-invalidDate = Inserisci una data completa oppure scegli «Sconosciuta».
edit-error-invalidGps = Inserisci una latitudine tra -90 e 90 e una longitudine tra -180 e 180, oppure lascia vuoti entrambi.
event-edit = Modifica
event-edit-title = Modifica evento
event-edit-tab-event = Evento
event-edit-tab-pictures = Tutte le foto
event-edit-label = Nome
event-edit-hint = Le foto con la stessa data dell'evento prendono la sua nuova data. La cartella dell'evento viene rinominata di conseguenza.
event-location = Luogo
event-location-current = Luogo attuale
event-location-clear = Rimuovi il luogo
event-location-hint = Salvato solo sull'evento. Le foto che hanno già un luogo lo mantengono. Quelle senza vengono mostrate qui, e questo luogo non viene scritto nei loro file.
bulk-apply = Cambia su ogni foto
bulk-edit-hint = { $count ->
    [one] I campi selezionati vengono modificati sulla foto di questo evento. Un valore vuoto cancella il campo.
   *[other] I campi selezionati vengono modificati su tutte le { $count } foto di questo evento. Un valore vuoto cancella il campo.
}
bulk-keywords-add = Aggiungi parole chiave
bulk-keywords-remove = Rimuovi parole chiave
bulk-edit-result = { $edited } modificate, { $unchanged } invariate, { $failed } non riuscite.
bulk-edit-save = { $count ->
    [one] Applica a 1 foto
   *[other] Applica a { $count } foto
}

## Metadata settings and rescan

settings-metadata = Informazioni delle foto
settings-metadata-writing = Dove vengono salvate le modifiche
settings-metadata-writing-inFile = Nei file delle foto (consigliato)
settings-metadata-writing-sidecarOnly = In file .xmp accanto alle foto
settings-metadata-writing-databaseOnly = Solo in Memora
settings-metadata-writing-inFile-hint = Date, luoghi, descrizioni e parole chiave viaggiano con le foto e altri programmi possono leggerli. L'immagine non viene mai modificata.
settings-metadata-writing-sidecarOnly-hint = I file delle foto non vengono mai toccati. Conserva i file .xmp insieme alle foto quando le copi.
settings-metadata-writing-databaseOnly-hint = Le modifiche vengono conservate solo nel database di Memora e vanno perse se viene ricostruito dai file.
settings-rescan = Controlla la cartella della libreria
settings-rescan-hint = Aggiorna Memora dopo che foto della cartella della libreria sono state aggiunte, spostate, modificate o eliminate con altri programmi.
rescan-scanning = Elenco dei file…
rescan-cancelled = Controllo annullato.
rescan-result = Libreria controllata: { $updated } aggiornate, { $moved } spostate, { $added } aggiunte, { $removed } rimosse.
rescan-failed = { $count ->
    [one] Non è stato possibile leggere 1 file.
   *[other] Non è stato possibile leggere { $count } file.
}
home-changes = Alcune foto della cartella della libreria sono state modificate fuori da Memora ({ $changed } modificate, { $added } nuove, { $missing } mancanti).
home-changes-rescan = Aggiorna ora

## Viewer and versions

viewer-title = Foto
viewer-back = Indietro
viewer-previous = Precedente
viewer-next = Successiva
viewer-names = Nomi
viewer-compare = Confronta
viewer-mode-side = Affiancate
viewer-mode-slider = Cursore
viewer-mode-fade = Dissolvenza
viewer-mode-toggle = Alterna
viewer-zoom-linked = Zoom collegato
viewer-zoom-independent = Zoom indipendente
viewer-magnifier = Lente
viewer-details = Dettagli
viewer-people = Persone
viewer-align = Allinea le versioni
viewer-align-adjust = Regola l'allineamento
viewer-align-hint = Trascina per spostare questa versione. La rotella ne cambia la scala.
viewer-align-save = Salva l'allineamento
viewer-align-reset = Reimposta
viewer-people-empty = Nessuno è ancora taggato in questa foto.
viewer-people-rescan = Cerca di nuovo i volti
viewer-people-detect = Sensibilità del rilevamento
viewer-people-detect-hint = Un numero più basso trova più volti, anche forme che non lo sono.
viewer-people-tag = Assegna
viewer-keys = I tasti freccia cambiano foto. F alterna. N nomi. H data e risoluzione. + e − ingrandiscono. 0 adatta. M lente. C cambia il confronto. Esc chiude.
version-add = Aggiungi versione
version-kind-original = Originale
version-kind-restored = Restaurata
version-kind-colorized = Colorata
version-kind-upscaled = Ingrandita
version-kind-cropped = Ritagliata
version-kind-edited = Modificata
version-kind-other = Altra
version-primary = Mostrata nella galleria
version-make-primary = Mostra nella galleria
version-remove = Rimuovi
version-remove-yes = Rimuovi questa versione
version-remove-body = Rimuovere la versione { $kind } dalla biblioteca? L'originale resta e il file da cui è stata importata non viene eliminato.
version-add-title = Aggiungi una versione
version-add-kind = Tipo
version-add-tool = Strumento
version-add-notes = Note
version-add-primary = Mostra questa versione nella galleria
version-add-save = Aggiungi versione
near-title = Versioni possibili
near-body = Queste foto appena importate somigliano a foto già nella libreria. Scegli quale resta l'originale. L'altra può ricevere un suffisso di file, poi essere collegata come versione o restare separata.
near-distance = Differenza { $distance }
near-size = { $width } × { $height }
near-size-unknown = Dimensioni sconosciute
near-original = Originale
near-name = Suffisso del file
near-name-placeholder = HD
near-link = Collega come versione
near-dismiss = Tieni separate
error-cannot-remove-original = La versione originale resta nella libreria.
error-picture-has-several-versions = Questa foto ha già più versioni, quindi non può essere collegata come unica versione di un'altra foto.
error-image-already-in-library = Questa foto è già nella libreria.
error-invalid-version-kind = Scegli un tipo di versione diverso da originale.
error-unsupported-picture = Questo file non è una foto supportata.
error-face-scan-running = Memora sta ancora cercando i volti.
error-person-not-found = Questa persona non è più nella libreria.
error-face-not-found = Questo volto non è più nella foto.
error-invalid-person-name = Inserisci un nome di al massimo 80 caratteri.
error-invalid-face-box = Disegna il riquadro dentro la foto.
people-empty = Non c'è ancora nessuno nella libreria. I volti con un nome compaiono qui.
people-review = Suggerimenti
people-review-empty = Nessun suggerimento da controllare.
people-clusters = Volti simili
people-clusters-empty = Nessun gruppo di volti simili senza nome.
people-alone = Volti singoli
people-alone-empty = Nessun volto singolo senza nome.
people-pictures = { $count ->
    [one] { $count } foto
   *[other] { $count } foto
}
people-new = Nuova persona
people-back = Tutte le persone
people-close = Chiudi
people-tab-gallery = Galleria
people-tab-information = Informazioni
people-tab-tree = Albero genealogico
viewer-people-untagged = Non ancora identificati
people-tab-people = Persone
people-together-empty = Non compare ancora in foto con qualcun altro.
people-save = Salva
people-delete = Elimina questa persona
people-delete-confirm = Eliminare { $name }? I volti restano nelle foto, senza nome.
people-display-name = Nome
people-given = Nome e secondi nomi
people-family = Cognome
people-maiden = Cognome da nubile
people-nicknames = Soprannomi, separati da virgole
people-nickname = Soprannome
people-gender = Genere
people-gender-none = Sconosciuto
people-gender-female = Donna
people-gender-male = Uomo
people-gender-other = Altro
people-status = Stato
people-status-living = Vivente
people-status-deceased = Deceduto
people-status-unknown = Sconosciuto
people-birth = Nascita
people-death = Morte
people-date-unknown = Sconosciuto
people-date-type = GG/MM/AAAA
people-date-pick = Apri calendario
people-date-done = Fatto
people-date-label = Data
people-choose-photo = Fai clic su una foto per usarla come foto del profilo.
people-year = Anno
people-month = Mese
people-day = Giorno
people-place = Luogo
people-required = Obbligatorio
date-use-year = Solo l'anno
date-use-month = Solo il mese
people-notes = Note
people-me = Sono io
people-me-clear = Non sono io
people-crops = Ritagli del volto
people-full = Foto intere
people-profile-face = Usa come foto del profilo
people-unknown = Sconosciuto
people-confirm = Sì, questa persona
people-tag-manual = Assegna a mano
people-reject = Non è questa persona
people-remove = Rimuovi volto
people-remove-confirm = Rimuovere questo volto rilevato? Sparirà dai suggerimenti e dalla foto.
people-clear = Rimuovi nome
people-open = Apri
people-name-cluster = Nome per questi volti
people-select-all = Seleziona tutto
people-selected = { $count } selezionati
people-add-face = Disegna un volto
people-add-face-hint = Trascina un riquadro intorno al volto.
people-attention-unknown = { $count ->
    [one] { $count } volto non ha un nome
   *[other] { $count } volti non hanno un nome
}
people-attention-suggested = { $count ->
    [one] { $count } suggerimento da controllare
   *[other] { $count } suggerimenti da controllare
}
people-attention-clusters = { $count ->
    [one] { $count } gruppo di volti simili
   *[other] { $count } gruppi di volti simili
}
people-attention-alone = { $count ->
    [one] { $count } volto singolo senza nome
   *[other] { $count } volti singoli senza nome
}
people-attention-open = Controlla
settings-faces = Volti
settings-faces-threshold = Quanto deve essere sicuro un suggerimento
settings-faces-threshold-tip = Un numero più alto chiede una somiglianza più forte prima di proporre un volto come qualcuno già nominato.
settings-faces-threshold-range = 0.1–0.95. Valore predefinito: 0.36.
settings-faces-seed = Seme di raggruppamento
settings-faces-seed-tip = Cambiare questo numero raggruppa in modo diverso i volti senza nome. Lo stesso numero dà sempre gli stessi gruppi.
settings-faces-seed-range = 1 o più. Valore predefinito: 1.
settings-faces-margin = Spazio intorno a un volto
settings-faces-margin-hint = 1 resta vicino al volto. Un numero più alto mostra più foto intorno.
settings-faces-margin-range = 1–3. Valore predefinito: 1.6.
settings-faces-detect = Punteggio minimo di un volto
settings-faces-detect-hint = Più basso, più volti vengono tenuti.
settings-faces-detect-range = 0.3–0.95. Valore predefinito: 0.8.
settings-reset = Ripristina
settings-open-tab-tip = La prima scheda mostrata quando si apre un album o un evento.
settings-profile-tab-tip = La prima scheda mostrata quando si apre il profilo di una persona.
settings-tree-zoom-tip = La rotella può ingrandire verso il cursore, o lasciare fermo il centro dell'albero.
settings-tree-view-tip = La vista con cui si apre la pagina dell'albero genealogico.
settings-tree-profile-view-tip = La vista con cui si apre l'albero genealogico nel profilo di una persona.
settings-sibling-order-tip = I fratelli sull'albero sono ordinati per data di nascita.
settings-me-tip = I legami come «tuo padre» sono calcolati a partire da questa persona.
settings-metadata-writing-tip = Dove vengono salvate date, luoghi, descrizioni e parole chiave.
settings-faces-hint = I volti vengono riconosciuti su questo computer. Non viene inviato nulla altrove.
settings-faces-find = Cerca volti
face-scan-running = Ricerca dei volti ({ $processed } / { $total })
face-match-running = Confronto con i volti conosciuti ({ $processed } / { $total })
people-review-matching = Confronto con i volti che hai già indicato…
file-write-people = Aggiornamento dei nomi nelle foto ({ $processed } / { $total })
file-write-metadata = Aggiornamento delle foto ({ $processed } / { $total })
face-scan-cancel = Interrompi

## Mappa

map-empty = Nessuna foto ha ancora un luogo.
map-strip-resize = Trascina per ridimensionare le foto
map-style-map = Mappa
map-style-satellite = Satellite
map-style-dark = Scuro
map-style-grey = Grigio
map-filters-show = Mostra i filtri
map-filters-hide = Nascondi i filtri
map-search = Cerca un luogo
map-search-empty = Nessun luogo corrispondente.
map-precision = Precisione
map-precision-exact = Esatta
map-precision-city = Città
map-precision-region = Regione
map-precision-country = Paese
map-year-from = Dal
map-year-to = Al
map-include-undated = Includi le foto senza data
map-people = Persone
map-people-placeholder = Filtra per una persona
map-keyword = Parola chiave
map-version = Versione
map-version-any = Qualsiasi versione
map-located = { $count ->
    [one] { $count } foto sulla mappa
   *[other] { $count } foto sulla mappa
}
map-legend-exact = Luogo esatto
map-legend-approximate = Città, regione o paese
map-attribution = © OpenStreetMap
map-attribution-satellite = Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community
map-attribution-dark = Tiles © Esri — Esri, DeLorme, NAVTEQ
map-attribution-grey = Tiles © Esri — Esri, DeLorme, NAVTEQ
error-invalid-location = Questo punto non può essere salvato come luogo.

nav-search = Ricerca
nav-groups = Gruppi
view-grid = Griglia
view-map = Mappa
view-timeline = Cronologia
search-placeholder = Cerca persone, luoghi, date, tag…
search-kind-person = Persona
search-kind-place = Luogo
search-kind-decade = Decennio
search-kind-year = Anno
search-kind-keyword = Tag
search-kind-album = Album
search-kind-version = Versione
search-kind-status = Stato
search-decade = Anni { $year }
search-status-untaggedFaces = Volti senza nome
search-status-noLocation = Senza luogo
search-status-noDate = Senza data
timeline-zoom-decade = Decenni
timeline-zoom-year = Anni
timeline-zoom-month = Mesi
timeline-zoom-day = Giorni
timeline-year = Anno
timeline-month = Mese
timeline-clear-range = Azzera le date
timeline-undated = Senza data ({ $count })
timeline-undated-hint = Trascina una foto su una data per datarla.
timeline-person = Persona
album-name = Nome dell'album
album-create = Crea album
album-empty = Nessun album per ora.
album-rename = Rinomina
album-delete = Elimina album
album-link = Evento collegato
album-link-none = Nessun collegamento
album-link-hint = Collegare un album a un evento non aggiunge le foto di quell'evento. Includi l'evento qui sotto per aggiungerle tutte.
album-events = Eventi inclusi
album-remove-picture = Togli dall'album
album-back = Tutti gli album
album-settings = Impostazioni dell'album
event-settings = Impostazioni dell'evento
collection-description = Descrizione
collection-select = Seleziona foto
collection-selected = { $count } selezionate
collection-cover = Usa come copertina
collection-cover-latest = Usa la foto più recente
collection-remove-event = Togli dall'evento
collection-delete = Elimina dalla libreria
collection-move = Sposta in un evento
collection-move-choose = Scegli un evento
collection-add = Aggiungi a un album
collection-add-choose = Scegli un album
collection-new-album = Nome del nuovo album
collection-people-empty = Nessuno è indicato in queste foto.
collection-person-tags = { $count ->
    [one] { $count } volta
   *[other] { $count } volte
}
album-location = Luogo dell'album
album-location-hint = Usato sulla mappa solo per le foto che non hanno un luogo e il cui evento non ne ha uno. Vince l'album più vecchio. Non viene scritto nelle foto.
album-membership = Album
group-hint = Un gruppo è un insieme di persone con un nome, come colleghi o una classe. I legami di famiglia restano nell'albero.
group-name = Nome del gruppo
group-note = Nota
group-create = Crea gruppo
group-delete = Elimina gruppo
event-end = Data di fine
event-end-hint = Facoltativa. La cartella dell'evento resta nominata con la data di inizio e le date delle foto non cambiano.
event-people = Persone
event-groups = Gruppi
event-assign-hint = Un evento senza foto viene conservato finché è assegnato a qualcuno o incluso in un album.
event-delete = Elimina
delete-title = Eliminare le foto?
delete-album-title = Eliminare questo album?
delete-event-title = Eliminare questo evento?
delete-album-only = Elimina solo l'album
delete-album-pictures = Elimina l'album e le sue foto
delete-event-only = Elimina solo l'evento
delete-event-pictures = Elimina l'evento e le sue foto
delete-album-choice =
    { $count ->
        [one] Questo album contiene { $count } foto.
       *[other] Questo album contiene { $count } foto.
    }
delete-event-choice =
    { $count ->
        [one] Questo evento contiene { $count } foto.
       *[other] Questo evento contiene { $count } foto.
    }
delete-event-keep-note = Le foto che restano tornano nella cartella della propria data.
delete-confirm = Elimina
delete-pictures = { $count ->
    [one] { $count } foto sarà tolta dalla biblioteca, con tutte le versioni.
   *[other] { $count } foto saranno tolte dalla biblioteca, con tutte le versioni.
}
delete-other-albums = Queste foto appartengono anche a: { $names }. Usciranno anche da quegli album.
delete-removed-albums = Questi album contenevano solo questo e saranno rimossi: { $names }.
picture-delete = Elimina foto
keywords-title = Parole chiave
keywords-hint = Rinominare o togliere una parola chiave riscrive i file delle foto.
keywords-rename = Rinomina
keywords-remove = Togli
home-missing-date = { $count ->
    [one] { $count } foto senza data
   *[other] { $count } foto senza data
}
home-missing-location = { $count ->
    [one] { $count } foto senza luogo
   *[other] { $count } foto senza luogo
}
home-untagged = Foto con volti senza nome
home-featured = Persone in evidenza
home-recent-people = Persone appena identificate
home-recent-versions = Nuove versioni
error-invalid-name = Inserisci un nome di al massimo 80 caratteri.
error-import-choice = Questa scelta di importazione non è più disponibile.

## Genealogy

kin-you = Tu
kin-label = { $gender ->
    [female] Tua { $person }
    [male] Tuo { $person }
   *[other] Tuo { $person }
}
kin-with-side = { $side ->
    [paternal] { $label } (lato paterno)
    [maternal] { $label } (lato materno)
   *[other] { $label }
}
kin-adoptive = { $label } (adottivo)
kin-partner-of = Partner di { $who }
kin-in-law = { $person } del tuo partner
kin-noun-parent = { $adoptive ->
    [yes] { $gender ->
        [female] madre adottiva
        [male] padre adottivo
       *[other] genitore adottivo
    }
   *[other] { $gender ->
        [female] madre
        [male] padre
       *[other] genitore
    }
}
kin-noun-child = { $adoptive ->
    [yes] { $gender ->
        [female] figlia adottiva
        [male] figlio adottivo
       *[other] figlio adottivo
    }
   *[other] { $gender ->
        [female] figlia
        [male] figlio
       *[other] figlio
    }
}
kin-noun-sibling = { $half ->
    [yes] { $gender ->
        [female] sorellastra
        [male] fratellastro
       *[other] fratellastro
    }
   *[other] { $gender ->
        [female] sorella
        [male] fratello
       *[other] fratello
    }
}
kin-noun-ancestor = { $greats ->
    [0] { $gender ->
        [female] nonna
        [male] nonno
       *[other] nonno
    }
    [1] { $gender ->
        [female] bisnonna
        [male] bisnonno
       *[other] bisnonno
    }
   *[other] { $gender ->
        [female] trisnonna ({ $greats })
        [male] trisnonno ({ $greats })
       *[other] trisnonno ({ $greats })
    }
}
kin-noun-descendant = { $greats ->
    [0] { $gender ->
        [female] nipote
        [male] nipote
       *[other] nipote
    }
    [1] { $gender ->
        [female] pronipote
        [male] pronipote
       *[other] pronipote
    }
   *[other] { $gender ->
        [female] pronipote ({ $greats })
        [male] pronipote ({ $greats })
       *[other] pronipote ({ $greats })
    }
}
kin-noun-pibling = { $greats ->
    [0] { $gender ->
        [female] zia
        [male] zio
       *[other] zio
    }
    [1] { $gender ->
        [female] prozia
        [male] prozio
       *[other] prozio
    }
   *[other] { $gender ->
        [female] prozia ({ $greats })
        [male] prozio ({ $greats })
       *[other] prozio ({ $greats })
    }
}
kin-noun-nibling = { $greats ->
    [0] { $gender ->
        [female] nipote
        [male] nipote
       *[other] nipote
    }
    [1] { $gender ->
        [female] pronipote
        [male] pronipote
       *[other] pronipote
    }
   *[other] { $gender ->
        [female] pronipote ({ $greats })
        [male] pronipote ({ $greats })
       *[other] pronipote ({ $greats })
    }
}
kin-noun-cousin = { $degree ->
    [1] { $removal ->
        [0] { $gender ->
            [female] cugina
            [male] cugino
           *[other] cugino
        }
        [1] cugino di secondo grado
       *[other] cugino ({ $removal } generazioni)
    }
    [2] { $removal ->
        [0] cugino di 2° grado
        [1] cugino di 2° grado, una generazione
       *[other] cugino di 2° grado ({ $removal } generazioni)
    }
    [3] { $removal ->
        [0] cugino di 3° grado
        [1] cugino di 3° grado, una generazione
       *[other] cugino di 3° grado ({ $removal } generazioni)
    }
   *[other] { $removal ->
        [0] cugino di { $degree }° grado
        [1] cugino di { $degree }° grado, una generazione
       *[other] cugino di { $degree }° grado ({ $removal } generazioni)
    }
}
kin-noun-partner = partner
kin-noun-step-parent = { $gender ->
    [female] matrigna
    [male] patrigno
   *[other] patrigno
}
kin-noun-step-child = { $gender ->
    [female] figliastra
    [male] figliastro
   *[other] figliastro
}
kin-noun-step-sibling = { $gender ->
    [female] sorellastra
    [male] fratellastro
   *[other] fratellastro
}
tree-hourglass = Clessidra
tree-full = Tutta la famiglia
tree-ancestors = Antenati
tree-descendants = Discendenti
tree-generations = Generazioni
tree-generations-all = Tutti
tree-zoom-in = Ingrandisci
tree-zoom-out = Riduci
tree-add-menu = Aggiungi un parente
tree-add-parent = Genitore
tree-add-father = Padre
tree-add-mother = Madre
tree-add-partner = Partner
tree-add-child = Figlio
tree-add-sibling = Fratello o sorella
tree-add-title = Aggiungi { $who }
tree-add-for = Per { $name }
tree-add-create = Crea un nuovo { $who }
tree-add-existing = Scegli dalla libreria
tree-add-suggested = Di questa famiglia
tree-add-change = Scegli qualcun altro
tree-add-clear-pick = Crea una nuova persona
tree-center = Centra l'albero qui
tree-add-new = Una persona nuova
tree-add-biological = Genitore
tree-add-adoptive = Adottivo
tree-add-step = Acquisito
tree-add-full = Fratello o sorella
tree-add-half = Fratellastro
tree-add-start = Insieme dal
tree-add-end = Fino al
tree-union = Unione
tree-union-none = Nessuna unione ufficiale
tree-union-marriage = Matrimonio
tree-union-pacs = PACS
tree-union-year = Anno dell'unione
tree-union-save = Salva
tree-add-save = Salva modifiche
tree-add-save-relation = Salva relazione
tree-add-or = o
tree-add-cancel = Annulla
tree-empty = L'albero è ancora vuoto. Aggiungi un genitore, un partner, un figlio o un fratello, oppure dai un nome a un volto in una foto.
tree-pick = Centrato su
tree-pick-hint = Scegli la persona attorno a cui è costruito l'albero. La ricerca usa il nome, il cognome o il soprannome.
tree-pick-search = Nome, cognome o soprannome
people-search = Cerca persone
tree-view-hint = Quali parenti includere.
tree-open = Apri l'albero completo
tree-collapse = Nascondi
tree-present = Presente
tree-age =
    { $years ->
        [one] { $years } anno
       *[other] { $years } anni
    }
tree-expand = Mostra
tree-export = Esporta GEDCOM
tree-show = Visualizza
tree-settings = Impostazioni dell'albero
tree-show-partners = Partner dei familiari
tree-show-partners-hint = Mostra i coniugi e i partner delle persone nell'albero. Disattiva per vedere solo la linea di sangue.
tree-show-partner = Famiglia del partner
tree-show-partner-hint = Include la linea di sangue dei partner della persona al centro: genitori, fratelli, zii, nipoti e oltre. Disattivato, l'albero resta sulla sua linea di sangue.
tree-calculator = Che rapporto c'è tra due persone?
tree-calculator-from = Prima persona
tree-calculator-to = Seconda persona
tree-calculator-go = Mostra il rapporto
tree-unrelated = Queste due persone non sono collegate nell'albero.
tree-remove = Rimuovere il legame familiare con { $name }?
tree-role-parent = Genitore
tree-role-child = Figlio
tree-role-partner = Partner
tree-role-sibling = Fratello o sorella
tree-role-half-sibling = Fratellastro
tree-role-adoptive-parent = Genitore adottivo
tree-role-adoptive-child = Figlio adottivo
tree-role-step-parent = Patrigno o matrigna
tree-role-step-child = Figliastro
viewer-who = Chi c'è in questa foto?
viewer-who-empty = Nessuno tra le persone segnate in questa foto è ancora nell'albero.
viewer-relate = Aggiungi all'albero
life-birth = Nascita
life-birth-place = Nascita a { $place }
life-death = Morte
life-death-place = Morte a { $place }
life-marriage = Con { $name }
life-separation = Separazione da { $name }
life-child = Nascita di { $name }
life-move = Trasferimento a { $place }
life-event = Evento
people-links = Legami familiari
people-links-partners = Partner
people-links-parents = Genitori
people-links-children = Figli
people-links-siblings = Fratelli
people-residences = Luoghi in cui ha vissuto
people-residence-place = Luogo
people-residence-year = Anno
people-residence-add = Aggiungi un luogo
timeline-age = { $age } anni
settings-me = Sono io
settings-me-pick = Scegli chi sono
settings-me-clear = Rimuovi chi sono
error-relationship-cycle = Qualcuno diventerebbe antenato di se stesso.
error-relationship-exists = Questo legame è già registrato.
error-relationship-invalid = Queste persone non possono essere collegate così.
