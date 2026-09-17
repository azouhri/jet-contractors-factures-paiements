# Intégration avec Hypersoft

Ce document décrit comment l'application échange des données avec **Hypersoft-Comptabilité**, le logiciel
comptable de Jet Contractors, et remplace les anciennes descriptions (fichiers `FACTURE_HDR`,
`REGLEMENT_HDR`, dossier `C:\HYPERSOFT\IMPORT`) qui ne correspondaient à aucune fonction réelle d'Hypersoft.

## 0. En pratique

| Sens | Comment | Qui |
|---|---|---|
| Application → Hypersoft | bouton **Comptabiliser** : fichier d'écritures `.txt` (menu Documents), importé dans Hypersoft par Fichier › Importation | comptable |
| Hypersoft → application | menu **Import Hypersoft** : *Analyser* (copie du dossier, comparaison, rapport Excel, rien n'est enregistré) puis *Importer* | administrateur, comptable |

L'import ajoute ce qui manque : plan comptable, fournisseurs, articles, chantiers, clients, factures
ouvertes, paiements faits dans Hypersoft, écritures et soldes mensuels (tableau de bord). Les factures
déjà présentes sont reconnues et ne sont pas recréées. Pour un exercice précédent, cocher
« Comptabilité seulement » : seules les écritures, les soldes, les chantiers et les clients sont chargés.
Le dossier Hypersoft d'origine n'est jamais ouvert par l'application : `copier-hypersoft.ps1` en copie les
exercices dans `C:\JetContractors\hypersoft_source` (lecture seule pour l'application), et chaque analyse
travaille sur une seconde copie (`hypersoft_dossier`). Relancer `copier-hypersoft.ps1` avant un import.

La commande `manage.py hypersoft_extract` (section 5) reste disponible pour un diagnostic.

## 1. Ce qu'est Hypersoft

- Application Windows développée avec **WinDev 5.5** (années 2000). Les données d'un dossier
  comptable (par exemple `CRJETC-25` = Jet Contractors 2025) sont des fichiers **Hyper File 5.5**
  (`MV.FIC` écritures, `CG.FIC` plan comptable, `JO.FIC` journaux, `TI.FIC` tiers, `FA.FIC` comptes
  fournisseurs, `CEN.FIC` chantiers).
- **Aucune API**, aucun dossier surveillé, aucun pilote ODBC utilisable : les pilotes PC SOFT actuels
  (ODBC, OLE DB, serveur HFSQL) refusent ces fichiers (« n'est pas au format HFSQL »).
- Hypersoft propose deux fonctions d'échange, **manuelles** :
  - **Fichier / Exportation** : n'importe quel fichier vers un texte tabulé lisible par Excel ;
  - **Fichier / Importation** : lecture d'un texte tabulé, choix du fichier cible, correspondance
    colonne → rubrique, mode ajout et/ou modification, bouton *Importer*. Après un import
    d'écritures il faut lancer **Réparation des fichiers** pour recalculer les cumuls.

Hypersoft reste le **système comptable de référence**. L'application gère le circuit des factures
fournisseurs (saisie, validation, approbation, règlement) et fournit à la comptable les écritures à
intégrer.

## 2. Sens application → Hypersoft : fichiers d'écritures

À chaque comptabilisation dans l'application, un fichier texte est généré dans le dossier
`HYPERSOFT_EXPORT_DIR` (par défaut `C:\JetContractors\hypersoft_export` sur le serveur, à faire pointer vers un partage
accessible depuis le poste Hypersoft) et enregistré dans le module **Documents**.

| Action dans l'application | Statut obtenu | Fichier | Journal (défaut) |
|---|---|---|---|
| Facture approuvée → **Comptabiliser** (comptable) | `liability_posted` | `ACH_<n° facture>_<horodatage>.txt` | `ACH` |
| Facture entièrement payée par règlements manuels et/ou imputation d'avances → **Comptabiliser** | `payment_posted` | `RGLT_<n° facture>_….txt` (une pièce par règlement : 401 / 521 ou 571 ; une pièce par imputation d'avance : 401 / 409) | `CAIS` (espèces), `BSIC` (banque) ou `OD` (avances seules) |
| Lot de paiement payé → **Comptabiliser** | `posted` | `RGLT_<n° lot>_….txt` | banque du lot (`HYPERSOFT_BANK_JOURNALS`) |
| Avance approuvée → **Comptabiliser** | `posted` | `AVANCE_<référence>_….txt` | `BSIC` |

Format du fichier :

- encodage **Windows-1252**, fins de ligne **CRLF**, séparateur **tabulation**, une ligne d'en-tête ;
- une ligne par débit ou crédit, une pièce équilibrée par document ;
- dates `JJ/MM/AAAA`, montants sans séparateur de milliers, virgule décimale, sans décimales pour
  les montants entiers (XOF).

Colonnes :

```
JOURNAL  DATE  PIECE  COMPTE  INTITULE  LIBELLE  DEBIT  CREDIT  MONTANT  DEVISE  TAUX  MONTANT_DEVISE  REFERENCE
```

`MONTANT` est signé (crédit négatif) pour les imports Hypersoft à colonne unique ; `DEBIT`/`CREDIT`
servent aux imports à deux colonnes. Exemple pour une facture EMACO de 186 669 XOF TTC :

```
JOURNAL	DATE	PIECE	COMPTE	INTITULE	LIBELLE	DEBIT	CREDIT	MONTANT	DEVISE	TAUX	MONTANT_DEVISE	REFERENCE
ACH	22/01/2025	112537	605600	Achats petit matériel et outillage	EMACO FAC N°112537 POLYCIRENE	158194	0	158194	XOF			112537
ACH	22/01/2025	112537	445200	TVA recupérable sur achat	TVA EMACO FAC N°112537	28475	0	28475	XOF			112537
ACH	22/01/2025	112537	4011000001	EMACO	EMACO FAC N°112537	0	186669	-186669	XOF			112537
```

### Devises étrangères

La comptabilité de Jet Contractors est tenue en XOF. Pour un document en devise (EUR, USD, CNY…) :

- `DEBIT`, `CREDIT` et `MONTANT` sont **toujours en XOF** (montant en devise × taux) ;
- `DEVISE`, `TAUX` (jusqu'à 6 décimales) et `MONTANT_DEVISE` portent la devise, le taux et le montant
  en devise de la ligne.

Exemple : facture Schneider de 1 000 EUR au taux 655,957 :

```
ACH	12/09/2026	FAC-EUR-001	604	Achats d'études et prestations	Schneider Electric France FAC N°FAC-EUR-001 MAINT-ELEC	655957	0	655957	EUR	655,957	1000	FAC-EUR-001
ACH	12/09/2026	FAC-EUR-001	4011	Fournisseurs	Schneider Electric France FAC N°FAC-EUR-001	0	655957	-655957	EUR	655,957	1000	FAC-EUR-001
```

Le règlement d'un lot en devise est comptabilisé au **taux réellement appliqué par la banque**, saisi par la
trésorerie au moment de « Marquer payé ». La différence entre la valeur XOF à la date de facture et à la date
de paiement est passée en perte (656) ou gain (756) de change, une pièce par facture du lot
(`RGLT_<lot>` contient la pièce de règlement puis les pièces `<lot>-FX-<facture>`).

Le virement part du compte bancaire de la société tenu **dans la devise du lot** (Paramètres › Entreprises ›
comptes bancaires, un compte par défaut par devise). Le journal et le compte 52x de ce compte se règlent avec
`HYPERSOFT_BANK_JOURNALS` et `HYPERSOFT_BANK_GL_ACCOUNTS` (voir ci-dessous) ; sans réglage, le journal
`BSIC` et le compte `521100` sont utilisés pour tous les comptes.

Limite connue : l'imputation d'une avance en devise sur une facture est valorisée au taux de la facture
(pièce équilibrée) ; l'écart de change éventuel entre le taux de l'avance et celui de la facture n'est pas
dégagé automatiquement et reste à régulariser en OD.

### Comptes et journaux

Les comptes par défaut sont ceux du plan Hypersoft de Jet Contractors et se règlent dans `.env` :

| Variable | Défaut | Usage |
|---|---|---|
| `HYPERSOFT_ACCOUNT_SUPPLIER` | `401100` | fournisseur sans compte 4011… propre |
| `HYPERSOFT_ACCOUNT_VAT` | `445200` | TVA récupérable si le taux n'a pas de compte |
| `HYPERSOFT_ACCOUNT_BANK` | `521100` | banque par défaut (BSIC) |
| `HYPERSOFT_ACCOUNT_CASH` | `571100` | caisse (règlements en espèces) |
| `HYPERSOFT_ACCOUNT_ADVANCE` | `409100` | avances fournisseurs |
| `HYPERSOFT_ACCOUNT_FX_LOSS` / `FX_GAIN` | `656000` / `756000` | différences de change |
| `HYPERSOFT_JOURNAL_PURCHASE` / `BANK` / `CASH` / `MISC` | `ACH` / `BSIC` / `CAIS` / `OD` | journaux |
| `HYPERSOFT_BANK_JOURNALS` | vide | `code compte bancaire société=journal`, ex. `BIIC401=BIIC-1,BIIC402=BIIC-2` |
| `HYPERSOFT_BANK_GL_ACCOUNTS` | vide | `code compte bancaire société=compte 52x`, ex. `BIIC401=521101` |

Pour que les écritures tombent sur le bon sous-compte fournisseur, renseigner dans
**Paramètres › Fournisseurs › Compte GL par défaut** le compte Hypersoft `4011xxxxxx` du fournisseur.

### Procédure côté comptable

1. Dans l'application, cliquer **Comptabiliser** ; le fichier apparaît dans *Documents*.
2. Dans Hypersoft : **Fichier / Importation**, fichier cible = écritures, ouvrir le `.txt`,
   faire correspondre les colonnes (`JOURNAL`, `DATE`, `PIECE`, `COMPTE`, `LIBELLE`, `DEBIT`,
   `CREDIT` ou `MONTANT`). La correspondance est mémorisée par Hypersoft d'un import à l'autre.
3. Lancer **Réparation des fichiers** (une fois, après la dernière importation de la session).
4. Contrôler le journal importé (Éditions › Pièces saisies dans les journaux).

**À valider avec Hypersoft lors de la mise en service** : le premier import doit être fait sur une
copie du dossier comptable (comme fournie dans `HYPERSOFT/Hypersoft/CRJETC-25`) pour vérifier la
correspondance des colonnes et la numérotation des pièces.

## 3. Sens Hypersoft → application : lecture directe des fichiers

Le module `backend/invoicing/utils/hypersoft_hf55.py` lit les fichiers Hyper File 5.5 **en lecture
seule** (format vérifié sur `CRJETC-25` : 6 029 lignes sur 6 044 identiques aux grands livres
imprimés par Hypersoft, 100 soldes fournisseurs sur 109 retrouvés au 13/03/2025).

Extraction complète d'un dossier vers des CSV (journaux, plan comptable, chantiers, tiers, comptes
fournisseurs, écritures, soldes fournisseurs) :

```bash
python manage.py hypersoft_extract --source "\\SERVEUR\Hypersoft\CRJETC-25" --out ./hypersoft_export
```

Utilisations prévues : reprise initiale des fournisseurs et du plan comptable dans l'application,
rapprochement des soldes fournisseurs, et à terme synchronisation périodique (le module est pur
Python, sans pilote, et peut tourner dans le conteneur backend sur un partage réseau du dossier
Hypersoft, Hypersoft pouvant rester ouvert).

Rubriques décodées (offsets vérifiés) : voir l'en-tête de `hypersoft_hf55.py`.

## 4. Ce qui a été abandonné

- Fichiers `FACTURE_HDR/LIG`, `REGLEMENT_HDR/LIG`, `ADVANCE.csv` et dossiers `C:\HYPERSOFT\IMPORT`
  et `EXPORTS` : format inventé, jamais importable.
- Pilote ODBC / OLE DB HFSQL, serveur HFSQL, Centre de Contrôle HFSQL : installés sur le poste de
  développement mais inutilisables sur des fichiers Hyper File 5.5 (analyse `.wdd` absente,
  conversion WDConver impossible sans elle).
