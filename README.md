# Factures et paiements — Jet Contractors

Application de gestion des factures fournisseurs et des paiements de Jet Contractors Bénin,
avec reprise des données comptables du logiciel **Hypersoft** (HyperFileSQL 5.5, sans API) et
tableaux de bord conformes au plan comptable **SYSCOHADA**.

Tous les montants de gestion sont exprimés en **XOF**. L'interface est en français (anglais
disponible).

## Ce que fait l'application

- **Factures fournisseurs** : saisie, pièces jointes, circuit de validation à plusieurs étapes
  (brouillon → vérifiée → approuvée → à payer → payée), machine à états `django-fsm`.
- **Paiements** : règlements partiels ou totaux, par compte bancaire ou caisse, avec rapprochement
  du solde restant dû.
- **Reprise Hypersoft** : lecture directe des fichiers `.FIC` d'un exercice (écritures, comptes,
  journaux, tiers, chantiers) et création des factures, fournisseurs et soldes correspondants.
- **Export vers Hypersoft** : génération des fichiers d'écritures à importer dans Hypersoft
  (format texte délimité par tabulations).
- **Tableaux de bord** : 10 onglets (trésorerie, clients, fournisseurs, chantiers, fiscalité,
  résultats, qualité des données, etc.), filtrables par exercice, chaque indicateur accompagné de
  son mode de calcul.
- **Fiscalité béninoise** : échéances TVA, AIB, loyers, non-résidents, ITS/VPS (CGI 2025).

## Technologies

| Partie | Technologies |
|---|---|
| Backend | Python 3.12, Django 5.2, Django REST Framework, django-fsm, django-guardian, PostgreSQL 15 |
| Frontend | Next.js 15, React, TypeScript, Tailwind CSS, shadcn/ui, Recharts, react-i18next |
| Exécution | Docker Compose (PostgreSQL, Gunicorn, Next.js, nginx) |

## Organisation du dépôt

| Dossier | Contenu |
|---|---|
| `backend/` | projet Django : `invoicing` (factures, paiements, Hypersoft, indicateurs), `users`, `documents`, `notifications`, `api` |
| `frontend/` | application Next.js ; traductions dans `public/locales/{fr,en}` |
| `deploiement-serveur/` | tout ce qui est installé sur le serveur : `docker-compose.yml`, `nginx/`, scripts PowerShell numérotés, guides, outils de vérification |
| `docs/` | documentation fonctionnelle et comptable (guide utilisateur, plan de comptes OHADA) |
| `MEMOIRE_PROJET.md` | état du projet, règles de calcul, procédures et points en attente |

## Développement

Prérequis : Python 3.12 + [Poetry](https://python-poetry.org/), Node.js 20+, PostgreSQL 15
(ou Docker).

### 1. Configuration

Copier `.env.example` en `.env` à la racine et renseigner chaque valeur
(le fichier `.env` ne doit **jamais** être ajouté au dépôt).

### 2. Backend

```bash
cd backend
poetry install
poetry run python manage.py migrate
poetry run python manage.py installer_referentiels   # rôles, devises, TVA, société
poetry run python manage.py creer_administrateur     # mot de passe demandé à l'écran
poetry run python manage.py runserver                # http://localhost:8000
```

### 3. Frontend

```bash
cd frontend
npm install
npm run dev                                          # http://localhost:3000
```

### 4. Tests

La suite de tests exige une base PostgreSQL accessible (variable `DATABASE_URL`) :

```bash
cd backend
poetry run python manage.py test
```

Les tests couvrent les calculs du tableau de bord, les devises, la reprise Hypersoft
(comptabilité et factures), les paiements de reprise et l'installation neuve.

## Déploiement sur le serveur

Ne pas déployer à la main : tout passe par les scripts de `deploiement-serveur/`.

- **Installation neuve** (base vide, rechargement complet depuis Hypersoft) :
  [`deploiement-serveur/INSTALLATION_NEUVE.md`](deploiement-serveur/INSTALLATION_NEUVE.md)
- **Mise à jour** d'une installation existante, sans perte de données :
  [`deploiement-serveur/PROCEDURE_MISE_A_JOUR.md`](deploiement-serveur/PROCEDURE_MISE_A_JOUR.md)
- **Échanges avec Hypersoft** :
  [`deploiement-serveur/docs/HYPERSOFT_INTEGRATION.md`](deploiement-serveur/docs/HYPERSOFT_INTEGRATION.md)
- **Rôles et accès** :
  [`deploiement-serveur/docs/ROLES_ET_ACCES.md`](deploiement-serveur/docs/ROLES_ET_ACCES.md)

Le dossier Hypersoft d'origine n'est jamais modifié ni monté dans l'application : les exercices
sont **copiés** (`copier-hypersoft.ps1`) et l'application ne lit que cette copie.

## Règles de travail

1. Aucune modification directe sur le serveur : tout changement part de ce dépôt.
2. Tout calcul ajouté ou modifié vient avec ses tests ; la suite complète doit passer.
3. Les secrets (`.env`, mots de passe, clés) ne sont jamais versionnés.
