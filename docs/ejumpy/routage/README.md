# E-Jumpy — Routage (OSRM sur Oracle Always Free)

Statut : configuration préparée, non testée sur un serveur réel.

## Étapes (à faire par le propriétaire)
1. Créer une instance : https://cloud.oracle.com/compute/instances (image Ubuntu 22.04 ou 24.04, forme VM.Standard.E2.1.Micro ou Ampere A1).
2. Dans « Initialization script », coller le contenu de `docs/ejumpy/routage/cloud-init.yaml`.
3. Ouvrir le port 5000 : https://cloud.oracle.com/networking/vcns (règle d'entrée TCP 5000).
4. Vérifier : `http://<IP_PUBLIQUE>:5000/route/v1/driving/3.8767,43.6108;3.8767,43.6108` doit répondre `"code":"Ok"`.

## Risques connus
- Le port 5000 est public et sans authentification : à restreindre ou à placer derrière un proxy avant mise en production.
- Le téléchargement de l'extrait et le traitement peuvent prendre plusieurs dizaines de minutes.
