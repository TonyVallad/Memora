app-name = Memora

## Navigation

nav-home = Accueil
nav-gallery = Galerie
nav-events = Événements
nav-albums = Albums
nav-map = Carte
nav-people = Personnes
nav-tree = Arbre généalogique
nav-import = Importer
nav-settings = Paramètres
section-not-available = Cette section n'est pas encore disponible.

## Library setup

library-setup-title = Bienvenue dans Memora
library-setup-intro = Choisissez un dossier pour votre photothèque. Memora y copie les photos importées et les garde organisées.
library-setup-choose = Choisir le dossier de la photothèque
library-missing-title = Dossier de la photothèque introuvable
library-missing-body = Le dossier de la photothèque { $path } est introuvable. S'il se trouve sur un disque externe, branchez-le et réessayez, ou choisissez un autre dossier.
library-locked-title = Photothèque déjà ouverte
library-locked-body = Cette photothèque est déjà ouverte par { $user } sur { $machine }. Fermez Memora sur ce poste, puis réessayez.
library-locked-body-unknown = Cette photothèque est déjà ouverte dans une autre fenêtre Memora. Fermez-la, puis réessayez.
library-failed-title = Impossible d'ouvrir la photothèque
library-failed-body = La photothèque { $path } n'a pas pu être ouverte.
retry = Réessayer
choose-another-folder = Choisir un autre dossier
cancel = Annuler
loading = Chargement…

## Profiles

profile-picker-title = Qui utilise Memora ?
profile-first-title = Créez votre profil
profile-first-intro = Chaque personne qui utilise Memora sur cet ordinateur peut avoir son propre profil, avec sa langue, son thème et son point de vue dans l'arbre généalogique.
profile-name-label = Nom
profile-create = Créer le profil
profile-add = Ajouter un profil
profile-switch = Changer de profil
sidebar-me-set = Indiquer qui vous êtes
sidebar-me-set-hint = Choisissez-vous dans la liste des personnes.

## Settings

settings-personal = Paramètres personnels
settings-personal-hint = Ces paramètres ne s'appliquent qu'à votre profil.
settings-language = Langue
settings-language-system = Langue du système
settings-theme = Thème
settings-tree-zoom = Zoom de l'arbre
settings-tree-zoom-cursor = Vers le curseur
settings-tree-zoom-center = Depuis le centre
settings-tree-in-profiles = Sur les profils
settings-tree-page = Page Arbre
settings-tree-general = Général
settings-tree-default-view = Vue par défaut
settings-tree-default-generations = Générations par défaut
settings-tree-depth-hint = Jusqu'où va l'arbre généalogique sur la page d'une personne. Tout le monde suit la famille tant qu'elle est reliée.
settings-family-tree-depth-hint = Jusqu'où va la page Arbre à l'ouverture. Tout le monde suit la famille tant qu'elle est reliée.
settings-tree-show-partners = Afficher les partenaires des membres de la famille par défaut
settings-tree-show-partner = Afficher la famille du partenaire par défaut
settings-sibling-order = Ordre des frères et sœurs
settings-sibling-oldest = Du plus âgé au plus jeune
settings-sibling-youngest = Du plus jeune au plus âgé
settings-tab-general = Général
settings-tab-library = Bibliothèque
settings-tab-people = Personnes
settings-tab-tree = Arbre
settings-tab-keywords = Mots-clés
settings-theme-dark = Sombre
settings-theme-light = Clair
settings-open-tab = À l'ouverture d'un album ou d'un événement
settings-profile-tab = À l'ouverture d'un profil
settings-profile-name = Nom du profil
settings-save = Enregistrer
settings-profiles = Profils utilisateur
settings-profiles-hint = Tous les profils partagent les mêmes photos, personnes et arbre généalogique.
settings-profile-current = actuel
settings-profile-delete = Supprimer
settings-profile-delete-confirm = Supprimer « { $name } » ? Seuls ses paramètres personnels sont supprimés. Les photos et les autres données de la photothèque sont conservées.
settings-profile-delete-yes = Supprimer le profil
settings-library = Photothèque
settings-library-folder = Dossier de la photothèque
settings-library-change = Choisir un autre dossier de photothèque
library-not-empty-title = Ce dossier n'est pas vide
library-not-empty-body = Memora fonctionne mieux avec un dossier vide. Les fichiers déjà présents ne feront pas partie de votre photothèque. Pour les ajouter, importez-les.
library-not-empty-continue = Utiliser ce dossier quand même

## Pictures

picture-count = { $count ->
    [one] { $count } photo
   *[other] { $count } photos
}
thumbnail-unavailable = Pas d'aperçu
date-undated = Sans date
date-decade = Années { $decade }
home-empty = Votre photothèque est vide. Importez des photos pour commencer.
home-recent-title = Importées récemment
gallery-empty = Aucune photo pour l'instant.

## Import

