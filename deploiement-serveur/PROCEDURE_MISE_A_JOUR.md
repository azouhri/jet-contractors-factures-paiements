# Règle de travail : le portable est la référence

Tout changement se fait d'abord sur le portable, dans `C:\DevOps\MUSTAPHA_JET_CONTROL\JecControl`.
Le serveur ne reçoit que des fichiers venant de ce dossier. Aucune modification faite à la main sur le serveur.

| Dossier du portable | Ce qu'il contient | Sur le serveur |
|---|---|---|
| `backend\`, `frontend\` | code de l'application | dans les images Docker |
| `deploiement-serveur\` | scripts, `docker-compose.yml`, `nginx\`, `outils\`, guides (`archives\` : anciens scripts, jamais copiés) | `C:\JetContractors\` |
| `JetContractors-USB\` (à côté) | copie de `deploiement-serveur\` + `images\` + `.env` (secrets) | ce qui est apporté au serveur |

## Préparer la clé (sur le portable)

1. Modifier les fichiers, lancer les tests, puis `git add -A` et `git commit -m "ce qui a changé"`.
2. Dans `JecControl\deploiement-serveur`, PowerShell :
   `.\preparer-cle-usb.ps1`
   - reconstruit les images `jetcontractors-backend` et `jetcontractors-frontend` depuis le code commité ;
   - les enregistre (avec `postgres:15` et `nginx:alpine`) dans `JetContractors-USB\images\` ;
   - copie scripts, configuration et guides (sans `archives\`) ;
   - **ne remplace jamais** `JetContractors-USB\.env` (il contient les mots de passe du serveur) ;
   - écrit `JetContractors-USB\VERSION.txt` (commit, date, empreinte des images).
   Refuse de s'exécuter si des fichiers ne sont pas commités.
3. Copier `JetContractors-USB` sur la clé.

## Installer une nouvelle version (sur le serveur, sans perte de données)

Copier le dossier de la clé sur le serveur, puis dans PowerShell :

```powershell
Set-ExecutionPolicy -Scope Process Bypass -Force
C:\Chemin\De\La\Cle\mettre-a-jour.ps1
```

Le script sauvegarde la base (`backups\avant_maj_AAAAMMJJ_HHMM.dump`), la configuration et les images
précédentes (`jetcontractors-*:avant-AAAAMMJJ_HHMM`), copie les scripts (le `.env` du serveur est conservé),
charge les nouvelles images, redémarre (la base est mise à jour automatiquement) et lance
`5-verifier-installation.ps1`.

Pour une **installation neuve** (base vide, tout recharger depuis Hypersoft) : `INSTALLATION_NEUVE.md`.

### Retour arrière après une mise à jour

```powershell
cd C:\JetContractors
docker tag jetcontractors-backend:avant-AAAAMMJJ_HHMM jetcontractors-backend:latest
docker tag jetcontractors-frontend:avant-AAAAMMJJ_HHMM jetcontractors-frontend:latest
Copy-Item backups\docker-compose.yml.avant_maj_AAAAMMJJ_HHMM docker-compose.yml -Force
docker compose up -d --force-recreate backend scheduler frontend nginx
```

Si la base a été modifiée par la nouvelle version : `restaurer-base.bat` avec `avant_maj_AAAAMMJJ_HHMM.dump`.

## Vérifier que le portable = le serveur

1. Sur le serveur, dans `C:\JetContractors` : `.\verifier-version.ps1`
   (écrit `C:\JetContractors\backups\inventaire-serveur.txt`, sans aucun mot de passe).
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
