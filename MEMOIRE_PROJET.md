# Mémoire du projet — Factures et paiements Jet Contractors

Document de référence, à lire en premier à chaque reprise du travail.
Dernière mise à jour : **17/09/2026** (commit `5add0b1`).

---

## 1. De quoi il s'agit

Application interne de **Jet Contractors Bénin** pour le circuit des factures fournisseurs :
saisie, validation, approbation, comptabilisation, paiement, plus un tableau de bord de pilotage.
La comptabilité de référence reste **Hypersoft-Comptabilité** ; l'application s'échange des fichiers
avec lui (voir § 6).

**Règle d'affichage : le nom « JetControl » ne doit jamais apparaître pour les utilisateurs.**
L'application s'appelle « Factures et paiements — Jet Contractors ». Les textes de l'interface sont en
français avec accents (fichiers `frontend/public/locales/fr|en/*.json`). Le nom `jetcontrol` ne subsiste
que dans quelques clés techniques internes (`reste_jetcontrol`, `saisies_jetcontrol`) enregistrées dans
d'anciens rapports d'import : ne pas les renommer sans reprise de l'historique.

| Élément | Valeur |
|---|---|
| Serveur client | `jetpay-server` — LAN `192.168.100.2`, Tailscale `100.94.45.11` |
| Installation | `C:\JetContractors` (depuis le 17/09/2026 ; avant : `C:\JetControl`) |
| Adresse au bureau | `http://192.168.100.2/` |
| Adresse à distance | `http://100.94.45.11/` (Tailscale) ; `http://jetpay-server/` si MagicDNS actif |
| Portable (référence) | `C:\DevOps\MUSTAPHA_JET_CONTROL\JecControl` (dépôt git) |
| Clé USB | `C:\DevOps\MUSTAPHA_JET_CONTROL\JetContractors-USB` |
| Copie Hypersoft de test | `C:\DevOps\MUSTAPHA_JET_CONTROL\HYPERSOFT\Hypersoft` (CRJETC-23/24/25) |

---

## 2. Règles de travail (demandées par le client)

1. **Le portable est la référence.** Toute modification se fait ici, puis part vers le serveur.
   Jamais de modification faite à la main sur le serveur sans la reporter le jour même.
2. **Commit git à chaque étape logique**, messages en français.
3. **Demander avant de fabriquer la clé USB** (`preparer-cle-usb.ps1`). Commiter ne demande pas d'accord.
4. **Ne jamais écrire dans le dossier Hypersoft du client.** On en fait une copie et on travaille dessus.
5. **Ne rien supprimer sans sauvegarde et accord** (base, conteneurs, images, dossiers).
6. **Ne pas saisir de mots de passe** : l'utilisateur les tape lui-même (compte administrateur, connexions).
7. Toujours **dire sur quelle machine** une commande s'exécute.
8. Corriger sans supprimer : ce que le tableau de bord affichait déjà doit rester.
9. Tout calcul a des **tests backend** ; la base de test est jetable (`jc-test-db`, port 5439,
   `DATABASE_URL=postgres://postgres:test@localhost:5439/jc`). Le frontend doit se construire
   (`docker build -t jetcontractors-frontend:latest frontend`).
10. Montants présentés à la direction : **toujours en XOF**, jamais d'addition de devises différentes.

---

## 3. Installation du serveur (état au 17/09/2026)

Installation **neuve** faite ce jour : l'ancienne (conteneurs, images, volumes, `C:\JetControl`) a été
supprimée par le client, puis tout a été rechargé depuis la clé.

| Élément | Nom |
|---|---|
| Dossier | `C:\JetContractors` (la clé avait été copiée dans `C:\Installation`) |
| Projet et réseau Docker | `jetcontractors` |
| Conteneurs | `jetcontractors-db`, `-backend`, `-scheduler`, `-frontend`, `-nginx` |
| Images | `jetcontractors-backend`, `jetcontractors-frontend`, `postgres:15`, `nginx:alpine` |
| Base de données | `jetcontractors` (volume `jetcontractors_pgdata`) |
| Copie Hypersoft | `C:\JetContractors\hypersoft_source` (CRJETC-24, 25, 26) |
| Dossier Hypersoft d'origine | `D:\HYPERSOFT\Hypersoft` — **lu seulement** |