import-intro = Memora copie les photos dans le dossier de votre photothèque et les classe par date et par événement. Vos fichiers d'origine ne sont pas modifiés.
import-folder = Importer des dossiers…
import-files = Importer des fichiers…
import-file-filter = Photos
import-drop-hint = Vous pouvez aussi glisser des photos ou des dossiers sur la fenêtre.
import-drop-overlay = Déposez pour importer
import-scanning = Recherche des photos…
import-progress = { $processed } fichiers sur { $total }
import-running-indicator = Importation… { $processed }/{ $total }
import-cancel = Annuler l'importation
import-done-title = Importation terminée
import-cancelled-title = Importation annulée
import-dismiss = OK
import-stat-imported = { $count ->
    [one] { $count } photo importée
   *[other] { $count } photos importées
}
import-stat-duplicates = { $count ->
    [one] { $count } photo déjà dans la photothèque
   *[other] { $count } photos déjà dans la photothèque
}
import-stat-skipped = { $count ->
    [one] { $count } fichier ignoré (pas une photo)
   *[other] { $count } fichiers ignorés (pas des photos)
}
import-stat-failed = { $count ->
    [one] { $count } fichier n'a pas pu être importé
   *[other] { $count } fichiers n'ont pas pu être importés
}
import-failure-unreadable = Lecture impossible
import-failure-unsupportedFormat = Format d'image non pris en charge
import-failure-copyFailed = Copie dans la photothèque impossible
import-failure-copyMismatch = La copie ne correspond pas à l'original
import-failure-database = Enregistrement dans la photothèque impossible
import-organize = Albums et événements
import-role-root = Dossier importé
import-role-sub = Sous-dossier
import-as-album = Album
import-as-event = Événement
import-name = Nom
import-date-year = Année
import-date-month = Mois
import-date-day = Jour
import-date-suggested = Date suggérée : { $date }
import-target-new = Créer
import-target-existing = Ajouter à un existant
import-album-target = Album
import-event-target = Événement
import-link-event = Lier cet album à l'événement principal
import-link-waiting = Créez d'abord l'événement du dossier principal pour lier cet album.
import-validate = Créer
import-skip = Ignorer
import-loose = Hors album et hors événement
import-loose-empty = Chaque photo de cet import est dans un album ou un événement nommé.
import-continue = Continuer
import-back = Retour
back = Retour
unsaved-title = Enregistrer les modifications ?
unsaved-body = Cette page a des modifications qui ne sont pas encore enregistrées.
unsaved-save = Enregistrer
unsaved-discard = Quitter sans enregistrer
size-preview = Taille des aperçus
size-pictures = Taille des photos
import-tag = Noms suggérés
import-people = Personnes dans ces fichiers
import-people-hint = Ces noms étaient déjà dans les photos. Ajoutez chacune, ou rattachez-la à quelqu'un que vous avez déjà. Quand un nom diffère, choisissez la valeur à garder.
import-people-count = { $count ->
    [one] Dans { $count } photo
   *[other] Dans { $count } photos
}
import-people-order = Ordre du nom
import-people-person = Personne
import-people-new = Ajouter comme nouvelle personne
import-people-given = Prénom
import-people-family = Nom de famille
import-people-display = Nom affiché
import-people-keep = Garder « { $value } »
import-people-from-file = Depuis le fichier : « { $value } »
import-people-blank = Vide
import-people-save = Enregistrer cette personne
import-people-skip = Ignorer
import-people-capitalize = Majuscule à la première lettre
import-tag-title = Identifier les personnes sur ces photos
import-tag-hint = Confirmez ou refusez une suggestion. La page suivante sert à identifier quelqu'un à la main.
import-tag-manual = Identifier à la main
import-tag-manual-hint = Ouvrez une photo et identifiez les personnes.
import-tag-back = Retour aux albums et événements
import-tag-done = Terminer
import-tag-empty = Pas encore de nom suggéré.
import-tag-scanning = Recherche des visages…
import-recap-title = Récapitulatif
import-recap-pictures = { $count ->
    [one] 1 photo dans cet import
   *[other] { $count } photos dans cet import
}
import-recap-open = { $count ->
    [one] 1 dossier encore à confirmer
   *[other] { $count } dossiers encore à confirmer
}
import-recap-loose = { $count ->
    [one] 1 photo sans album ni événement
   *[other] { $count } photos sans album ni événement
}
import-recap-confirmed = { $count ->
    [one] 1 visage identifié
   *[other] { $count } visages identifiés
}
import-recap-suggested = { $count ->
    [one] 1 nom encore suggéré
   *[other] { $count } noms encore suggérés
}
event-empty = Pas encore d'événement nommé.
event-back = Tous les événements

## Errors

