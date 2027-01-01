# Lancement unique sur o2switch

Depuis le Terminal cPanel, télécharger puis lancer ce bootstrap :

```bash
curl --fail --location --silent --show-error \
  https://raw.githubusercontent.com/af20091991/crjardin/feat/o2switch-private-storage-latest-main/scripts/storage-migration/run-on-o2switch.sh \
  -o "$HOME/pp-storage-migration-bootstrap.sh" &&
bash "$HOME/pp-storage-migration-bootstrap.sh"
```

Le script réutilise une configuration de production déjà présente et conforme, ou demande une seule fois la clé service_role avec saisie masquée. Il télécharge l'utilitaire, contrôle sa syntaxe, réalise l'inventaire puis exécute un lot reprenable plafonné à 200 nouveaux objets par défaut (`PP_STORAGE_MAX_NEW` permet d'ajuster la limite). La sortie est visible dans le Terminal et conservée dans un journal horodaté sous `~/pp-private-storage/logs/`, avec un manifeste JSONL et une vérification SHA-256 par objet.

Le bootstrap ne modifie pas les données ou fichiers source Supabase, ne modifie aucune référence SQL et ne déploie pas l'application. Les contrôles applicatifs et la bascule restent une étape séparée.
