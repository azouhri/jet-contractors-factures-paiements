# JetControl — Déploiement chez le client, pas à pas

Ce dossier (clé USB) contient **tout** ce qu'il faut pour installer JetControl sur le serveur du client.
Docker Desktop doit déjà être installé et démarré. Aucune connexion Internet n'est nécessaire.

## Contenu du dossier

| Élément | Rôle |
|---|---|
| `images/` | 4 images Docker (`postgres-15`, `nginx-alpine`, `jetcontrol-backend`, `jetcontrol-frontend`) |
| `docker-compose.yml` | description des 5 services (base, backend, planificateur e-mail, frontend, nginx) |
| `.env` | **configuration du serveur** (mots de passe générés, e-mail, Hypersoft) |
| `nginx/` | configuration du serveur web (port 80) |
| `0-verifier-prerequis.bat` | contrôle avant installation : virtualisation, WSL, Docker, mémoire, disque |
| `1-charger-images.bat` → `2-demarrer.bat` → `3-initialiser-donnees.bat` | installation en 3 étapes |
| `importer-hypersoft.bat` | reprise du plan comptable et des fournisseurs depuis un dossier Hypersoft |
| `acces-reseau.bat` | ouvre le pare-feu et affiche l'URL à donner aux équipes (accès depuis les portables) |
| `installer-surveillance-docker.bat` | relance automatiquement Docker Desktop si quelqu'un le quitte |
| `arreter.bat`, `etat.bat`, `journaux.bat` | exploitation courante |
| `sauvegarder-base.bat`, `restaurer-base.bat`, `mettre-a-jour.bat`, `tester-email.bat` | maintenance |
| `docs/` | guide utilisateur, rôles et accès, intégration Hypersoft, exploitation, plan de tests |
| `media/`, `hypersoft_export/`, `hypersoft_dossier/`, `hypersoft_extract/`, `backups/` | dossiers de données (créés vides) |

## 0. Avant de partir chez le client

1. Ouvrir `.env` et vérifier :
   - `DAILY_EMAIL_ENABLED` : `0` pendant les tests, `1` quand le client veut recevoir l'e-mail quotidien ;
   - `EMAIL_PASSWORD` : mot de passe d'application Gmail du compte `jetcontractors.bj@gmail.com` (déjà renseigné) ;
   - `HTTP_PORT` : `80` (mettre `8080` si le serveur a déjà un site sur le port 80).
2. Copier **tout** le dossier sur la clé USB (≈ 700 Mo).

## 1. Installation sur le serveur (≈ 15 minutes)

1. Copier le dossier de la clé vers le serveur, par exemple `C:\JetControl\` (chemin sans accents ni espaces).
2. Vérifier que Docker Desktop est lancé (icône baleine dans la barre des tâches, état « running »).
3. Double-cliquer **`0-verifier-prerequis.bat`** (clic droit › Exécuter en tant qu'administrateur) : il vérifie
   la virtualisation, WSL, Docker, la mémoire et l'espace disque, et affiche la marche à suivre si un point bloque
   (voir section 6). Ne pas continuer tant qu'il n'affiche pas « prérequis OK ».
4. Double-cliquer **`1-charger-images.bat`** : charge les 4 images (2 à 5 minutes).
5. Double-cliquer **`2-demarrer.bat`** : crée la base, exécute les migrations, démarre les services et attend
   que le backend soit prêt. À la fin, tous les services doivent être `running` / `healthy` (`etat.bat`).
6. Ouvrir **http://127.0.0.1/** sur le serveur : la page de connexion s'affiche (utiliser `127.0.0.1` ou l'adresse IP,
   pas `localhost` : avec Docker Desktop, `localhost` passe d'abord par IPv6 et peut rester bloqué).
   Depuis les portables des équipes : `http://<adresse IP du serveur>/`. Pour ouvrir le pare-feu Windows et obtenir
   l'URL à communiquer, lancer **`acces-reseau.bat`** en tant qu'administrateur (à faire une fois, sans rebuild ;
   nginx est déjà publié sur toutes les interfaces du serveur).