error-invalid-profile-name = Saisissez un nom de 1 à { $max } caractères.
error-profile-name-taken = Un profil portant ce nom existe déjà.
error-database-too-new = Cette photothèque a été créée par une version plus récente de Memora. Mettez Memora à jour pour l'ouvrir.
error-generic = Une erreur est survenue. Veuillez réessayer.
error-import-running = Une importation est déjà en cours. Attendez qu'elle se termine ou annulez-la.
error-import-source-inside-library = Ces photos se trouvent déjà dans le dossier de la photothèque. Choisissez des photos situées ailleurs.
error-rescan-running = Le dossier de la photothèque est en cours de vérification. Attendez la fin ou annulez-la.
error-not-found = Cet élément n'existe plus. L'affichage va être actualisé.
error-event-folder-taken = Un autre événement utilise déjà le dossier { $folder }. Choisissez un autre nom ou une autre date.
error-invalid-date = Cette date n'existe pas.

## Picture details and editing

details-title = Détails
details-close = Fermer
details-edit = Modifier
details-date = Date
details-time = Heure
details-description = Description
details-keywords = Mots-clés
details-keywords-hint = Séparez les mots-clés par des virgules
details-place = Lieu
details-place-location = Endroit (rue, bâtiment…)
details-place-city = Ville
details-place-region = Région
details-place-country = Pays
details-gps = Position GPS
details-latitude = Latitude
details-longitude = Longitude
details-camera = Appareil
details-files = Fichiers
details-not-set = Non renseigné
date-precision = Précision de la date
date-precision-day = Jour exact
date-precision-month = Mois
date-precision-year = Année
date-precision-decade = Décennie
date-precision-unknown = Inconnue
date-month = Mois
date-year = Année
edit-error-invalidDate = Saisissez une date complète, ou choisissez « Inconnue ».
edit-error-invalidGps = Saisissez une latitude entre -90 et 90 et une longitude entre -180 et 180, ou laissez les deux vides.
event-edit = Modifier
event-edit-title = Modifier l'événement
event-edit-tab-event = Événement
event-edit-tab-pictures = Toutes les photos
event-edit-label = Nom
event-edit-hint = Les photos datées comme l'événement prennent sa nouvelle date. Le dossier de l'événement est renommé en conséquence.
event-location = Lieu
event-location-current = Lieu actuel
event-location-clear = Retirer le lieu
event-location-hint = Enregistré sur l'événement seulement. Les photos qui ont déjà un lieu le gardent. Celles qui n'en ont pas sont affichées ici, et ce lieu n'est pas écrit dans leurs fichiers.
bulk-apply = Modifier sur chaque photo
bulk-edit-hint = { $count ->
    [one] Les champs cochés sont modifiés sur la photo de cet événement. Une valeur vide efface le champ.
   *[other] Les champs cochés sont modifiés sur les { $count } photos de cet événement. Une valeur vide efface le champ.
}
bulk-keywords-add = Ajouter des mots-clés
bulk-keywords-remove = Retirer des mots-clés
bulk-edit-result = { $edited } modifiées, { $unchanged } inchangées, { $failed } en échec.
bulk-edit-save = { $count ->
    [one] Appliquer à 1 photo
   *[other] Appliquer à { $count } photos
}

## Metadata settings and rescan

settings-metadata = Informations des photos
settings-metadata-writing = Où vos modifications sont enregistrées
settings-metadata-writing-inFile = Dans les fichiers des photos (recommandé)
settings-metadata-writing-sidecarOnly = Dans des fichiers .xmp à côté des photos
settings-metadata-writing-databaseOnly = Uniquement dans Memora
settings-metadata-writing-inFile-hint = Les dates, lieux, descriptions et mots-clés accompagnent vos photos et d'autres logiciels peuvent les lire. L'image elle-même n'est jamais modifiée.
settings-metadata-writing-sidecarOnly-hint = Les fichiers des photos ne sont jamais touchés. Gardez les fichiers .xmp avec les photos quand vous les copiez.
settings-metadata-writing-databaseOnly-hint = Les modifications ne sont conservées que dans la base de données de Memora et sont perdues si elle est reconstruite à partir des fichiers.
settings-rescan = Vérifier le dossier de la photothèque
settings-rescan-hint = Met Memora à jour après que des photos du dossier de la photothèque ont été ajoutées, déplacées, modifiées ou supprimées avec un autre logiciel.
rescan-scanning = Liste des fichiers…
rescan-cancelled = Vérification annulée.
rescan-result = Photothèque vérifiée : { $updated } mises à jour, { $moved } déplacées, { $added } ajoutées, { $removed } retirées.
rescan-failed = { $count ->
    [one] 1 fichier n'a pas pu être lu.
   *[other] { $count } fichiers n'ont pas pu être lus.
}
home-changes = Des photos du dossier de la photothèque ont été modifiées en dehors de Memora ({ $changed } modifiées, { $added } nouvelles, { $missing } manquantes).
home-changes-rescan = Mettre à jour

## Viewer and versions

