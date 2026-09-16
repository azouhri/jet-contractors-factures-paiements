"""
Rename the accounts of one e-mail domain to another (default jetcontrol.com -> jet-contractors.bj).

Only the login address changes: passwords, roles and history are kept. People log in with the
new address from then on. Without --executer the command only lists the changes.

    python manage.py changer_domaine_emails
    python manage.py changer_domaine_emails --executer [--ancien jetcontrol.com] [--nouveau jet-contractors.bj]
"""

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from users.accounts import EMAIL_DOMAIN, LEGACY_EMAIL_DOMAIN


class Command(BaseCommand):
    help = "Rename the login e-mail of every account of a domain (list only without --executer)"

    def add_arguments(self, parser):
        parser.add_argument("--ancien", default=LEGACY_EMAIL_DOMAIN)
        parser.add_argument("--nouveau", default=EMAIL_DOMAIN)
        parser.add_argument("--executer", action="store_true")

    def handle(self, *args, **options):
        User = get_user_model()
        old = options["ancien"].lstrip("@").lower()
        new = options["nouveau"].lstrip("@").lower()
        if old == new:
            raise CommandError("les deux domaines sont identiques")
        users = list(User.objects.filter(email__iendswith="@" + old).order_by("email"))
        if not users:
            self.stdout.write(f"Aucun compte en @{old}.")
            return

        plan, conflicts = [], []
        for user in users:
            target = user.email.rsplit("@", 1)[0].lower() + "@" + new
            if User.objects.filter(email__iexact=target).exclude(pk=user.pk).exists():
                conflicts.append(f"{user.email} -> {target} existe deja")
            plan.append((user, target))
        for user, target in plan:
            state = "actif" if user.is_active else "desactive"
            role = "administrateur" if user.is_superuser else ", ".join(user.groups.values_list("name", flat=True)) or "-"
            self.stdout.write(f"   {user.email:40s} -> {target:40s} ({role}, {state})")
        if conflicts:
            raise CommandError("adresses deja utilisees, rien n'a ete modifie : " + " ; ".join(conflicts))

        if not options["executer"]:
            self.stdout.write(self.style.WARNING(f"{len(plan)} compte(s) a renommer. Relancer avec --executer."))
            return
        with transaction.atomic():
            for user, target in plan:
                user.email = target
                user.save(update_fields=["email"])
        self.stdout.write(self.style.SUCCESS(
            f"{len(plan)} compte(s) renomme(s). Les mots de passe ne changent pas ; se connecter avec la nouvelle adresse."))