7. Double-cliquer **`3-initialiser-donnees.bat`** (une seule fois) : comptes de test + données de référence.

### Comptes créés (mot de passe `test123` pour tous)

| Compte | Rôle | Ce qu'il peut faire |
|---|---|---|
| `admin@jet-contractors.bj` | administrateur | tout, y compris Utilisateurs / Paramètres / Historique d'audit |
| `assistant1@jet-contractors.bj` | assistant | saisit les factures et les avances |
| `accountant1@jet-contractors.bj` | comptable | valide, comptabilise, exporte vers Hypersoft, valide les lots |
| `manager1@jet-contractors.bj` | gestionnaire | approuve factures et avances, référentiels fournisseurs / société |
| `treasury1@jet-contractors.bj` | trésorerie | règlements, lots de paiement, envoi à la banque, avances |

(les comptes `…2@jet-contractors.bj` existent aussi). Le rôle « lecture seule » existe mais aucun compte de test n'est créé pour lui. Détail des droits : `docs/ROLES_ET_ACCES.md`.

> **Avant toute ouverture sur Internet** (Tailscale Funnel ou autre) : changer le mot de passe de l'admin (`docker compose exec backend python manage.py changepassword admin@jet-contractors.bj`) et désactiver les comptes de test, dont le mot de passe `test123` figure dans ce document.

### Données de référence créées