viewer-title = Photo
viewer-back = Retour
viewer-previous = Précédente
viewer-next = Suivante
viewer-names = Noms
viewer-compare = Comparer
viewer-mode-side = Côte à côte
viewer-mode-slider = Curseur
viewer-mode-fade = Fondu
viewer-mode-toggle = Bascule
viewer-zoom-linked = Zoom lié
viewer-zoom-independent = Zoom indépendant
viewer-magnifier = Loupe
viewer-details = Détails
viewer-people = Personnes
viewer-align = Aligner les versions
viewer-align-adjust = Ajuster l'alignement
viewer-align-hint = Glissez pour déplacer cette version. La molette change son échelle.
viewer-align-save = Enregistrer l'alignement
viewer-align-reset = Réinitialiser
viewer-people-empty = Personne n'est encore identifié sur cette photo.
viewer-people-rescan = Chercher les visages à nouveau
viewer-people-detect = Sensibilité de la détection
viewer-people-detect-hint = Un nombre plus bas trouve plus de visages, y compris des formes qui n'en sont pas.
viewer-people-tag = Identifier
viewer-keys = Les flèches changent de photo. F bascule. N noms. H date et résolution. + et − zooment. 0 ajuste. M loupe. C change de comparaison. Échap ferme.
version-add = Ajouter une version
version-kind-original = Original
version-kind-restored = Restaurée
version-kind-colorized = Colorisée
version-kind-upscaled = Agrandie
version-kind-cropped = Recadrée
version-kind-edited = Modifiée
version-kind-other = Autre
version-primary = Affichée dans la galerie
version-make-primary = Afficher dans la galerie
version-remove = Retirer
version-remove-yes = Retirer cette version
version-remove-body = Retirer la version { $kind } de la bibliothèque ? L'original reste, et le fichier d'où elle a été importée n'est pas supprimé.
version-add-title = Ajouter une version
version-add-kind = Type
version-add-tool = Outil
version-add-notes = Notes
version-add-primary = Afficher cette version dans la galerie
version-add-save = Ajouter la version
near-title = Versions possibles
near-body = Ces photos nouvellement importées ressemblent à des photos déjà dans la photothèque. Choisissez celle qui reste l'originale. L'autre peut recevoir un suffixe de fichier, puis être liée comme version ou rester séparée.
near-distance = Écart { $distance }
near-size = { $width } × { $height }
near-size-unknown = Taille inconnue
near-original = Originale
near-name = Suffixe du fichier
near-name-placeholder = HD
near-link = Lier comme version
near-dismiss = Garder séparées
error-cannot-remove-original = La version originale reste dans la photothèque.
error-picture-has-several-versions = Cette photo a déjà plusieurs versions, elle ne peut donc pas être liée comme une seule version d'une autre photo.
error-image-already-in-library = Cette photo est déjà dans la photothèque.
error-invalid-version-kind = Choisissez un type de version autre qu'original.
error-unsupported-picture = Ce fichier n'est pas une photo prise en charge.
error-face-scan-running = Memora cherche encore des visages.
error-person-not-found = Cette personne n'est plus dans la photothèque.
error-face-not-found = Ce visage n'est plus dans la photo.
error-invalid-person-name = Saisissez un nom d'au plus 80 caractères.
error-invalid-face-box = Tracez le cadre à l'intérieur de la photo.
people-empty = Personne n'est encore dans la photothèque. Les visages nommés apparaissent ici.
people-review = Suggestions
people-review-empty = Aucune suggestion à vérifier.
people-clusters = Visages semblables
people-clusters-empty = Aucun groupe de visages semblables sans nom.
people-alone = Visages seuls
people-alone-empty = Aucun visage seul sans nom.
people-pictures = { $count ->
    [one] { $count } photo
   *[other] { $count } photos
}
people-new = Nouvelle personne
people-back = Toutes les personnes
people-close = Fermer
people-tab-gallery = Galerie
people-tab-information = Informations
people-tab-tree = Arbre généalogique
viewer-people-untagged = Pas encore identifiés
people-tab-people = Personnes
people-together-empty = Pas encore dans des photos avec quelqu'un d'autre.
people-save = Enregistrer
people-delete = Supprimer cette personne
people-delete-confirm = Supprimer { $name } ? Ses visages restent dans les photos, sans nom.
people-display-name = Nom
people-given = Prénom(s)
people-family = Nom de famille
people-maiden = Nom de jeune fille
people-nicknames = Surnoms, séparés par des virgules
people-nickname = Surnom
people-gender = Genre
people-gender-none = Inconnu
people-gender-female = Femme
people-gender-male = Homme
people-gender-other = Autre
people-status = Statut
people-status-living = Vivant
people-status-deceased = Décédé
people-status-unknown = Inconnu
people-birth = Naissance
people-death = Décès
people-date-unknown = Inconnu
people-date-type = JJ/MM/AAAA
people-date-pick = Ouvrir le calendrier
people-date-done = Terminé
people-date-label = Date
people-choose-photo = Cliquez sur une photo pour l'utiliser comme photo de profil.
people-year = Année
people-month = Mois
people-day = Jour
people-place = Lieu
people-required = Obligatoire
date-use-year = Année seulement
date-use-month = Mois seulement
people-notes = Notes
people-me = C'est moi
people-me-clear = Ce n'est pas moi
people-crops = Visages recadrés
people-full = Photos entières
people-profile-face = Utiliser comme photo de profil
people-unknown = Inconnu
people-confirm = Oui, cette personne
people-tag-manual = Identifier à la main
people-reject = Pas cette personne
people-remove = Retirer le visage
people-remove-confirm = Retirer cette détection de visage ? Elle disparaîtra des suggestions et de la photo.
people-clear = Retirer le nom
people-open = Ouvrir
people-name-cluster = Nom pour ces visages
people-select-all = Tout sélectionner
people-selected = { $count } sélectionnés
people-add-face = Dessiner un visage
people-add-face-hint = Faites glisser un cadre autour du visage.
people-attention-unknown = { $count ->
    [one] { $count } visage n'a pas de nom
   *[other] { $count } visages n'ont pas de nom
}
people-attention-suggested = { $count ->
    [one] { $count } suggestion à vérifier
   *[other] { $count } suggestions à vérifier
}
people-attention-clusters = { $count ->
    [one] { $count } groupe de visages semblables
   *[other] { $count } groupes de visages semblables
}
people-attention-alone = { $count ->
    [one] { $count } visage seul sans nom
   *[other] { $count } visages seuls sans nom
}
people-attention-open = Vérifier
settings-faces = Visages
settings-faces-threshold = Degré de certitude d'une suggestion
settings-faces-threshold-tip = Un nombre plus élevé exige une ressemblance plus forte avant de proposer un visage comme quelqu'un déjà nommé.
settings-faces-threshold-range = 0.1–0.95. Valeur par défaut : 0.36.
settings-faces-seed = Graine de regroupement
settings-faces-seed-tip = Changer ce nombre regroupe autrement les visages sans nom. Le même nombre donne toujours les mêmes groupes.
settings-faces-seed-range = 1 ou plus. Valeur par défaut : 1.
settings-faces-margin = Espace autour d'un visage
settings-faces-margin-hint = 1 reste près du visage. Un nombre plus élevé montre davantage de la photo autour.
settings-faces-margin-range = 1–3. Valeur par défaut : 1.6.
settings-faces-detect = Score minimal d'un visage
settings-faces-detect-hint = Plus bas, plus de visages sont gardés.
settings-faces-detect-range = 0.3–0.95. Valeur par défaut : 0.8.
settings-reset = Réinitialiser
settings-open-tab-tip = Le premier onglet affiché quand un album ou un événement s'ouvre.
settings-profile-tab-tip = Le premier onglet affiché quand le profil d'une personne s'ouvre.
settings-tree-zoom-tip = La molette peut zoomer vers le curseur, ou laisser le milieu de l'arbre fixe.
settings-tree-view-tip = La vue affichée à l'ouverture de la page Arbre généalogique.
settings-tree-profile-view-tip = La vue affichée à l'ouverture de l'arbre généalogique sur le profil d'une personne.
settings-sibling-order-tip = Les frères et sœurs sur l'arbre sont rangés par date de naissance.
settings-me-tip = Les liens comme « votre père » sont calculés à partir de cette personne.
settings-metadata-writing-tip = Où sont enregistrés les dates, lieux, descriptions et mots-clés.
settings-faces-hint = Les visages sont reconnus sur cet ordinateur. Rien n'est envoyé ailleurs.
settings-faces-find = Chercher les visages
face-scan-running = Recherche de visages ({ $processed } / { $total })
face-match-running = Correspondance avec les visages connus ({ $processed } / { $total })
people-review-matching = Correspondance avec les visages déjà identifiés…
file-write-people = Mise à jour des noms dans les photos ({ $processed } / { $total })
file-write-metadata = Mise à jour des photos ({ $processed } / { $total })
face-scan-cancel = Arrêter

