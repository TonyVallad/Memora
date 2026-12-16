app-name = Memora

## Navigation

nav-home = Home
nav-gallery = Galleria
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

## Settings

settings-personal = Impostazioni personali
settings-personal-hint = Queste impostazioni valgono solo per il tuo profilo.
settings-language = Lingua
settings-language-system = Lingua di sistema
settings-theme = Tema
settings-theme-dark = Scuro
settings-theme-light = Chiaro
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

## Errors

error-invalid-profile-name = Inserisci un nome da 1 a { $max } caratteri.
error-profile-name-taken = Esiste già un profilo con questo nome.
error-database-too-new = Questa libreria è stata creata con una versione più recente di Memora. Aggiorna Memora per aprirla.
error-generic = Si è verificato un errore. Riprova.
error-import-running = È già in corso un'importazione. Attendi che finisca o annullala.
error-import-source-inside-library = Queste foto si trovano già nella cartella della libreria. Scegli foto da un'altra posizione.
