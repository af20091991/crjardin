-- Sécurité : btree_gist déplacé hors du schéma public (appliquée en production le 02/01/2027, autorisation explicite).
-- pg_net non déplacé : ses fonctions net.* sont utilisées par 4 déclencheurs (sauvegardes, radar, notifications push).
ALTER EXTENSION btree_gist SET SCHEMA extensions;