## Carte

map-empty = Aucune photo n'a encore de lieu.
map-strip-resize = Glisser pour changer la taille des photos
map-style-map = Carte
map-style-satellite = Satellite
map-style-dark = Sombre
map-style-grey = Gris
map-filters-show = Afficher les filtres
map-filters-hide = Masquer les filtres
map-search = Chercher un lieu
map-search-empty = Aucun lieu correspondant.
map-precision = Précision
map-precision-exact = Exacte
map-precision-city = Ville
map-precision-region = Région
map-precision-country = Pays
map-year-from = De
map-year-to = À
map-include-undated = Inclure les photos sans date
map-people = Personnes
map-people-placeholder = Filtrer par une personne
map-keyword = Mot-clé
map-version = Version
map-version-any = Toutes les versions
map-located = { $count ->
    [one] { $count } photo sur la carte
   *[other] { $count } photos sur la carte
}
map-legend-exact = Lieu exact
map-legend-approximate = Ville, région ou pays
map-attribution = © OpenStreetMap
map-attribution-satellite = Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community
map-attribution-dark = Tiles © Esri — Esri, DeLorme, NAVTEQ
map-attribution-grey = Tiles © Esri — Esri, DeLorme, NAVTEQ
error-invalid-location = Ce point ne peut pas être enregistré comme lieu.

