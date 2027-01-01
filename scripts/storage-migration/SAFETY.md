# Garanties de sécurité

- Le script est en lecture seule vis-à-vis de Supabase : uniquement listing et téléchargement.
- Il n'appelle aucune API de suppression, déplacement ou mise à jour Storage.
- Les objets existants dans le répertoire cible sont comparés en SHA-256 ; une différence est conservée en quarantaine avant remplacement.
- Les fichiers téléchargés sont écrits avec permissions 600 dans un répertoire parent 700, hors webroot.
- La copie s'arrête si l'espace libre descend sous 2 Gio.
- Aucun déploiement de l'application n'est déclenché par ce workflow de validation.
