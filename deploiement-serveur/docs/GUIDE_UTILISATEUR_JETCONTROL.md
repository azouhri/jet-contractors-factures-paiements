# Guide utilisateur — Factures et paiements Jet Contractors

Ce guide est destiné à vous aider à comprendre et à utiliser efficacement toutes les fonctionnalités de l'application l'application.

## Table des matières

1. [Introduction](#introduction)
2. [Tableau de bord](#tableau-de-bord)
   - [Aperçu des statistiques](#aperçu-des-statistiques)
   - [Comment sont calculées les métriques](#comment-sont-calculées-les-métriques)
3. [Gestion des factures](#gestion-des-factures)
   - [Cycle de vie d'une facture](#cycle-de-vie-dune-facture)
   - [Création d'une facture](#création-dune-facture)
   - [Validation et approbation](#validation-et-approbation-des-factures)
   - [Paiement des factures](#paiement-des-factures)
4. [Gestion des paiements](#gestion-des-paiements)
   - [Cycle de vie d'un paiement](#cycle-de-vie-dun-paiement)
   - [Création d'un lot de paiement](#création-dun-lot-de-paiement)
   - [Validation et envoi](#validation-et-envoi-des-paiements)
   - [Suivi des paiements](#suivi-des-paiements)
5. [Gestion des avances](#gestion-des-avances)
   - [Cycle de vie d'une avance](#cycle-de-vie-dune-avance)
   - [Création d'une avance](#création-dune-avance)
   - [Application des avances](#application-des-avances)
   - [Compensation des avances](#compensation-des-avances)
6. [Conseils d'utilisation](#conseils-dutilisation)

## Introduction

L'application est une application de gestion financière qui permet le suivi des factures, des paiements et des avances. Elle offre des fonctionnalités puissantes pour gérer le cycle complet du processus de facturation et de paiement, avec un tableau de bord d'analyse pour suivre les métriques clés.

## Tableau de bord

### Aperçu des statistiques

Le tableau de bord principal présente plusieurs onglets d'analyse :

![Dashboard Structure](https://via.placeholder.com/800x400?text=Dashboard+Structure)

1. **Aperçu** - Résumé global de la situation financière
2. **Factures** - Analyse détaillée des factures
3. **Paiements** - Analyse détaillée des paiements
4. **Fournisseurs** - Analyse par fournisseur
5. **Cycle de vie** - Analyse des délais de traitement

### Comment sont calculées les métriques

#### Métriques principales

| Métrique                               | Description                                             | Calcul                                                                                |
| -------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **Montant total en attente**           | Somme de toutes les factures approuvées mais non payées | Somme du montant des factures avec statut "approved" ou "liability_posted"            |
| **Montant mensuel facturé**            | Total des factures du mois en cours                     | Somme du montant des factures créées dans le mois courant                             |
| **Montant mensuel payé**               | Total des paiements du mois en cours                    | Somme du montant des paiements avec statut "paid" ou "posted" dans le mois courant    |
| **Pourcentage des factures en retard** | Proportion des factures dépassant le délai de paiement  | (Nombre de factures en retard / Nombre total de factures approuvées) × 100            |
| **Total des avances émises**           | Montant total des avances accordées                     | Somme du montant des avances avec statut "approved", "posted", "applied" ou "cleared" |
| **Avances restantes**                  | Solde des avances non utilisées                         | Somme du montant restant sur les avances avec statut "posted" ou "applied"            |
| **Utilisation des avances**            | Taux d'utilisation des avances                          | (1 - (Total des montants restants / Total des avances émises)) × 100                  |

#### Graphiques et visualisations

1. **Répartition par statut** - Graphiques circulaires montrant la distribution des factures, paiements et avances par statut
2. **Distribution par devise** - Répartition des transactions par devise
3. **Évolution mensuelle** - Graphique linéaire montrant l'évolution des montants mensuels
4. **Principaux fournisseurs** - Graphique à barres des fournisseurs les plus importants par montant

## Gestion des factures

### Cycle de vie d'une facture

Une facture dans l'application passe par plusieurs étapes de son enregistrement jusqu'à son règlement complet :

```
Brouillon → Validée → Approuvée → Dette comptabilisée → Partiellement payée (optionnel) → Entièrement payée → Paiement comptabilisé
```

![Invoice Lifecycle](https://via.placeholder.com/800x200?text=Cycle+de+vie+Facture)

Chaque transition entre statuts est enregistrée et permet l'analyse des délais de traitement dans l'onglet "Cycle de vie" du tableau de bord.

| Statut                    | Description                            | Actions possibles                              |
| ------------------------- | -------------------------------------- | ---------------------------------------------- |
| **Brouillon**             | Facture nouvellement créée             | Modifier, Supprimer, Soumettre pour validation |
| **Validée**               | Facture validée par un assistant       | Approuver, Renvoyer en brouillon               |
| **Approuvée**             | Facture approuvée par un manager       | Comptabiliser la dette, Créer un paiement      |
| **Dette comptabilisée**   | Facture enregistrée en comptabilité    | Créer un paiement                              |
| **Partiellement payée**   | Facture ayant reçu un paiement partiel | Payer le solde                                 |
| **Entièrement payée**     | Facture intégralement payée            | Comptabiliser le paiement                      |
| **Paiement comptabilisé** | Paiement enregistré en comptabilité    | Aucune                                         |

### Création d'une facture

Pour créer une nouvelle facture :

1. Accédez à la page "Factures"
2. Cliquez sur le bouton "Créer une facture"
3. Remplissez les informations requises :
   - Sélectionnez un fournisseur
   - Entrez le numéro de facture
   - Saisissez la date de facture
   - Ajoutez les lignes de facture (description, montant, taxe)
4. Enregistrez la facture

![Create Invoice](https://via.placeholder.com/800x600?text=Création+Facture)

### Validation et approbation des factures

Le processus de validation et d'approbation assure un contrôle à plusieurs niveaux :

1. **Validation** (par un assistant ou comptable) :

   - Vérification des données de base
   - Vérification de la conformité de la facture
   - Attribution du code analytique

2. **Approbation** (par un manager) :
   - Vérification finale
   - Autorisation de paiement

Pour valider une facture :

1. Accédez à la liste des factures
2. Sélectionnez la facture à valider
3. Cliquez sur "Valider"
4. La facture passe au statut "Validée"

### Paiement des factures

Une fois approuvée, une facture peut être payée :

1. Sélectionnez une ou plusieurs factures à payer
2. Cliquez sur "Créer un paiement"
3. Vérifiez les montants à payer
4. Confirmez pour créer un lot de paiement

## Gestion des paiements

### Cycle de vie d'un paiement

Les paiements suivent leur propre cycle de vie :

```
En attente → Validé → Envoyé → En traitement → Payé → Comptabilisé
```

![Payment Lifecycle](https://via.placeholder.com/800x200?text=Cycle+de+vie+Paiement)

| Statut            | Description                              | Actions possibles            |
| ----------------- | ---------------------------------------- | ---------------------------- |
| **En attente**    | Lot de paiement créé                     | Modifier, Supprimer, Valider |
| **Validé**        | Paiement validé par un comptable         | Envoyer à la banque (trésorerie) |
| **Envoyé**        | Paiement transmis à la banque            | Marquer en traitement        |
| **En traitement** | Paiement en cours de traitement bancaire | Marquer comme payé           |
| **Payé**          | Paiement effectué                        | Comptabiliser                |
| **Comptabilisé**  | Paiement enregistré en comptabilité      | Aucune                       |

### Création d'un lot de paiement

Pour créer un nouveau lot de paiement :

1. Depuis la page "Factures", sélectionnez les factures à payer
2. Cliquez sur "Créer un paiement"
3. Ajustez les montants si nécessaire (paiements partiels)
4. Confirmez pour créer le lot

Un lot = **un seul virement** : toutes les factures sélectionnées d'un même fournisseur et d'une même devise
sont regroupées dans un lot (un ordre de paiement listant les factures, un montant total). Si la sélection
mélange plusieurs devises ou plusieurs fournisseurs, l'application crée automatiquement un lot par couple
fournisseur / devise. Le lot est payé depuis le compte bancaire de Jet Contractors tenu dans la devise du lot
(compte EUR pour un lot en EUR, compte XOF pour un lot en XOF) ; ce compte est proposé par défaut à l'envoi.

Alternativement :

1. Accédez à la page "Paiements"
2. Cliquez sur "Nouveau lot de paiement"
3. Sélectionnez les factures à inclure
4. Ajustez les montants et confirmez

### Validation et envoi des paiements

Pour traiter un lot de paiement :

1. **Validation** (par un comptable) :

   - Vérifiez les détails du lot
   - Cliquez sur "Valider"

2. **Envoi à la banque** (par la trésorerie) :
   - Après validation, cliquez sur "Envoyer"
   - Le compte bancaire de la société proposé est celui de la devise du lot (seuls les comptes de cette
     devise sont proposés ; un compte d'une autre devise est refusé)
   - Vérifiez les coordonnées bancaires du fournisseur (le compte du fournisseur dans la devise du lot est
     proposé en premier ; un avertissement s'affiche si la devise diffère)
   - Confirmez l'envoi

### Suivi des paiements

Après l'envoi à la banque :

1. Utilisez "Marquer en traitement" quand le paiement est en cours
2. Utilisez "Marquer comme payé" quand le paiement est effectué
3. Pour les paiements en devise étrangère, vous devrez saisir le taux de change appliqué
4. Une fois payé, utilisez "Comptabiliser" pour finaliser l'enregistrement comptable

## Gestion des avances

### Cycle de vie d'une avance

Les avances suivent un cycle de vie spécifique :

```
Brouillon → Validée → Approuvée → Comptabilisée → Appliquée → Soldée
```

![Advance Lifecycle](https://via.placeholder.com/800x200?text=Cycle+de+vie+Avance)

| Statut            | Description                               | Actions possibles                              |
| ----------------- | ----------------------------------------- | ---------------------------------------------- |
| **Brouillon**     | Avance nouvellement créée                 | Modifier, Supprimer, Soumettre pour validation |
| **Validée**       | Avance validée par un assistant           | Approuver, Renvoyer en brouillon               |
| **Approuvée**     | Avance approuvée par un manager           | Comptabiliser                                  |
| **Comptabilisée** | Avance enregistrée en comptabilité        | Appliquer à des factures                       |
| **Appliquée**     | Avance partiellement utilisée             | Continuer à appliquer, Solder                  |
| **Soldée**        | Avance entièrement utilisée ou remboursée | Aucune                                         |

### Création d'une avance

Pour créer une nouvelle avance :

1. Accédez à la page "Avances"
2. Cliquez sur "Créer une avance"
3. Remplissez les informations requises :
   - Sélectionnez un fournisseur
   - Entrez une référence
   - Saisissez le montant de l'avance
   - Ajoutez une date de paiement et des notes si nécessaire
4. Enregistrez l'avance

### Application des avances

Une fois comptabilisée, une avance peut être appliquée à des factures :

1. Lors de la création d'un paiement, cochez "Appliquer les avances disponibles"
2. Le système proposera automatiquement d'utiliser les avances disponibles
3. Ajustez les montants si nécessaire
4. Confirmez pour créer le paiement avec application des avances

### Compensation des avances

Lorsqu'une avance n'est plus nécessaire ou a été remboursée :

1. Accédez à la liste des avances
2. Sélectionnez l'avance à solder
3. Cliquez sur "Marquer comme soldée"
4. Confirmez la compensation

## Conseils d'utilisation

1. **Recherche et filtrage** : Utilisez la barre de recherche et les filtres pour trouver rapidement les éléments que vous cherchez
2. **Tableau de bord** : Consultez régulièrement le tableau de bord pour une vision globale de la situation
3. **Cycle de vie** : Utilisez l'onglet "Cycle de vie" pour identifier les goulots d'étranglement dans vos processus
4. **Exports** : Utilisez les fonctions d'export (PDF, CSV) pour les besoins de reporting externe
5. **Notes** : Ajoutez des notes détaillées aux factures et avances pour faciliter le suivi