nav-search = Recherche
nav-groups = Groupes
view-grid = Grille
view-map = Carte
view-timeline = Frise
search-placeholder = Chercher des personnes, des lieux, des dates, des mots-clés…
search-kind-person = Personne
search-kind-place = Lieu
search-kind-decade = Décennie
search-kind-year = Année
search-kind-keyword = Mot-clé
search-kind-album = Album
search-kind-version = Version
search-kind-status = État
search-decade = Années { $year }
search-status-untaggedFaces = Visages sans nom
search-status-noLocation = Sans lieu
search-status-noDate = Sans date
timeline-zoom-decade = Décennies
timeline-zoom-year = Années
timeline-zoom-month = Mois
timeline-zoom-day = Jours
timeline-year = Année
timeline-month = Mois
timeline-clear-range = Effacer les dates
timeline-undated = Sans date ({ $count })
timeline-undated-hint = Faites glisser une photo sur une date pour la dater.
timeline-person = Personne
album-name = Nom de l'album
album-create = Créer un album
album-empty = Aucun album pour le moment.
album-rename = Renommer
album-delete = Supprimer l'album
album-link = Événement lié
album-link-none = Aucun lien
album-link-hint = Lier un album à un événement n'ajoute pas les photos de cet événement. Incluez l'événement ci-dessous pour les ajouter toutes.
album-events = Événements inclus
album-remove-picture = Retirer de l'album
album-back = Tous les albums
album-settings = Réglages de l'album
event-settings = Réglages de l'événement
collection-description = Description
collection-select = Sélectionner des photos
collection-selected = { $count } sélectionnée(s)
collection-cover = Utiliser comme couverture
collection-cover-latest = Utiliser la photo la plus récente
collection-remove-event = Retirer de l'événement
collection-delete = Supprimer de la photothèque
collection-move = Déplacer vers un événement
collection-move-choose = Choisir un événement
collection-add = Ajouter à un album
collection-add-choose = Choisir un album
collection-new-album = Nom du nouvel album
collection-people-empty = Personne n'est identifiée sur ces photos.
collection-person-tags = { $count ->
    [one] { $count } fois
   *[other] { $count } fois
}
album-location = Lieu de l'album
album-location-hint = Utilisé sur la carte seulement pour les photos qui n'ont pas de lieu, et dont l'événement n'en a pas non plus. L'album le plus ancien l'emporte. Ce lieu n'est pas écrit dans les photos.
album-membership = Albums
group-hint = Un groupe est un ensemble nommé de personnes, comme des collègues ou une classe. Les liens de famille restent dans l'arbre.
group-name = Nom du groupe
group-note = Note
group-create = Créer un groupe
group-delete = Supprimer le groupe
event-end = Date de fin
event-end-hint = Facultative. Le dossier de l'événement garde le nom de la date de début, et les dates des photos ne changent pas.
event-people = Personnes
event-groups = Groupes
event-assign-hint = Un événement sans photo est conservé tant qu'il est attribué à quelqu'un ou inclus dans un album.
event-delete = Supprimer
delete-title = Supprimer les photos ?
delete-album-title = Supprimer cet album ?
delete-event-title = Supprimer cet événement ?
delete-album-only = Supprimer seulement l'album
delete-album-pictures = Supprimer l'album et ses photos
delete-event-only = Supprimer seulement l'événement
delete-event-pictures = Supprimer l'événement et ses photos
delete-album-choice =
    { $count ->
        [one] Cet album contient { $count } photo.
       *[other] Cet album contient { $count } photos.
    }
delete-event-choice =
    { $count ->
        [one] Cet événement contient { $count } photo.
       *[other] Cet événement contient { $count } photos.
    }
delete-event-keep-note = Les photos conservées retournent dans le dossier de leur propre date.
delete-confirm = Supprimer
delete-pictures = { $count ->
    [one] { $count } photo sera retirée de la bibliothèque, avec toutes ses versions.
   *[other] { $count } photos seront retirées de la bibliothèque, avec toutes leurs versions.
}
delete-other-albums = Ces photos appartiennent aussi à : { $names }. Elles quitteront ces albums aussi.
delete-removed-albums = Ces albums ne contenaient que cela et seront supprimés : { $names }.
picture-delete = Supprimer la photo
keywords-title = Mots-clés
keywords-hint = Renommer ou retirer un mot-clé réécrit les fichiers des photos.
keywords-rename = Renommer
keywords-remove = Retirer
home-missing-date = { $count ->
    [one] { $count } photo sans date
   *[other] { $count } photos sans date
}
home-missing-location = { $count ->
    [one] { $count } photo sans lieu
   *[other] { $count } photos sans lieu
}
home-untagged = Photos avec des visages sans nom
home-featured = Personnes en vue
home-recent-people = Personnes récemment identifiées
home-recent-versions = Nouvelles versions
error-invalid-name = Saisissez un nom d'au plus 80 caractères.
error-import-choice = Ce choix d'import n'est plus disponible.

