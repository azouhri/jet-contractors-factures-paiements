# Installation neuve sur le serveur (jetpay-server)

Objectif : repartir d'une installation propre dans `C:\JetContractors`, puis charger **toutes** les données
depuis une **copie** des dossiers Hypersoft
(plan comptable, fournisseurs, articles, chantiers, clients, factures ouvertes, paiements, écritures
2024 à 2026). Aucune donnée de démonstration n'est créée.

Durée : 1 h à 1 h 30 (dont environ 20 minutes d'import Hypersoft).
Toutes les commandes se lancent **sur le serveur**, dans une fenêtre **PowerShell**, depuis le dossier
de la clé USB copié sur le serveur (par exemple `C:\Installation-2026-09-18`).

## Contenu de la clé

| Élément | Rôle |
|---|---|
| `images\` | 4 images Docker : `postgres-15`, `nginx-alpine`, `jetcontractors-backend`, `jetcontractors-frontend` |
| `.env` | configuration du serveur (mots de passe, e-mail) : **confidentiel** |
| `.env.modele` | la même configuration sans aucun secret (référence) |
| `docker-compose.yml`, `nginx\` | description des 5 services et du serveur web |
| `0-` à `5-…` | installation neuve, dans l'ordre |
| `copier-hypersoft.ps1` | copie des exercices Hypersoft (l'original est seulement lu) |
| `mettre-a-jour.ps1` | versions suivantes, sans perte de données (`PROCEDURE_MISE_A_JOUR.md`) |
| `demarrer.bat`, `arreter.bat`, `etat.bat`, `journaux.bat` | exploitation courante |
| `sauvegarder-base.bat`, `restaurer-base.bat`, `sauvegarde-complete.ps1` | sauvegardes |
| `acces-reseau.bat`, `lister-adresses.ps1` | accès depuis les postes et par Tailscale |
| `installer-surveillance-docker.bat` | relance automatique de Docker Desktop |
| `tester-email.bat` | e-mail quotidien du DAF, sans envoi |
| `outils\` | contrôle indépendant des chiffres du tableau de bord |
| `docs\` | guide utilisateur, rôles et accès, intégration Hypersoft, exploitation, plan de tests |

## Avant de commencer

1. Copier le dossier de la clé sur le serveur (environ 1 Go), chemin sans espace ni accent.
2. Ouvrir PowerShell **en administrateur** et se placer dans ce dossier :
   `cd C:\Installation-2026-09-18`
3. Autoriser les scripts pour cette fenêtre seulement :
   `Set-ExecutionPolicy -Scope Process Bypass -Force`
4. Noter le **dossier Hypersoft du serveur** : celui qui contient `CRJETC-24`, `CRJETC-25`, `CRJETC-26`
   (chaque dossier de société contient `MV.FIC`). **Rien n'y est jamais écrit** : les trois exercices sont
   copiés dans `C:\JetContractors\hypersoft_source` et l'application ne lit que cette copie. Faire la copie
   quand personne ne saisit dans Hypersoft.
5. Vérifier `.env` : `DAILY_EMAIL_ENABLED=0` pendant l'installation (le remettre à `1` à la fin),
   `HTTP_PORT=80`.
6. Docker Desktop doit être lancé (icône baleine verte). Lancer `0-verifier-prerequis.bat` (clic droit ›
   Exécuter en tant qu'administrateur) : il doit afficher « prérequis OK ».

## Étape 1 — Sauvegarder l'installation actuelle

```powershell
.\1-sauvegarder-ancienne-installation.ps1
```

Sauvegarde l'installation actuelle `C:\JetControl` dans
`C:\JetContractors-sauvegardes\avant-reinstallation-AAAA-MM-JJ_HHMM\` et une archive `.zip` :

- `base.dump` : la base complète (restaurable) ;
- `utilisateurs.csv` : les comptes (adresse, nom, rôles), **sans mot de passe**, pour les recréer ;
- `parametres.csv` : société, comptes bancaires, devises, TVA ;
- `.env`, `docker-compose.yml`, `nginx\`, `media\` (documents), fichiers Hypersoft exportés ;
- `images\` (hors archive) : les images actuelles de l'application, pour un retour arrière.

**Copier l'archive `.zip` sur le portable** (transfert de fichiers AnyDesk) avant de continuer.

## Étape 2 — Supprimer l'ancienne installation

```powershell
.\2-supprimer-ancienne-installation.ps1 -Sauvegarde "C:\JetContractors-sauvegardes\avant-reinstallation-AAAA-MM-JJ_HHMM" -AussiImagesDeBase
```

Le script affiche ce qu'il va supprimer et demande de taper `SUPPRIMER` :

- conteneurs `postgres-db`, `backend`, `scheduler`, `frontend`, `nginx` ;
- la base de données (volume `jetcontrol_pgdata`) ;
- les images `jetcontrol-backend` et `jetcontrol-frontend` (et `postgres:15`, `nginx:alpine` avec `-AussiImagesDeBase`).

`C:\JetControl` n'est pas effacé : il est renommé `C:\JetControl-ancien-AAAA-MM-JJ_HHMM`.
Le script refuse de s'exécuter sans sauvegarde valide.

## Étape 3 — Installer

```powershell
.\3-installer.ps1 -DossierHypersoft "D:\Chemin\Vers\Hypersoft"
```

Le script :

1. copie les scripts et la configuration dans `C:\JetContractors` ;
2. copie `CRJETC-24`, `CRJETC-25` et `CRJETC-26` dans `C:\JetContractors\hypersoft_source`
   (autres exercices : `-Societes CRJETC-25,CRJETC-26`) ;
3. charge les images, démarre les services `jetcontractors-db`, `-backend`, `-scheduler`, `-frontend`,
   `-nginx`, crée la base neuve `jetcontractors` et applique toutes les migrations (il affiche leur nombre
   et vérifie qu'aucune n'est en attente) ;
4. crée les référentiels (rôles, devises, TVA 18 % et 0 %, société JET CONTRACTORS, IFU 3202294147839).

Il demande ensuite le **mot de passe de l'administrateur** `admin@jet-contractors.bj` : le taper deux fois
(il n'est écrit nulle part) et le conserver en lieu sûr.

À la fin, il affiche l'adresse de l'application (par exemple `http://192.168.100.2/`).

## Étape 4 — Charger les données depuis Hypersoft (dans l'application)

Se connecter avec `admin@jet-contractors.bj`, menu **Import Hypersoft** :

1. **Exercice en cours** : saisir `CRJETC-26` (la copie), laisser « Comptabilité seulement » **décoché**, cliquer
   **Analyser**. Lire le résultat (nouveaux comptes, fournisseurs, articles, factures, paiements, écart) et
   le rapport Excel si besoin, puis **Importer**.
2. **Exercices précédents**, pour les comparaisons d'une année sur l'autre : `CRJETC-25`, puis `CRJETC-24`,
   **en cochant « Comptabilité seulement »** : Analyser, puis Importer.

L'ordre compte : l'exercice en cours d'abord (il crée les comptes, fournisseurs et factures), les
exercices précédents ensuite (écritures et soldes uniquement ; ils ne modifient ni fournisseurs ni factures).

Pour recharger plus tard des écritures récentes : relancer
`C:\JetContractors\copier-hypersoft.ps1 -DossierHypersoft "D:\Chemin\Vers\Hypersoft" -Societes CRJETC-26`,
puis Analyser et Importer à nouveau.

Toutes les factures reprises arrivent au statut « Dette comptabilisée » avec la mention « Reprise
Hypersoft » : elles n'ont pas suivi la validation de l'application. Les nouvelles factures seront saisies
dans l'application (voir le Guide d'utilisation, onglet « Échanges avec Hypersoft »).

