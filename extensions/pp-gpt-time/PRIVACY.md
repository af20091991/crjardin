# Politique de confidentialité — PP - Compteur temps IA

Extension développée par De la graine au jardin (Montpellier).

## Ce qui est mesuré

- Le **temps actif** passé sur les sites chatgpt.com et claude.ai, en secondes, par jour.
- Une activité est comptée seulement si l'onglet est visible et si l'utilisateur a interagi dans les 2 dernières minutes.

## Ce qui n'est jamais collecté

- Le contenu des conversations, les questions, les réponses, les adresses de pages et l'historique de navigation.
- Aucun identifiant publicitaire, aucune donnée de navigation hors de ces deux sites.

## Ce qui est transmis

- Chaque envoi contient : une durée en secondes, un jour, le nom de la source (`gpt` ou `claude-web`) et une description générique.
- Envoi uniquement vers le serveur de Pilot Pro : https://pp.delagraineaujardin.com/api/public/dev-time
- La clé d'accès saisie dans les réglages est stockée localement dans le navigateur et envoyée uniquement à ce serveur, dans un en-tête d'authentification.

## Stockage

- Les durées et la clé sont stockées dans le stockage local de l'extension (`browser.storage.local`). Elles ne sont pas partagées avec des tiers.
- Les données de plus de 14 jours sont supprimées localement.

## Contact

Pour toute question : via le dépôt https://github.com/af20091991/crjardin