Contenu chargé : **2 013 comptes, 341 fournisseurs, 573 factures ouvertes**, écritures 2024 (16 130),
2025 (27 470) et 2026 (4 367). Un seul compte : `admin@jet-contractors.bj` (mot de passe tapé par le
client, inconnu de l'assistant). Aucun compte de test, aucune donnée de démonstration.

**Vérification finale : 114/114 et 155/155 contrôles identiques** entre l'application et les fichiers
Hypersoft (`5-verifier-installation.ps1`).

**Point d'attention : la dernière écriture de CRJETC-26 date du 28/02/2026.** Les tableaux de bord
affichent donc « données au 28/02/2026 ». À confirmer avec la comptable (saisie en retard, ou dossier
ailleurs).

---

## 4. Fichiers valides (dépôt `JecControl`)

### 4.1 Déploiement — `deploiement-serveur/` (= contenu de la clé)

| Fichier | Rôle |
|---|---|
| `LISEZMOI.txt`, `INSTALLATION_NEUVE.md` | marche à suivre complète, exploitation, pannes |
| `PROCEDURE_MISE_A_JOUR.md` | règle « le portable est la référence », préparation de la clé, retour arrière |
| `0-verifier-prerequis.bat` + `verifier-prerequis.ps1` | contrôle Docker / virtualisation / mémoire |
| `1-sauvegarder-ancienne-installation.ps1` | base, comptes (`utilisateurs.csv`), paramètres, documents, images |
| `2-supprimer-ancienne-installation.ps1` | suppression confirmée (taper `SUPPRIMER`), dossier renommé |
| `3-installer.ps1` | installation neuve complète (voir § 5) |
| `copier-hypersoft.ps1` | copie des exercices Hypersoft vers `hypersoft_source` |
| `4-finaliser-parametres.ps1` | TVA 18 % liée au compte 445200, société, option `-Oui` |
| `5-verifier-installation.ps1` | services, contenu, **contrôle indépendant du tableau de bord** |
| `mettre-a-jour.ps1` | nouvelle version sans perte de données (sauvegarde + retour arrière) |
| `preparer-cle-usb.ps1` | **sur le portable** : images + copie vers `JetContractors-USB` + `VERSION.txt` |
| `docker-compose.yml`, `nginx/` | 5 services, point d'entrée HTTP unique |
| `.env.modele` | configuration type, sans aucun secret (le vrai `.env` n'est jamais dans git) |
| `demarrer.bat`, `arreter.bat`, `etat.bat`, `journaux.bat` | exploitation |
| `sauvegarder-base.bat`, `restaurer-base.bat`, `sauvegarde-complete.ps1` | sauvegardes |
| `acces-reseau.bat`, `lister-adresses.ps1` | pare-feu et adresses |
| `installer-surveillance-docker.bat` + `surveillance-docker.ps1/.vbs` | relance Docker Desktop |
| `tester-email.bat` | e-mail quotidien du DAF, sans envoi |
| `verifier-version.ps1` | compare le portable et le serveur (fichiers et code, pas les valeurs du `.env`) |
| `outils/verifier_tableau_de_bord.py` et `..._suite.py` | recalcul indépendant des 10 onglets |
| `docs/` | guide utilisateur, rôles et accès, intégration Hypersoft, exploitation, plan de tests |
| `archives/` | anciens scripts (installation de septembre, mises à jour 16 et 17/09) — **ne pas utiliser** |

### 4.2 Backend — commandes utiles

| Commande | Rôle |
|---|---|
| `installer_referentiels` | installation neuve : rôles, devises, TVA 18 %/0 %, société (aucune démo) |
| `creer_administrateur` | compte admin, mot de passe tapé à l'écran (`--mot-de-passe-plus-tard` possible) |
| `configurer_parametres [--executer]` | TVA réelle, société, nettoyage des comptes bancaires fictifs |
| `changer_domaine_emails` | anciennes adresses `@jetcontrol.com` → `@jet-contractors.bj` |
| `nettoyer_donnees_demo` | retrait des données de démonstration (refuse après une reprise Hypersoft) |
| `import_factures_ouvertes`, `hypersoft_*` | anciennes reprises en ligne de commande (diagnostic) |
| `send_daily_summary_email`, `control_email_scheduler`, `run_email_scheduler` | e-mail quotidien 18:00 |

### 4.3 Backend — calculs et tests

| Fichier | Contenu |
|---|---|
| `invoicing/dashboard_metrics.py` | règles communes : XOF, échéance, retard, tranches d'ancienneté, mois calendaires, report à nouveau, filtre par année |
| `invoicing/views_dashboard.py` | onglets Tableau de bord et Factures |
| `invoicing/kpi.py` | trésorerie, prévision, clients, avances, fiscalité, chantiers, résultats, fournisseurs, dettes, qualité, workflow |
| `invoicing/views_kpi.py` | API `kpi/<section>/`, `kpi/annees/`, détail chantier, jour d'échéance fiscale |
| `invoicing/utils/hypersoft_hf55.py` | lecture des fichiers Hyper File 5.5 (sans pilote) |
| `invoicing/utils/hypersoft_sync.py` | copie du dossier, analyse, import, rapport Excel |
| `invoicing/utils/hypersoft_export.py` | fichiers d'écritures à importer dans Hypersoft |
| `invoicing/utils/factures_ouvertes.py` | reprise des factures ouvertes |
| `tests/` | `test_dashboard`, `test_kpi`, `test_hypersoft_comptabilite`, `test_hypersoft_sync`, `test_paiements_reprise`, `test_devises`, `test_installation_neuve` — **81 tests, tous verts** |

### 4.4 Frontend — points clés

| Fichier | Contenu |
|---|---|
| `app/(protected)/dashboard/page.tsx` | 10 onglets + filtre par année |
| `dashboard/insights/components/kpi/*` | Trésorerie, Clients, Fournisseurs, Chantiers, Fiscalité, Résultats, Qualité, Workflow |
| `components/dashboard/kpi/common.tsx` | `useKpi`, explications ⓘ, « données au … », graphiques |
| `components/dashboard/chart-theme.ts` | palette, montants abrégés (k, M, Md), axes, infobulles |
| `lib/route-access.ts` | droits par page (source unique) |
| `app/(protected)/hypersoft/page.tsx` | page Import Hypersoft |
| `app/(protected)/guide/*` | guide intégré, onglet « Échanges avec Hypersoft » |
| `lib/utils.ts` | `localNumber` (espace des milliers lisible), dates, langue |

---

## 5. Installation neuve — procédure résumée

Sur le serveur, PowerShell **administrateur**, depuis le dossier de la clé :

1. `Set-ExecutionPolicy -Scope Process Bypass -Force`
2. `0-verifier-prerequis.bat`
3. `1-sauvegarder-ancienne-installation.ps1` puis
   `2-supprimer-ancienne-installation.ps1 -Sauvegarde "<dossier>" -AussiImagesDeBase`
4. `3-installer.ps1 -DossierHypersoft "D:\HYPERSOFT\Hypersoft"`
   → copie des fichiers, copie des exercices, images, base neuve + migrations vérifiées,
   référentiels, **mot de passe administrateur tapé à l'écran**
5. Dans l'application : **Import Hypersoft** — CRJETC-26 complet, puis CRJETC-25 et CRJETC-24
   avec « Comptabilité seulement »
6. `4-finaliser-parametres.ps1` (répondre `o`)
7. Paramètres › Entreprises (comptes bancaires réels) et Utilisateurs (comptes des équipes)
8. `5-verifier-installation.ps1 -Dossiers CRJETC-24,CRJETC-25,CRJETC-26`
9. `acces-reseau.bat` (administrateur) et `installer-surveillance-docker.bat` (choix 1)

Mise à jour ultérieure : `mettre-a-jour.ps1` depuis la nouvelle clé (sauvegarde, images précédentes
conservées pour un retour arrière).

---

## 6. Échanges avec Hypersoft

**Application → Hypersoft.** Chaque clic sur « Comptabiliser » écrit un fichier texte tabulé
(colonnes JOURNAL, DATE, PIECE, COMPTE, INTITULE, LIBELLE, DEBIT, CREDIT, MONTANT, DEVISE, TAUX,
MONTANT_DEVISE, REFERENCE ; encodage Windows ; pièces équilibrées) :

| Action | Fichier |
|---|---|
| Facture approuvée → Comptabiliser | `ACH_<numéro>_<date>.txt` |
| Facture payée (règlements saisis) → Comptabiliser le règlement | `RGLT_<numéro>_<date>.txt` |
| Lot de paiement payé → Comptabiliser | `RGLT_<lot>_<date>.txt` |
| Avance approuvée → Comptabiliser | `AVANCE_<référence>_<date>.txt` |

Emplacements : menu **Documents** de l'application, et `C:\JetContractors\hypersoft_export`.
Import dans Hypersoft : Fichier › Importation, séparateur tabulation, correspondance des colonnes,
puis « Réparation des fichiers ». **Ce format n'a jamais été testé dans le vrai Hypersoft** : premier
essai à faire avec la comptable sur une copie du dossier.

**Hypersoft → application.** `copier-hypersoft.ps1` copie les exercices, puis la page **Import
Hypersoft** : *Analyser* (copie de travail, comparaison, rapport Excel, rien n'est enregistré) puis
*Importer*. Ajoute comptes, fournisseurs, articles, chantiers, clients, factures ouvertes, paiements
faits dans Hypersoft, écritures et soldes mensuels. « Comptabilité seulement » = exercice précédent
(écritures et soldes uniquement).

**Pourquoi pas de factures pour 2024 et 2025 :** leurs impayés sont déjà repris dans les écritures de
report à nouveau de 2026 ; les importer compterait la dette deux fois.

**Circuit recommandé (validé avec le client) :** saisir les nouvelles factures dans l'application,
les faire valider et approuver, comptabiliser, puis importer le fichier dans Hypersoft. L'import
Hypersoft sert au contrôle, à la comptabilité des tableaux de bord et aux exceptions.

---

## 7. Tableau de bord (10 onglets + filtre par année)

Onglets : Tableau de bord, Trésorerie, Clients, Fournisseurs, Chantiers, Fiscalité, Résultats,
Factures, Cycle de vie, Qualité des données. Accès : administrateurs et gestionnaires.
Chaque indicateur a une explication ⓘ et la mention « données au … (dossier …) ».

Règles de calcul retenues :

- montants **en XOF** (montant × taux de la facture) ; le tableau des devises montre les montants
  d'origine, sans conversion ;
- **échéance** = date de facture + délai du fournisseur (fin de mois si le fournisseur est en fin de
  mois) ; **en retard** si l'échéance est passée (une facture due aujourd'hui n'est pas en retard) ;
- **reports à nouveau** : date réelle inconnue → tranche « Âge inconnu », exclus des tendances ;
- **brouillons** comptés à part, jamais dans le montant à payer ;
- comptabilité **SYSCOHADA** : trésorerie 52/53/57, clients 41 (419 = avances reçues), fournisseurs
  40/401 (409 = avances versées), emprunts 16, charges et produits classes 6 et 7, écritures de
  clôture exclues du compte de résultat ;
- **fiscalité** : TVA (art. 259), AIB (art. 134-3), retenues sur loyers (art. 106-4), non-résidents
  (art. 143), ITS/VPS (art. 129 et 195) — tous au 10 du mois suivant ; la CNSS n'est pas dans le CGI,
  donc pas présentée ; le jour d'échéance est modifiable par l'administrateur ;
- **filtre par année** : une année = l'exercice (dossier Hypersoft) ou les factures datées de cette
  année ; « Toutes les années » = soldes du dossier le plus récent (un solde reprend déjà le passé) et
  flux additionnés ou présentés par exercice.

**Contrôle indépendant** : `outils/verifier_tableau_de_bord.py` (onglets 1-5) et `..._suite.py`
(onglets 6-10) recalculent chaque chiffre à partir des fichiers Hypersoft et par SQL, puis comparent
avec l'API. Sur le serveur : 114/114 et 155/155 identiques. Le résultat net 2024 tombe exactement sur
l'écriture de clôture d'Hypersoft (compte 13).

---

## 8. Ce qui reste à faire

**Sur le serveur**
1. Accès depuis les postes du LAN : le client testait `Test-NetConnection 192.168.100.2 -Port 80`.
   Le serveur répond bien en local ; deux **règles de pare-feu entrantes de blocage** (souvent créées
   quand on clique « Annuler » sur l'invite Docker) sont les suspects — à désactiver.
2. `acces-reseau.bat` (administrateur) et `installer-surveillance-docker.bat` (choix 1).
3. Paramètres › Entreprises : comptes bancaires réels reliés à 521100 BSIC, 521101 BIIC-401,
   521102 BIIC-402, 521103 BIIC-3, 521104 SGB ; adresse de la société.
4. Utilisateurs : créer les comptes des équipes en `@jet-contractors.bj`.
5. `DAILY_EMAIL_ENABLED=1` dans `.env` puis `arreter.bat` + `demarrer.bat` quand l'e-mail quotidien
   est souhaité ; `tester-email.bat` pour un essai sans envoi.
6. Planifier `sauvegarde-complete.ps1` chaque jour et sortir les archives du serveur.
7. Copie + import Hypersoft chaque semaine ; vérifier l'écart dans l'onglet Qualité des données.
8. **Tailscale Funnel est activé** (`https://jetpay-server.tail0fc2cb.ts.net`) : l'application est
   accessible depuis Internet. À couper (`tailscale funnel off`) si ce n'est pas voulu.

**Décisions / essais en attente**
- Essai réel d'un fichier d'écritures dans Hypersoft, avec la comptable, sur une copie.
- Date de bascule à partir de laquelle toute nouvelle facture passe par l'application.
- Que faire des factures saisies directement dans Hypersoft après cette date (approbation a posteriori).
- Vérifier pourquoi la comptabilité s'arrête au 28/02/2026.

---

## 9. Points techniques déjà rencontrés (pour ne pas les redécouvrir)

- **Docker** : une nouvelle image sous le même nom ne recrée pas le conteneur → `--force-recreate`.
- **nginx** : adresses des conteneurs mises en cache → `resolver 127.0.0.11` avec variables
  (corrigé dans `nginx/default.conf`), sinon erreurs 502 après recréation.
- **PowerShell 5.1** : du texte envoyé à un programme par un tuyau reçoit un BOM → passer par un
  fichier temporaire ; sorties de `docker` en UTF-8 ; `-File` transmet `A,B` comme une seule chaîne
  (les scripts redécoupent) ; `Read-Host` ne lit pas une réponse redirigée (option `-Oui`).
- **Fichiers** : les `.bat` sont en CRLF ; attention aux scripts Python qui réécrivent les fichiers
  (un `\b` mal échappé avait inséré un caractère de contrôle invisible dans un script).
- **Nombres en français** : l'espace fine des milliers est presque invisible dans la police Lato →
  `localNumber()` la remplace par une espace normale.
- **Recharts** : des axes placés dans un fragment `<>…</>` sont ignorés (graphiques sans axes).
- **django-fsm** : statut protégé → passer par `QuerySet.update()` puis relire l'objet.
- **Base de test** : `jc-test-db` (port 5439) sur le portable, jetable.

---

## 10. Historique des versions (git)

`serveur-2026-09-16` = version installée le 16/09. Depuis :

| Commit | Contenu |
|---|---|
| `49f27f1` | tableau de bord corrigé (XOF, échéance unique, mois calendaires, brouillons, âge inconnu) |
| `8530232` | comptabilité Hypersoft conservée (écritures, soldes mensuels, chantiers, clients) |
| `03cafe3` | API des indicateurs de pilotage (11 sections) |
| `ceb7262` | 7 nouveaux onglets du tableau de bord |
| `d7be67f` | filtre par année sur tous les onglets |
| `39e227e` | guide : onglet « Échanges avec Hypersoft » |
| `8107d80` | graphiques harmonisés, montants abrégés, espaces des milliers |
| `e819194` / `bbe9df8` | contrôles indépendants des 10 onglets + corrections d'affichage |
| `3c0a2d7` | installation neuve : scripts 1 à 5, commandes `installer_referentiels` et `creer_administrateur` |
| `9b08171` | nom Jet Contractors partout, copie des dossiers Hypersoft avant import |
| `5add0b1` | corrections trouvées pendant la répétition de l'installation |
