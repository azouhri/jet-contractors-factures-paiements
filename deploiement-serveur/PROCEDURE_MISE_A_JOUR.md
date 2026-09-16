# Règle de travail : le portable est la référence

Tout changement se fait d'abord sur le portable, dans `C:\DevOps\MUSTAPHA_JET_CONTROL\JecControl`.
Le serveur ne reçoit que des fichiers venant de ce dossier. Aucune modification faite à la main sur le serveur.

| Dossier du portable | Ce qu'il contient | Sur le serveur |
|---|---|---|
| `backend\`, `frontend\` | code de l'application | dans les images Docker |
| `deploiement-serveur\` | scripts, `docker-compose.yml`, `nginx\`, guides | `C:\JetControl\` |
| `JetControl-USB\` (à côté) | copie de `deploiement-serveur\` + `images\` + `.env` | ce qui est apporté au serveur |

## Faire un changement

1. Modifier les fichiers sur le portable.
2. Enregistrer la version : `git add -A` puis `git commit -m "ce qui a changé"`.
3. Mettre à jour le dossier USB (sans toucher à `images\` ni `.env`) :
   `robocopy deploiement-serveur ..\JetControl-USB /E /XF .env`
4. Si le code du backend ou du frontend a changé : reconstruire l'image et remplacer le fichier
   dans `JetControl-USB\images\`.
5. Copier sur le serveur (clé USB ou transfert de fichiers AnyDesk), puis appliquer.
6. Vérifier (ci-dessous). Si c'est identique : `git tag serveur-AAAA-MM-JJ`.

## Vérifier que le portable = le serveur

1. Sur le serveur, dans `C:\JetControl` : `.\verifier-version.ps1`
   (écrit `C:\JetControl\backups\inventaire-serveur.txt`, sans aucun mot de passe).
2. Ramener ce fichier sur le portable (transfert de fichiers AnyDesk), par exemple dans
   `C:\DevOps\MUSTAPHA_JET_CONTROL\sauvegardes-serveur\`.
3. Sur le portable, dans `JecControl\deploiement-serveur` :
   `.\verifier-version.ps1 -Comparer ..\..\sauvegardes-serveur\inventaire-serveur.txt`

Le résultat doit être `[OK] Identique`. Sinon, chaque écart est listé :

- `different` : le fichier n'est pas le même des deux côtés ;
- `seulement sur le serveur` : fichier à rapatrier sur le portable (ou à supprimer du serveur) ;
- `seulement sur le portable` : fichier pas encore installé sur le serveur.

Comparés : scripts et configuration, code Python du backend, noms des variables du `.env`.
Non comparés : versions de Python, Postgres et nginx, code compilé du frontend, données.

## Si un dépannage urgent oblige à changer le serveur directement

Reporter le même changement sur le portable le jour même, faire le commit, puis relancer la vérification.
