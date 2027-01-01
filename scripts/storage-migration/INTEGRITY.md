# Contrôle d'intégrité

Pour chaque objet copié, le programme :
1. télécharge le flux Storage privé dans un fichier temporaire ;
2. calcule SHA-256 et compte les octets pendant le flux ;
3. compare la taille reçue à la taille Storage lorsqu'elle est fournie ;
4. déplace atomiquement le fichier dans `objects/<bucket>/<clé>` ;
5. relit le fichier local et compare son SHA-256 au flux téléchargé ;
6. inscrit le résultat et les métadonnées Storage dans le manifeste JSONL.

Les sources Supabase restent inchangées. Un objet en erreur est journalisé et pourra être retenté.