## Étape 5 — Paramètres définitifs

```powershell
C:\JetContractors\4-finaliser-parametres.ps1
```

Affiche puis applique (après confirmation) : TVA 18 % reliée au compte 445200, société (nom, IFU, ville,
téléphone). Options : `-Adresse "..."`, `-Ifu ...`, `-Telephone "..."`.

Puis dans l'application :

- **Paramètres › Entreprises** : créer chaque compte bancaire réel (numéro, banque, SWIFT, devise) et le
  relier à son compte Hypersoft (521100 BSIC, 521101 à 521103 BIIC) ;
- **Utilisateurs** : créer les comptes des équipes en `@jet-contractors.bj` avec leur rôle (liste de
  l'ancienne installation : `utilisateurs.csv` de la sauvegarde). Chaque personne change son mot de passe
  dans **Profil** à la première connexion.

## Étape 6 — Vérifier

```powershell
C:\JetContractors\5-verifier-installation.ps1 -Dossiers CRJETC-24,CRJETC-25,CRJETC-26
```

- services démarrés et en bonne santé, pages qui répondent ;
- exercices Hypersoft copiés, dossiers importés, nombre de comptes, fournisseurs et factures, TVA, société ;
- utilisateurs : tous en `@jet-contractors.bj`, aucun compte de test ;
- **contrôle indépendant du tableau de bord** : chaque chiffre des 10 onglets est recalculé directement
  depuis les fichiers Hypersoft et comparé à l'application. Résultat attendu : `0 differences`.
  Le contrôle lit la copie `hypersoft_source` : il compare donc exactement ce qui a été importé.
  Le détail est écrit dans `C:\JetContractors\backups\controle-*.txt`.

## Étape 7 — Mise en service

1. `acces-reseau.bat` (en administrateur) : pare-feu et adresse à donner aux équipes.
2. `installer-surveillance-docker.bat`, choix 1 (depuis la session qui fait tourner Docker).
3. `.env` : `DAILY_EMAIL_ENABLED=1`, puis `arreter.bat` et `demarrer.bat` ; `tester-email.bat` pour un essai
   sans envoi.
4. Planifier `sauvegarde-complete.ps1` (chaque jour) et copier les archives hors du serveur.
5. Sur le portable : `git tag serveur-AAAA-MM-JJ`.

## Retour arrière (si l'installation neuve ne convient pas)

1. `arreter.bat` dans `C:\JetContractors` (la nouvelle base est conservée dans Docker).
2. Renommer `C:\JetControl-ancien-AAAA-MM-JJ_HHMM` en `C:\JetControl`.
3. Recharger les anciennes images sauvegardées à l'étape 1, par exemple :
   `docker load -i C:\JetContractors-sauvegardes\avant-reinstallation-AAAA-MM-JJ_HHMM\images\jetcontrol-backend_latest.tar`
   (idem pour `jetcontrol-frontend_latest.tar` ; si `postgres:15` ou `nginx:alpine` ont été supprimées,
   `docker load` des fichiers `postgres-15.tar` et `nginx-alpine.tar` de la clé), puis
   `docker compose up -d` dans `C:\JetControl`.
4. Restaurer la base : copier `base.dump` dans `C:\JetControl\backups\`, puis dans `cmd`, depuis
   `C:\JetControl` : `docker exec -i postgres-db pg_restore -U postgres -d jetcontrol --clean --if-exists < backups\base.dump`

## Exploitation courante

| Besoin | Action |
|---|---|
| Vérifier que tout tourne | `etat.bat` ou `5-verifier-installation.ps1` |
| Voir les erreurs | `journaux.bat` |
| Arrêter / redémarrer | `arreter.bat` / `demarrer.bat` (les données restent dans la base et `media\`) |
| Sauvegarde | `sauvegarde-complete.ps1` (base, configuration, documents) ou `sauvegarder-base.bat` |
| Restauration | `restaurer-base.bat` |
| Mise à jour Hypersoft | `copier-hypersoft.ps1 -DossierHypersoft … -Societes CRJETC-26`, puis menu **Import Hypersoft** (au moins une fois par semaine) |
| Nouvelle version de l'application | `mettre-a-jour.ps1` depuis la nouvelle clé (`PROCEDURE_MISE_A_JOUR.md`) |
| Mot de passe administrateur oublié | `docker compose exec backend python manage.py changepassword admin@jet-contractors.bj` |

### Garder l'application en marche

L'application tourne tant que **Docker Desktop** tourne, c'est-à-dire tant qu'une **session Windows est
ouverte** sur le serveur.

| Action | Effet |
|---|---|
| Fermer la fenêtre Docker (croix) | aucun |
| Verrouiller le poste (Windows+L) | aucun : **à utiliser à la place de la déconnexion** |
| « Quitter Docker Desktop » | **application arrêtée** (relancée par la surveillance en 5 minutes) |
| Se déconnecter de Windows | **application arrêtée** |

### Accès à distance (Tailscale)

| Élément | Valeur |
|---|---|
| Réseau Tailscale | propriétaire `jetcontractors.bj@gmail.com`, approbation des nouveaux utilisateurs activée |
| Serveur | `jetpay-server`, adresse `100.94.45.11` |
| Adresse à distance | `http://jetpay-server/` (ou `http://100.94.45.11/`) |
| Adresse au bureau | `http://192.168.100.2/` |

Ajouter une personne : console Tailscale › Users › Invite users ; la personne installe Tailscale, se
connecte avec son propre compte, un administrateur l'approuve, puis elle ouvre `http://jetpay-server/`.

## Problèmes fréquents

| Symptôme | Solution |
|---|---|
| « Docker n'est pas démarré » | lancer Docker Desktop, attendre l'icône verte |
| « port is already allocated » | le port 80 est pris : `HTTP_PORT=8080` dans `.env`, adresse `http://IP:8080/` |
| Page blanche ou 502 juste après le démarrage | attendre 1 à 2 minutes puis rafraîchir |
| `http://localhost/` ne répond pas | utiliser `http://127.0.0.1/` ou l'adresse IP du serveur |
| `backend` reste `unhealthy` | `journaux.bat` ; le plus souvent `.env` incomplet (`DATABASE_URL`, `SECRET_KEY`) |
| Import Hypersoft : « dossier non partagé » ou exercice absent | lancer `copier-hypersoft.ps1` (les exercices doivent être dans `C:\JetContractors\hypersoft_source`) |
| 3-installer.ps1 : « existe déjà » ou « port 80 déjà utilisé » | les étapes 1 et 2 n'ont pas été faites |
| copier-hypersoft.ps1 : erreur de copie | un fichier est ouvert dans Hypersoft : fermer Hypersoft sur les postes et relancer |
| 4-finaliser-parametres.ps1 : « compte 445200 absent » | importer d'abord l'exercice en cours (étape 4) |
| Contrôle du tableau de bord : différences | la copie a été refaite après l'import : refaire l'import puis le contrôle |
| Connexion impossible depuis un autre poste | `acces-reseau.bat` ; même réseau ; `ALLOWED_HOSTS=*` |

## Docker Desktop : « Virtualization support not detected »

Docker fait tourner les conteneurs Linux de l’application dans une machine virtuelle légère. Ce message signifie que
Windows ne voit pas la virtualisation matérielle du processeur. Le bouton « Sign in » du message ne corrige rien
(il concerne le compte Docker Hub). Lancer d'abord **`0-verifier-prerequis.bat`** en administrateur : il indique
lequel des trois cas s'applique.

### Cas A — serveur physique, virtualisation désactivée dans le BIOS (le plus fréquent)

Redémarrer, entrer dans le BIOS/UEFI (touche F2, F10, Suppr ou Échap selon la marque) et activer :

| Processeur | Option à activer |
|---|---|
| Intel | `Intel Virtualization Technology` / `VT-x` (souvent dans Advanced › CPU Configuration) |
| AMD | `SVM Mode` / `AMD-V` |

Enregistrer, redémarrer, relancer Docker Desktop. Sur les serveurs HP/Dell/Lenovo l'option peut s'appeler
`Virtualization Technology (VTx)` ou se trouver dans *System Configuration › Virtualization Technology*.

### Cas B — le serveur est lui-même une machine virtuelle

Très courant : le « serveur » est une VM VMware, Hyper-V ou Proxmox. Il faut activer la **virtualisation imbriquée**
sur l'hyperviseur, VM éteinte :

| Hyperviseur | Action |
|---|---|
| VMware ESXi / vSphere | Paramètres de la VM › CPU › cocher « Expose hardware assisted virtualization to the guest OS » |
| VMware Workstation | Processeurs › « Virtualize Intel VT-x/EPT or AMD-V/RVI » |
| Hyper-V (sur l'hôte, PowerShell admin) | `Set-VMProcessor -VMName <nom> -ExposeVirtualizationExtensions $true` |
| Proxmox / KVM | Type de processeur de la VM = `host` |

Certains VPS et clouds bas de gamme n'autorisent pas la virtualisation imbriquée : il faut alors une autre machine
(voir cas D).

### Cas C — virtualisation présente mais Windows ne l'utilise pas

En PowerShell **administrateur** :

```
bcdedit /set hypervisorlaunchtype auto
dism /online /enable-feature /featurename:VirtualMachinePlatform /all /norestart
dism /online /enable-feature /featurename:Microsoft-Windows-Subsystem-Linux /all /norestart
```

Redémarrer, puis :

```
wsl --install
wsl --set-default-version 2
```

Relancer Docker Desktop, et dans *Settings › General* cocher « Use the WSL 2 based engine ».
Autres causes possibles sur un serveur d'entreprise : **Credential Guard / Device Guard** activé par stratégie de
groupe, ou un antivirus qui bloque l'hyperviseur ; les désactiver avec l'équipe IT du client.

### Cas D — Windows Server, ou virtualisation impossible

Docker Desktop n'est pas officiellement supporté sur Windows Server. Deux solutions propres :

1. **Docker Engine sur Windows Server 2022+** avec WSL2 (pas d'interface graphique, mêmes commandes
   `docker compose` ; les scripts `.bat` de ce dossier fonctionnent à l'identique).
2. **Héberger l’application sur une machine Linux** (Ubuntu Server par exemple) : installer `docker` et
   `docker compose`, copier le même dossier, puis remplacer les `.bat` par :
   `docker load -i images/*.tar` puis `docker compose up -d`, et les commandes `docker compose exec backend …`
   des scripts d'initialisation et d'import Hypersoft. Le `docker-compose.yml` et le `.env` sont identiques.

Dans les deux cas, les postes des équipes accèdent toujours à l'application par `http://<IP du serveur>/`.

## Ce qui n’est pas dans ce dossier

- le code source (le client reçoit des images prêtes à l'emploi) ;
- pgAdmin (non nécessaire ; la base est accessible avec `docker exec -it postgres-db psql -U postgres jetcontrol`) ;
- un certificat HTTPS : l'application est servie en HTTP sur le réseau local. Pour HTTPS, ajouter les
  certificats dans `nginx/` et le bloc `listen 443` dans `nginx/default.conf`.
