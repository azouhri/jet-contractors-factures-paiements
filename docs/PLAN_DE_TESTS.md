# Plan de tests fonctionnels — JetControl

Liste de contrôle à dérouler **pour chaque compte** (`assistant1`, `accountant1`, `manager1`,
`treasury1`, `admin`). Le résultat attendu dépend du rôle : voir `ROLES_ET_ACCES.md`.

Légende : ✓ testé et conforme · ✗ testé, défaut trouvé (corrigé si noté) · ○ non testé · — non applicable au rôle

Données de test (base de développement) : FAC-TEST-001 (payée et comptabilisée), FAC-TEST-002
(réglée par avance + virement, comptabilisée), FAC-TEST-003 (flux complet assistant → comptable → gestionnaire → comptable → trésorerie → comptable : avance AVC-TEST-002 imputée + lot PB-20260911-215159 comptabilisé),
AVC-TEST-001 (soldée), AVC-TEST-002 (soldée), lots PB-20260911-163444 et PB-20260911-215159 (comptabilisés).

## A. Authentification et compte

| # | Test | Assistant | Comptable | Gestionnaire | Trésorerie | Admin |
|---|---|:-:|:-:|:-:|:-:|:-:|
| A1 | Connexion (email + mot de passe), message d'erreur en français si mauvais mot de passe | ✓ (par l'utilisateur) | ✓ (par l'utilisateur) | ○ | ✓ (par l'utilisateur) | ✓ |
| A2 | Déconnexion (menu avatar) puis redirection vers /login | ✓ | ✓ | ✓ | ✓ | ✓ |
| A3 | Profil : modifier le nom | ✓ | ✓ | ✓ | ✓ | ✓ |
| A4 | Profil : changer le mot de passe (à faire par l'utilisateur : Claude ne saisit jamais de mot de passe), puis reconnexion | ○ | ○ | ○ | ○ | ○ |
| A5 | Notifications (cloche) : liste, marquer comme lu, textes en français | ✗ (corrigé : panneau et messages traduits) | ✓ (message « Validée » en français) | ✓ | ✗ notifications de lot : texte = données brutes (payload) — corrigé | ✓ |
| A6 | Bascule de langue FR/EN et thème clair/sombre | ✓ (langue) | ○ | ○ | ○ | ✗ menu de thème en anglais (Light/Dark/System) — traduit ; thème sombre OK |

## B. Navigation et accès aux pages (menu + URL directe)

| # | Test | Assistant | Comptable | Gestionnaire | Trésorerie | Admin |
|---|---|:-:|:-:|:-:|:-:|:-:|
| B1 | Le menu n'affiche que les entrées du rôle | ✓ | ✓ | ✓ | ✓ | ✓ |
| B2 | /users, /settings, /audit-trails : bloqués sauf admin (redirection vers Factures) | ✓ | ✓ | ✓ | ✓ | ✓ |
| B3 | /dashboard : bloqué pour l'assistant, ouvert aux autres | ✓ | ✓ | ✓ (Cycle de vie OK, montants XOF) | ✓ | ✓ |
| B4 | /accounting : comptable, gestionnaire, lecteur, admin seulement | ✓ | ✓ | ✓ | ✓ (bloqué, attendu) | ✓ |
| B5 | /invoices/new : assistant et admin ; /advances/new : assistant, trésorerie, admin ; /payments/new : trésorerie, admin | ✓ | ✓ | ✓ | ✗ /advances/new renvoyait la trésorerie (garde de page limitée à assistant/admin) — corrigé | ✓ |
| B6 | Objet d'un autre utilisateur par URL directe (assistant) → « introuvable » | ✓ | — | — | — | — |
| B7 | Guide utilisateur : 4 onglets, textes en français | ✓ | ✓ | ✓ | ✓ | ✓ |

## C. Factures

| # | Test | Assistant | Comptable | Gestionnaire | Trésorerie | Admin |
|---|---|:-:|:-:|:-:|:-:|:-:|
| C1 | Liste : filtres par statut, recherche, pagination en français, dates JJ/MM/AAAA | ✓ | ✓ (voit toutes les factures) | ✓ | ✓ | ✓ |
| C2 | Créer une facture (fournisseur, lignes, TVA, justificatif PDF), totaux recalculés côté serveur | ✓ | — | — | — | ✓ |
| C3 | Supprimer une facture brouillon (pas de page de modification : à ressaisir) | ○ | — | — | — | ✗ suppression OK mais erreur 500 après coup (notification) — corrigé |
| C4 | Valider (brouillon → validée) | — | ✓ (FAC-TEST-003) | — | — | ✓ |
| C5 | Renvoyer (validée → brouillon) | — | ✓ (puis revalidée) | ○ | — | ○ |
| C6 | Approuver (validée → approuvée) | — | — | ✓ (FAC-TEST-003) | — | ✓ |
| C7 | Comptabiliser la dette → fichier Hypersoft `ACH_…` équilibré + Document | — | ✓ (FAC-TEST-003 : ACH_ 604/4431/4011 équilibré) | — | — | ✓ |
| C8 | Enregistrer un règlement manuel partiel puis total (détail facture) | — | — | — | ○ | ✓ |
| C9 | Comptabiliser le règlement → fichier `RGLT_<facture>` (règlement + imputation d'avance) | — | ○ | — | — | ✓ |
| C10 | Détail : onglet historique des paiements, marge entre les cartes, téléchargement du justificatif | ✓ (marge corrigée) | ✓ | ✓ | ○ | ○ |
| C11 | Exporter (Excel) : fichier créé dans Documents, portée limitée au rôle | ✓ (corrigé) | ✓ (3 factures) | ✓ (3 factures) | ○ | ○ |
| C12 | Sélection multiple → « Créer un paiement » (dialogue, totaux) | — | — | — | ✓ (totaux corrects, toast FR) | ✓ |

## D. Avances

| # | Test | Assistant | Comptable | Gestionnaire | Trésorerie | Admin |
|---|---|:-:|:-:|:-:|:-:|:-:|
| D1 | Liste, filtres par statut, dates en français | ✓ | ✓ | ✓ | ✓ | ✓ |
| D2 | Créer une avance | ✓ | — | — | ○ | ✓ |
| D3 | Valider / renvoyer | — | ✓ (AVC-TEST-002 validée) | ○ (renvoi) | — | ✓ |
| D4 | Approuver | — | — | ✓ (AVC-TEST-002) | — | ✓ |
| D5 | Comptabiliser → fichier `AVANCE_…` + Document | — | ✓ (AVC-TEST-002 : AVANCE_ 409100/521100) | — | — | ✓ |
| D6 | Appliquer à une facture (page d'imputation, solde recalculé) | — | — | — | ✓ (AVC-TEST-002 → FAC-TEST-003, avance soldée automatiquement) | ✓ (corrigé) |
| D7 | Marquer comme soldée | — | — | — | ✓ (AVC-TEST-001 soldée) | — (testé par la trésorerie) |
| D8 | Détail : badge de statut en français, liste des imputations | ○ | ✓ | ✓ (aucune action, attendu) | ✓ | ✓ |

## E. Paiements (lots)

| # | Test | Assistant | Comptable | Gestionnaire | Trésorerie | Admin |
|---|---|:-:|:-:|:-:|:-:|:-:|
| E1 | Liste : progression 6 étapes, filtres, dates | ✓ (vide) | ✓ | ✓ (lecture seule : détails, ordre de paiement) | ✓ | ✓ |
| E2 | Créer un lot (depuis Factures ou /payments/new), compte bancaire, devise | — | — | — | ✓ (PB-20260911-215159, 127 000) | ✓ (/payments/new : PB-2026-09-7419, 2 factures CIMBENIN, 165 200 XOF, compte BOA-XOF affecté) |
| E3 | Valider le lot | — | ○ (règle alignée sur le guide : validation par le comptable) | — | — (validé avant le changement de règle) | ✓ |
| E4 | Envoyer à la banque → ordre de paiement PDF + DOCX (contenu de la lettre) | — | — | — | ✗ dialogue plus haut que la fenêtre (bouton de confirmation hors écran) — rendu défilant ; ordre de paiement PDF/DOCX corrects (127 000, SG Bénin) | ✓ |
| E5 | Marquer en traitement, marquer payé (facture → entièrement payée) | — | — | — | ✓ (lot payé, FAC-TEST-003 entièrement payée) | ✓ |
| E6 | Comptabiliser le lot → fichier `RGLT_<lot>` équilibré | — | ✓ (PB-20260911-215159 : RGLT_ 4011/521100, 127 000) | — | — | ✓ |
| E7 | Détail du lot : téléchargements PDF / DOCX / fichier Hypersoft | ○ | ✓ | ✗ libellés anglais (FX Rate, Invoice Count, Export Date, Download PDF) — corrigés | ✓ | ✓ |
| E8 | Plusieurs factures d'un fournisseur → **un seul lot / un seul virement** (ordre de paiement listant les factures, total unique) | — | — | — | — | ✓ (PB-20260912-143453 : FAC-TEST-004 + FAC-TEST-005 = 295 000 XOF, un ordre de paiement BOA listant les 2 factures) |
| E9 | Sélection multi-devises → un lot par fournisseur et par devise ; lot en devise payé depuis le compte société de cette devise (proposé par défaut, autre devise refusée) | — | — | — | — | ✓ (sélection de 4 factures → 2 lots : QUINCAIL/XOF et SCHNEIDER/EUR ; lot EUR envoyé depuis SG Bénin EUR, seul compte proposé ; compte EUR refusé sur le lot XOF par l'API) — ✗ les 2 lots créés dans la même seconde portaient le même numéro : corrigé (suffixe -2) |
| E10 | Lot en devise : saisie du taux banque à « Marquer payé », `RGLT_<lot>` en XOF avec pièces de différence de change | — | — | — | — | ✓ (taux banque 660 saisi ; RGLT_PB-20260912-143453-2 : 3 500 EUR = 2 310 000 XOF sur 4011/521100 + pertes de change 656000 de 10 107,5 et 4 043 ; factures « Paiement comptabilisé ») |

## F. Comptabilité et rapports

| # | Test | Assistant | Comptable | Gestionnaire | Trésorerie | Admin |
|---|---|:-:|:-:|:-:|:-:|:-:|
| F1 | Grand livre partie double : filtres, résumé équilibré, détail des pièces, libellés de type en français | — | ✓ (5 pièces, 2 002 000) | ✓ | — | ✓ |
| F2 | Export Excel du grand livre | — | ○ | ○ | — | ✓ |
| F3 | Tableau de bord : indicateurs, graphiques (libellés FR), onglets Factures / Cycle de vie | — | ✗ onglet Cycle de vie : erreur de chargement (403 sur l'historique groupé) et montants en € — corrigés | ✓ | ✗ bouton « Créer Paiement Batch » — traduit | ✓ |

## G. Documents

| # | Test | Assistant | Comptable | Gestionnaire | Trésorerie | Admin |
|---|---|:-:|:-:|:-:|:-:|:-:|
| G1 | Onglets par catégorie avec compteurs | ✓ | ✓ | ✓ | ✓ | ✓ |
| G2 | Télécharger un document (PDF, DOCX, TXT Hypersoft, XLSX) | ✓ | ○ | ○ | ○ | ✓ |
| G3 | Aperçu PDF (pas de visionneuse intégrée : les boutons téléchargent le fichier) | — | — | — | — | — |

Point ouvert : la page Documents montre tous les documents à tous les rôles (comportement d'origine). À restreindre si le client le souhaite.

## H. Administration (admin uniquement)

| # | Test | Admin |
|---|---|:-:|
| H1 | Utilisateurs : liste (sans compte technique), création (mot de passe saisi par l'admin), activer/désactiver, rôles, suppression | ✓ désactiver / réactiver / rôles / supprimer (création : mot de passe saisi par l'admin) |
| H2 | Paramètres : devises, articles, fournisseurs, entreprises, comptes GL, taux de TVA — créer / modifier / supprimer | ✓ (TVA et articles : créer + supprimer) |
| H3 | Paramètres : import Excel (modèle + import) comptes GL, fournisseurs, articles | ✗ modèles OK, import fournisseurs et articles OK ; import comptes GL échouait sur parent vide — corrigé |
| H4 | Historique d'audit : filtres par date et type, dates en français | ✓ |
| H5 | Aucune auto-inscription possible (API) | ✓ |

## I. Intégration Hypersoft

| # | Test | Résultat |
|---|---|:-:|
| I1 | Fichiers générés (ACH, RGLT facture, RGLT lot, AVANCE) : encodage, colonnes, équilibre, intitulés de comptes | ✓ |
| I2 | Fichiers enregistrés dans Documents et téléchargeables | ✓ |
| I3 | Import d'un fichier dans Hypersoft (Fichier › Importation) sur une copie du dossier | ○ (à faire avec le comptable) |
| I4 | Lecture d'un dossier Hypersoft (`manage.py hypersoft_extract`) | ✓ (dossier CRJETC-25) |

## Défauts corrigés pendant les tests par rôle

Paiements multi-factures / multi-devises (12/09) :

- Le dialogue « Envoyer à la banque » proposait le compte par défaut de la société quelle que soit la devise du lot ; l'API acceptait n'importe quel compte. Désormais : comptes filtrés sur la devise du lot, compte de la devise proposé par défaut, refus (400) d'un compte d'une autre devise, un compte par défaut **par devise** dans Paramètres › Entreprises.
- « Marquer payé » d'un lot en devise échouait pour la trésorerie (le taux était envoyé par une modification du lot, interdite hors brouillon) ; le taux est maintenant transmis à l'action « Marquer payé » elle-même.
- Page « Nouveau lot de paiement » : recherche du compte bancaire sur des champs inexistants (`id`, `is_default`) — aucun lot ne pouvait être créé ; ne listait que les factures « approuvées » alors que la trésorerie paie après comptabilisation de la dette. Corrigé.
- L'API acceptait dans un lot une facture d'une autre devise ou d'un autre fournisseur, ou deux fois la même facture — refusé désormais.
- Deux lots créés dans la même seconde (sélection multi-fournisseurs / multi-devises) recevaient le même numéro `PB-AAAAMMJJ-HHMMSS` ; le second reçoit maintenant un suffixe `-2`.
- Création d'un lot par l'API sans `total_amount` refusée (champ requis) alors que le total est recalculé à l'ajout des factures ; le champ est désormais optionnel (page « Nouveau lot de paiement »).
- Page « Nouveau lot de paiement » : redirection immédiate vers la liste avant le chargement des rôles (page inaccessible même pour la trésorerie et l'admin) ; la garde attend maintenant les rôles.
- Fichiers Hypersoft des documents en devise : DEBIT/CREDIT étaient en devise (1 000 au lieu de 655 957 XOF) et TAUX arrondi à 2 décimales ; corrigé (montants en XOF, taux à 6 décimales), voir `HYPERSOFT_INTEGRATION.md`.

- Comptable : l'action « Supprimer » apparaissait sur une facture brouillon alors que l'API la refuse (réservée aux assistants) — masquée.
- Assistant : « Supprimer » manquait sur ses propres avances brouillon — ajouté.
- Bouton « Refresh » du panneau de notifications — traduit (« Actualiser »).
- Lots de paiement : rôles alignés sur le guide (comptable valide, trésorerie envoie/suit, comptable comptabilise) ; auparavant aucun rôle non-admin ne pouvait envoyer un lot validé.
- Notifications de lot et de modification de facture : texte brut (dictionnaire) — remplacé par une phrase en français.
- Documents « Ordre de paiement » : titres en anglais et « Téléchargé par » toujours l'admin — titres français, attribué à l'utilisateur qui envoie le lot.
- Onglet Cycle de vie : erreur 403 pour les non-admins et montants en € — corrigés.

## J. Contrôles API automatisés

Script `role_matrix.py` (jetons générés côté serveur, sans mot de passe) : listes, actions de flux,
téléchargements, création d'utilisateur, auto-inscription, rapports, audit, grand livre. Résultat
au 11/09/2026 : conforme pour les quatre rôles ; les seuls écarts restants sont les 404 attendus de
l'assistant sur des objets qu'il n'a pas créés.
