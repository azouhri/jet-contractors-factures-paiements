# Daily Summary Email for CFO

Ce document décrit la fonctionnalité de rapport financier quotidien envoyé par e-mail au Directeur Financier.

## Fonctionnalités

L'e-mail quotidien contient les informations suivantes:

1. **Utilisateurs connectés aujourd'hui** - Liste des utilisateurs qui se sont connectés depuis 00:00
2. **Factures créées aujourd'hui** - Aperçu des nouvelles factures
3. **Transitions de statut** - Changements de statut pour les factures
4. **Paiements créés aujourd'hui** - Nouveaux paiements enregistrés
5. **Avances créées aujourd'hui** - Nouvelles avances créées
6. **Factures en retard** - Factures approuvées/postées avec des paiements en retard
7. **Paiements en attente** - Lots de paiements créés mais pas encore marqués comme payés
8. **Top 3 fournisseurs** - Fournisseurs avec les soldes impayés les plus élevés

## Configuration

Les paramètres de messagerie sont configurés dans le fichier `.env` dans le répertoire `backend/`:

```
EMAIL_PROVIDER=gmail
EMAIL_RECEPIENT=m.bozari@jet-contractors.bj
EMAIL_SENDER=jetcontractors.bj@gmail.com
EMAIL_PASSWORD=<mot de passe d'application Gmail, jamais dans la doc>
EMAIL_PORT=587
EMAIL_HOST=smtp.gmail.com
EMAIL_USE_TLS=True
EMAIL_USE_SSL=False

# Optionnel: pour changer l'heure d'envoi (par défaut 18:00)
DAILY_EMAIL_HOUR=18
DAILY_EMAIL_MINUTE=0
```

## Fonctionnement

### Exécution automatique intégrée

**L'e-mail est automatiquement envoyé tous les jours à 18:00 dès que l'application Django démarre.**

Le planificateur est intégré directement dans l'application Django et démarre automatiquement lorsque le serveur est lancé. Aucune configuration supplémentaire n'est nécessaire.

### Contrôle du planificateur

Pour vérifier l'état du planificateur:

```bash
python manage.py control_email_scheduler status
```

Pour voir quand le prochain e-mail sera envoyé:

```bash
python manage.py control_email_scheduler time
```

### Exécution manuelle

Pour envoyer l'e-mail manuellement ou pour tester:

```bash
python manage.py control_email_scheduler test
```

Pour l'envoyer à une autre adresse e-mail:

```bash
python manage.py control_email_scheduler test --email=autre@email.com
```

Ou utiliser directement la commande sous-jacente:

```bash
python manage.py send_daily_summary_email
```

Pour tester sans envoyer:

```bash
python manage.py send_daily_summary_email --test
```

## Méthodes d'exécution alternatives

### Méthode 1: Scheduler Python autonome

Si l'intégration à Django ne fonctionne pas, vous pouvez utiliser le scheduler Python autonome:

```bash
python schedule_daily_email.py
```

Il existe aussi des scripts de lancement:

- Windows: `start_daily_email_scheduler.bat`
- Linux/Unix: `./start_daily_email_scheduler.sh`

### Méthode 2: Via Celery (si disponible)

Si Celery est installé, il sera également utilisé pour planifier l'envoi:

1. Installation:

```bash
poetry add celery django-celery-beat
```

2. Démarrer le worker Celery:

```bash
celery -A core worker -l INFO
```

3. Démarrer Celery Beat:

```bash
celery -A core beat -l INFO
```

## Structure des fichiers

- HTML Template: `backend/templates/emails/daily_summary.html`
- Commande principale: `backend/core/management/commands/send_daily_summary_email.py`
- Scheduler intégré: `backend/core/scheduler.py` et `backend/core/apps.py`
- Contrôle du scheduler: `backend/core/management/commands/control_email_scheduler.py`
- Scheduler autonome: `backend/schedule_daily_email.py`
- Configuration Celery: `backend/core/celery.py` et `backend/core/tasks.py`
