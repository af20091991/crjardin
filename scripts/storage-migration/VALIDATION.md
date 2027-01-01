# Validation automatisée

Le workflow `.github/workflows/storage-migration-validation.yml` vérifie sur Node.js 24 :
- la syntaxe du script de migration avec `node --check` ;
- le démarrage CLI sans accès réseau ni secrets avec `--help`.

Ces tests ne valident pas encore l'accès réel au Storage Supabase, la copie sur o2switch, les empreintes des objets distants, ni l'intégration à l'application. Ces contrôles exigent l'environnement réel et sont explicitement séparés de la validation statique.