- devises XOF (base), USD, EUR, CNY, TRY, MAD ; taux de TVA 0 / 5 / 10 / 15 / 18 / 20 / 25 % ;
- plan comptable de base à 4 chiffres (remplacé / complété par l'import Hypersoft) ;
- société **Jet Contractors** avec 2 comptes bancaires XOF **fictifs** (BOA, Ecobank) → à corriger dans
  *Paramètres › Entreprises* (numéros réels, SWIFT, et **un compte par devise** : EUR, USD… si des
  virements en devise sont prévus) ;
- 5 fournisseurs et quelques articles d'exemple (peuvent être désactivés après les tests).

## 2. Reprise des données Hypersoft (comptes et fournisseurs réels)

1. Sur le poste de la comptable, copier le dossier comptable Hypersoft en cours (ex. `C:\HYPERSOFT\CRJETC-25`,
   il contient `CG.FIC`, `TI.FIC`, `MV.FIC`…) dans **`hypersoft_dossier\CRJETC-25`** sur le serveur.
   Hypersoft peut rester ouvert ; JetControl ne lit qu'en lecture seule et ne modifie jamais ces fichiers.
2. Double-cliquer **`importer-hypersoft.bat`**, saisir `CRJETC-25`. Le script :
   1. extrait tout le dossier en CSV dans `hypersoft_extract\CRJETC-25\` (plan comptable, journaux, tiers,
      écritures, soldes fournisseurs — utile pour vérifier) ;
   2. simule l'import et écrit `hypersoft_extract\CRJETC-25_simulation.csv` (un compte / fournisseur par ligne) ;
   3. après confirmation, importe : **plan comptable complet** (hiérarchie reconstruite, comptes de détail
      autorisés à l'écriture) et **un fournisseur par sous-compte `4011xxxxxx`** (code = 6 derniers chiffres,
      compte GL par défaut = le sous-compte, devise XOF, 30 jours).
   Test réalisé le 12/09/2026 sur `CRJETC-25` : 1 886 comptes créés, 36 mis à jour, 51 ignorés (classe 9 et
   codes non numériques), 275 fournisseurs créés.
3. Dans JetControl, *Paramètres › Fournisseurs* : compléter, pour les fournisseurs réellement utilisés,
   la devise (EUR, USD…), les coordonnées bancaires (nécessaires pour l'ordre de virement) et les contacts.
   Les fournisseurs étrangers doivent avoir un compte bancaire dans leur devise.
4. Relancer `importer-hypersoft.bat` plus tard pour récupérer les comptes / fournisseurs ajoutés dans Hypersoft
   (les existants sont mis à jour, rien n'est supprimé).

## 3. Démarrer les tests avec le client

1. Changer le mot de passe de `admin@jet-contractors.bj` (Profil), créer les vrais utilisateurs (page Utilisateurs)
   et désactiver les comptes de test quand ils ne servent plus.
2. Dérouler `docs/PLAN_DE_TESTS.md` (par rôle : assistant → comptable → gestionnaire → trésorerie → comptable)
   avec `docs/GUIDE_UTILISATEUR_JETCONTROL.md` sous la main.
3. Essai Hypersoft avec la comptable **sur une copie** du dossier : comptabiliser une facture dans JetControl,
   télécharger le fichier `ACH_…txt` depuis *Documents*, l'importer dans Hypersoft (*Fichier / Importation*),
   lancer *Réparation des fichiers*, contrôler la pièce. Procédure détaillée : `docs/HYPERSOFT_INTEGRATION.md`
   et `docs/EXPLOITATION_PLANIFICATEUR_ET_HYPERSOFT.md`.
4. Si les numéros de comptes par défaut diffèrent du plan réel (`401100`, `445200`, `521100`, `571100`, `409100`,
   `656000`, `756000`) : les modifier dans `.env` (variables `HYPERSOFT_ACCOUNT_*`), puis `arreter.bat` et `2-demarrer.bat`.
5. Fichiers pour Hypersoft : ils apparaissent dans *Documents* et dans `hypersoft_export\`. Pour que la comptable
   les voie directement depuis son poste, mettre `HYPERSOFT_EXPORT_DIR` (dans `.env`) sur un dossier partagé.

## 4. Exploitation courante

| Besoin | Action |
|---|---|
| Vérifier que tout tourne | `etat.bat` (tous `running`, backend/frontend/nginx `healthy`) |
| Voir les erreurs | `journaux.bat` |
| Arrêter / redémarrer | `arreter.bat` / `2-demarrer.bat` (les données restent dans le volume Docker `pgdata` et dans `media\`) |
| Sauvegarde (à planifier chaque jour) | `sauvegarder-base.bat` → `backups\jetcontrol_AAAAMMJJ_HHMM.dump` + copier `media\` |
| Restauration | `restaurer-base.bat` |
| E-mail quotidien au DAF | `DAILY_EMAIL_ENABLED=1` dans `.env`, puis `arreter.bat` + `2-demarrer.bat` ; test sans envoi : `tester-email.bat` |
| Nouvelle version | copier les nouveaux `.tar` dans `images\`, lancer `mettre-a-jour.bat` |
| Redémarrage du serveur | les services redémarrent seuls avec Docker Desktop (`restart: always`) ; Docker Desktop doit être configuré pour démarrer avec Windows |

### Garder l'application en marche

L'application ne tourne que si **Docker Desktop** tourne, et Docker Desktop ne tourne que dans une
**session Windows ouverte**. Consignes pour toute personne qui utilise ce poste :

| Action | Effet sur l'application |
|---|---|
| Fermer la fenêtre Docker avec la croix | aucun (Docker reste dans la zone de notification) |
| Verrouiller le poste (Windows+L) | aucun : **à utiliser à la place de la déconnexion** |
| « Quitter Docker Desktop » (menu de l'icône) | **application arrêtée** |
| Se déconnecter de Windows | **application arrêtée** |
| Terminer Docker dans le gestionnaire des tâches | **application arrêtée** |

`installer-surveillance-docker.bat` (choix 1, depuis la session qui fait tourner Docker, sans droits
administrateur) crée une tâche planifiée qui vérifie toutes les 5 minutes que Docker Desktop tourne et le
relance sinon ; les conteneurs redémarrent alors seuls. Chaque relance est notée dans
`surveillance-docker.log`. Choix 3 : test sans rien exécuter ; choix 2 : retrait.
La surveillance ne peut rien si la session Windows est **fermée** : ne pas se déconnecter.

### Accès à distance (Tailscale)

Les équipes hors du bureau accèdent à l'application par un réseau privé Tailscale, sans rien ouvrir sur
Internet. Mis en place le 16/09/2026.

| Élément | Valeur |
|---|---|
| Réseau Tailscale | propriétaire `jetcontractors.bj@gmail.com`, approbation des nouveaux utilisateurs activée |
| Serveur | `jetpay-server`, adresse `100.94.45.11`, expiration de clé désactivée, « Run unattended » activé |
| Adresse à distance | `http://jetpay-server/` (ou `http://100.94.45.11/`) |
| Adresse au bureau | `http://192.168.100.2/` (inchangée) |
| Pare-feu Windows | règle « jetpay-server HTTP », port 80, tous profils (créée par `acces-reseau.bat` en administrateur) |

Ajouter une personne :

1. Console Tailscale (login.tailscale.com) › Users › **Invite users**, saisir son adresse e-mail.
2. La personne installe Tailscale (tailscale.com/download), se connecte avec **son propre compte** et choisit
   le réseau `jetcontractors.bj@gmail.com`.
3. Un administrateur l'approuve dans **Users**, puis son appareil dans **Machines** si c'est demandé.
4. Elle ouvre `http://jetpay-server/`.

Retirer une personne : Users › menu du compte › Remove user (ses appareils perdent l'accès immédiatement).

Test du 16/09/2026 depuis un portable hors site : page de connexion servie en 0,45 s, liaison directe
serveur ↔ portable (137 ms). L'accès à distance exige que le serveur soit allumé **et** qu'une session
Windows soit ouverte (Docker Desktop).

## 5. Problèmes fréquents

| Symptôme | Cause / solution |
|---|---|
| `2-demarrer.bat` : « port is already allocated » | le port 80 est pris (IIS, Skype…) : mettre `HTTP_PORT=8080` dans `.env`, l'application sera sur `http://IP:8080/` |
| Page blanche ou 502 juste après le démarrage | le frontend met jusqu'à 2 minutes à être prêt ; attendre puis rafraîchir |
| `http://localhost/` ne répond pas alors que `etat.bat` est tout vert | utiliser `http://127.0.0.1/` ou l'adresse IP du serveur (IPv6 `localhost` bloqué par Docker Desktop) |
| « Docker n'est pas démarré » | lancer Docker Desktop, attendre l'icône verte |
| Docker Desktop : **« Virtualization support not detected »** | voir section 6 ci-dessous (le bouton « Sign in » de ce message ne sert à rien ici) |
| `backend` reste `unhealthy` | `journaux.bat` ; le plus souvent `.env` incomplet (`DATABASE_URL`, `SECRET_KEY`) |
| Connexion impossible depuis un autre poste | lancer `acces-reseau.bat` (pare-feu Windows, URL) ; vérifier `ALLOWED_HOSTS` dans `.env` (`*` par défaut) ; même réseau / VLAN ; IP fixe pour le serveur |
| Lenteur / manque de mémoire | Docker Desktop › Settings › Resources : 4 Go de RAM minimum pour la machine virtuelle |
| Mot de passe oublié de l'admin | `docker compose exec backend python manage.py changepassword admin@jet-contractors.bj` |

## 6. Docker Desktop : « Virtualization support not detected »

Docker fait tourner les conteneurs Linux de JetControl dans une machine virtuelle légère. Ce message signifie que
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
2. **Héberger JetControl sur une machine Linux** (Ubuntu Server par exemple) : installer `docker` et
   `docker compose`, copier le même dossier, puis remplacer les `.bat` par :
   `docker load -i images/*.tar` puis `docker compose up -d`, et les commandes `docker compose exec backend …`
   des scripts d'initialisation et d'import Hypersoft. Le `docker-compose.yml` et le `.env` sont identiques.

Dans les deux cas, les postes des équipes accèdent toujours à l'application par `http://<IP du serveur>/`.

## 7. Ce qui n'est PAS dans ce dossier

- le code source (le client reçoit des images prêtes à l'emploi) ;
- pgAdmin (non nécessaire ; la base est accessible avec `docker exec -it postgres-db psql -U postgres jetcontrol`) ;
- un certificat HTTPS : l'application est servie en HTTP sur le réseau local. Pour HTTPS, ajouter les
  certificats dans `nginx/` et le bloc `listen 443` dans `nginx/default.conf`.