## Genealogy

kin-you = Vous
kin-label = Votre { $person }
kin-with-side = { $side ->
    [paternal] { $label } (côté paternel)
    [maternal] { $label } (côté maternel)
   *[other] { $label }
}
kin-adoptive = { $label } (par adoption)
kin-partner-of = Partenaire de { $who }
kin-in-law = { $person } de votre partenaire
kin-noun-parent = { $adoptive ->
    [yes] { $gender ->
        [female] mère adoptive
        [male] père adoptif
       *[other] parent adoptif
    }
   *[other] { $gender ->
        [female] mère
        [male] père
       *[other] parent
    }
}
kin-noun-child = { $adoptive ->
    [yes] { $gender ->
        [female] fille adoptive
        [male] fils adoptif
       *[other] enfant adoptif
    }
   *[other] { $gender ->
        [female] fille
        [male] fils
       *[other] enfant
    }
}
kin-noun-sibling = { $half ->
    [yes] { $gender ->
        [female] demi-sœur
        [male] demi-frère
       *[other] demi-frère
    }
   *[other] { $gender ->
        [female] sœur
        [male] frère
       *[other] frère ou sœur
    }
}
kin-noun-ancestor = { $greats ->
    [0] { $gender ->
        [female] grand-mère
        [male] grand-père
       *[other] grand-parent
    }
    [1] { $gender ->
        [female] arrière-grand-mère
        [male] arrière-grand-père
       *[other] arrière-grand-parent
    }
   *[other] { $gender ->
        [female] arrière-grand-mère ({ $greats })
        [male] arrière-grand-père ({ $greats })
       *[other] arrière-grand-parent ({ $greats })
    }
}
kin-noun-descendant = { $greats ->
    [0] { $gender ->
        [female] petite-fille
        [male] petit-fils
       *[other] petit-enfant
    }
    [1] { $gender ->
        [female] arrière-petite-fille
        [male] arrière-petit-fils
       *[other] arrière-petit-enfant
    }
   *[other] { $gender ->
        [female] arrière-petite-fille ({ $greats })
        [male] arrière-petit-fils ({ $greats })
       *[other] arrière-petit-enfant ({ $greats })
    }
}
kin-noun-pibling = { $greats ->
    [0] { $gender ->
        [female] tante
        [male] oncle
       *[other] tante ou oncle
    }
    [1] { $gender ->
        [female] grand-tante
        [male] grand-oncle
       *[other] grand-tante ou grand-oncle
    }
   *[other] { $gender ->
        [female] arrière-grand-tante ({ $greats })
        [male] arrière-grand-oncle ({ $greats })
       *[other] arrière-grand-tante ({ $greats })
    }
}
kin-noun-nibling = { $greats ->
    [0] { $gender ->
        [female] nièce
        [male] neveu
       *[other] nièce ou neveu
    }
    [1] { $gender ->
        [female] petite-nièce
        [male] petit-neveu
       *[other] petite-nièce ou petit-neveu
    }
   *[other] { $gender ->
        [female] arrière-petite-nièce ({ $greats })
        [male] arrière-petit-neveu ({ $greats })
       *[other] arrière-petite-nièce ({ $greats })
    }
}
kin-noun-cousin = { $degree ->
    [1] { $removal ->
        [0] { $gender ->
            [female] cousine
            [male] cousin
           *[other] cousin
        }
        [1] cousin issu de germain
       *[other] cousin ({ $removal } générations d'écart)
    }
    [2] { $removal ->
        [0] cousin au 2e degré
        [1] cousin au 2e degré, une génération d'écart
       *[other] cousin au 2e degré ({ $removal } générations d'écart)
    }
    [3] { $removal ->
        [0] cousin au 3e degré
        [1] cousin au 3e degré, une génération d'écart
       *[other] cousin au 3e degré ({ $removal } générations d'écart)
    }
   *[other] { $removal ->
        [0] cousin au { $degree }e degré
        [1] cousin au { $degree }e degré, une génération d'écart
       *[other] cousin au { $degree }e degré ({ $removal } générations d'écart)
    }
}
kin-noun-partner = partenaire
kin-noun-step-parent = { $gender ->
    [female] belle-mère
    [male] beau-père
   *[other] beau-parent
}
kin-noun-step-child = { $gender ->
    [female] belle-fille
    [male] beau-fils
   *[other] enfant du conjoint
}
kin-noun-step-sibling = { $gender ->
    [female] belle-sœur
    [male] beau-frère
   *[other] beau-frère ou belle-sœur
}
tree-hourglass = Sablier
tree-full = Toute la famille
tree-ancestors = Ancêtres
tree-descendants = Descendants
tree-generations = Générations
tree-generations-all = Tout le monde
tree-zoom-in = Zoom avant
tree-zoom-out = Zoom arrière
tree-add-menu = Ajouter un proche
tree-add-parent = Parent
tree-add-father = Père
tree-add-mother = Mère
tree-add-partner = Partenaire
tree-add-child = Enfant
tree-add-sibling = Frère ou sœur
tree-add-title = Ajouter { $who }
tree-add-for = Pour { $name }
tree-add-create = Créer un nouveau { $who }
tree-add-existing = Choisir dans la bibliothèque
tree-add-suggested = Dans cette famille
tree-add-change = Choisir quelqu'un d'autre
tree-add-clear-pick = Créer une nouvelle personne
tree-center = Centrer l'arbre ici
tree-add-new = Une nouvelle personne
tree-add-biological = Parent
tree-add-adoptive = Adoptif
tree-add-step = Beau-parent
tree-add-full = Frère ou sœur
tree-add-half = Demi-frère ou demi-sœur
tree-add-start = Ensemble depuis
tree-add-end = Jusqu'à
tree-union = Union
tree-union-none = Pas d'union officielle
tree-union-marriage = Mariage
tree-union-pacs = PACS
tree-union-year = Année de l'union
tree-union-save = Enregistrer
tree-add-save = Enregistrer
tree-add-save-relation = Enregistrer le lien
tree-add-or = ou
tree-add-cancel = Annuler
tree-empty = L'arbre est encore vide. Ajoutez un parent, un partenaire, un enfant ou un frère ou une sœur, ou nommez un visage sur une photo.
tree-pick = Centré sur
tree-pick-hint = Choisir la personne autour de laquelle l'arbre est construit. La recherche porte sur le prénom, le nom ou le surnom.
tree-pick-search = Prénom, nom ou surnom
people-search = Rechercher une personne
tree-view-hint = Quels proches inclure.
tree-open = Ouvrir l'arbre complet
tree-collapse = Masquer
tree-present = Présent
tree-age =
    { $years ->
        [one] { $years } an
       *[other] { $years } ans
    }
tree-expand = Afficher
tree-export = Exporter en GEDCOM
tree-show = Affichage
tree-settings = Réglages de l'arbre
tree-show-partners = Partenaires des membres de la famille
tree-show-partners-hint = Afficher les conjoints et partenaires des personnes de l'arbre. Désactiver pour la seule lignée de sang.
tree-show-partner = Famille du partenaire
tree-show-partner-hint = Inclure la lignée des partenaires de la personne centrée : parents, frères et sœurs, oncles, tantes, neveux, nièces, et plus loin. Désactivé, l'arbre reste sur sa lignée.
tree-calculator = Quel est le lien entre deux personnes ?
tree-calculator-from = Première personne
tree-calculator-to = Deuxième personne
tree-calculator-go = Afficher le lien
tree-unrelated = Ces deux personnes ne sont pas liées dans l'arbre.
tree-remove = Retirer le lien familial avec { $name } ?
tree-role-parent = Parent
tree-role-child = Enfant
tree-role-partner = Partenaire
tree-role-sibling = Frère ou sœur
tree-role-half-sibling = Demi-frère ou demi-sœur
tree-role-adoptive-parent = Parent adoptif
tree-role-adoptive-child = Enfant adoptif
tree-role-step-parent = Beau-parent
tree-role-step-child = Bel-enfant
viewer-who = Qui est sur cette photo ?
viewer-who-empty = Personne d'identifié sur cette photo n'est encore dans l'arbre.
viewer-relate = Ajouter à l'arbre
life-birth = Naissance
life-birth-place = Naissance à { $place }
life-death = Décès
life-death-place = Décès à { $place }
life-marriage = Avec { $name }
life-separation = Séparation d'avec { $name }
life-child = Naissance de { $name }
life-move = Installation à { $place }
life-event = Événement
people-links = Liens familiaux
people-links-partners = Partenaires
people-links-parents = Parents
people-links-children = Enfants
people-links-siblings = Frères et sœurs
people-residences = Lieux de vie
people-residence-place = Lieu
people-residence-year = Année
people-residence-add = Ajouter un lieu
timeline-age = { $age } ans
settings-me = C'est moi
settings-me-pick = Choisir qui je suis
settings-me-clear = Effacer qui je suis
error-relationship-cycle = Cela ferait de quelqu'un son propre ancêtre.
error-relationship-exists = Ce lien est déjà enregistré.
error-relationship-invalid = Ces personnes ne peuvent pas être liées ainsi.
