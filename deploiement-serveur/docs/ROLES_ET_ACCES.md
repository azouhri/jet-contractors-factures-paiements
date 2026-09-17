# Rôles et droits d'accès

Ce document est la référence unique des droits par rôle. Il est appliqué à trois niveaux :

1. **Menu latéral** — `frontend/src/lib/route-access.ts` (table `ROUTE_ACCESS`) décide des entrées affichées.
2. **Garde de page** — `frontend/src/app/(protected)/layout.tsx` utilise la même table : un utilisateur qui tape une URL interdite est renvoyé vers `/invoices`.
3. **API** — `backend/invoicing/permissions.py` et `backend/users/views.py` refusent la requête (403) quel que soit le chemin emprunté. C'est le niveau qui fait foi.

Rôles (groupes Django) : `assistant`, `accountant` (comptable), `manager` (gestionnaire), `treasury` (trésorerie), `reader` (lecture seule). **Admin** = utilisateur `is_staff` ou superutilisateur.

## 1. Pages

| Page | Assistant | Comptable | Gestionnaire | Trésorerie | Lecteur | Admin |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| `/dashboard` Tableau de bord (10 onglets, filtre par année) | ✗ | ✗ | ✓ | ✗ | ✗ | ✓ |
| `/documents` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/invoices` (liste, détail) | ✓ (ses factures) | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/invoices/new` | ✓ | ✗ | ✗ | ✗ | ✗ | ✓ |
| `/advances` (liste, détail) | ✓ (ses avances) | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/advances/new` | ✓ | ✗ | ✗ | ✓ | ✗ | ✓ |
| `/advances/<id>/apply` | ✗ (API) | ✗ (API) | ✗ (API) | ✓ | ✗ | ✓ |
| `/payments` (liste, détail) | ✓ (vide) | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/payments/new` | ✗ | ✗ | ✗ | ✓ | ✗ | ✓ |
| `/accounting` Comptabilité générale | ✗ | ✓ | ✓ | ✗ | ✓ | ✓ |
| `/hypersoft` Import Hypersoft | ✗ | ✓ | ✗ | ✗ | ✗ | ✓ |
| `/users` Utilisateurs | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ |
| `/audit-trails` Historique d'audit | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ |
| `/settings` Paramètres | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ |
| `/profile`, `/guide` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

## 2. Actions du flux (API)

| Action | Rôle autorisé | Statut requis |
|---|---|---|
| Créer / modifier / supprimer une facture | Assistant | brouillon |
| Valider une facture | Comptable | brouillon |
| Renvoyer une facture | Comptable, Gestionnaire | validée |
| Approuver une facture | Gestionnaire | validée |
| Comptabiliser la facture (fichier Hypersoft `ACH_`) | Comptable | approuvée |
| Enregistrer un règlement manuel (partiel / total) | Trésorerie | dette comptabilisée, partiellement payée (l'API accepte aussi « approuvée », l'écran exige la comptabilisation préalable de la dette) |
| Comptabiliser le règlement (fichier `RGLT_<facture>`) | Comptable | entièrement payée |
| Créer un lot de paiement, y ajouter des factures | Trésorerie | factures à l'état dette comptabilisée ou partiellement payée |
| Valider le lot (contrôle) | Comptable | en attente |
| Envoyer à la banque (ordre de paiement PDF/DOCX) | Trésorerie | validé |
| Marquer en traitement / payé | Trésorerie | envoyé / en traitement |
| Comptabiliser le lot (fichier `RGLT_<lot>`) | Comptable | payé |
| Créer une avance | Assistant, Trésorerie | — |
| Valider / renvoyer une avance | Comptable (renvoi : aussi Gestionnaire) | brouillon / validée |
| Approuver une avance | Gestionnaire | validée |
| Comptabiliser une avance (fichier `AVANCE_`) | Comptable | approuvée |
| Imputer une avance sur une facture, solder l'avance | Trésorerie | comptabilisée / appliquée |
| Télécharger PDF / DOCX / fichiers Hypersoft | Tout rôle voyant l'objet | — |

Visibilité des données : l'assistant ne voit que **ses** factures et avances et aucun lot de paiement ; les autres rôles voient tout.

## 3. Administration et référentiels (API)

| Ressource | Lecture | Écriture |
|---|---|---|
| Utilisateurs (liste, création, activation, rôles, suppression) | Admin | Admin |
| Son propre profil (nom, mot de passe) | Chacun | Chacun (nom et mot de passe uniquement) |
| Devises, articles, comptes GL, taux de TVA | Tous | Comptable, Admin |
| Fournisseurs, entreprises, comptes bancaires, contacts | Tous | Gestionnaire, Admin |
| Import Excel (comptes GL, fournisseurs, articles) | — | Comptable, Admin |
| Historique d'audit | Admin | — |
| Tableau de bord / rapports impayés | Tous sauf Assistant | — |
| Grand livre (partie double) et export comptable | Comptable, Gestionnaire, Lecteur, Admin | — |
| Documents | Tous | Tous |

Aucune auto-inscription : les comptes sont créés par un administrateur (page Utilisateurs).

## 4. Vérification

Le script de test des rôles (`role_matrix.py`, exécuté via `manage.py shell`) appelle chaque endpoint avec un jeton généré côté serveur pour `assistant1`, `accountant1`, `manager1`, `treasury1` et compare le code HTTP obtenu à cette table.
