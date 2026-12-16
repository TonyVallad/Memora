app-name = Memora

## Navigation

nav-home = Accueil
nav-gallery = Galerie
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

## Settings

settings-personal = Paramètres personnels
settings-personal-hint = Ces paramètres ne s'appliquent qu'à votre profil.
settings-language = Langue
settings-language-system = Langue du système
settings-theme = Thème
settings-theme-dark = Sombre
settings-theme-light = Clair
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

## Errors

error-invalid-profile-name = Saisissez un nom de 1 à { $max } caractères.
error-profile-name-taken = Un profil portant ce nom existe déjà.
error-database-too-new = Cette photothèque a été créée par une version plus récente de Memora. Mettez Memora à jour pour l'ouvrir.
error-generic = Une erreur est survenue. Veuillez réessayer.
error-import-running = Une importation est déjà en cours. Attendez qu'elle se termine ou annulez-la.
error-import-source-inside-library = Ces photos se trouvent déjà dans le dossier de la photothèque. Choisissez des photos situées ailleurs.
