"""
Create the administrator account of a new installation (admin@jet-contractors.bj).

The password is typed by the person installing the server (it is never written in a script
or a file). Nothing is changed when an administrator already exists.

    python manage.py creer_administrateur [--email admin@jet-contractors.bj] [--nom "Administrateur"]
    python manage.py creer_administrateur --mot-de-passe-plus-tard
        (account without a usable password; set it later with: python manage.py changepassword <email>)
"""

import getpass

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError

from users.accounts import ADMIN_EMAIL, admin_user


class Command(BaseCommand):
    help = "Create the administrator account (password typed at the prompt)"

    def add_arguments(self, parser):
        parser.add_argument("--email", default=ADMIN_EMAIL)
        parser.add_argument("--nom", default="Administrateur")
        parser.add_argument("--mot-de-passe-plus-tard", dest="later", action="store_true",
                            help="create the account without a usable password (set it with changepassword)")

    def handle(self, *args, **options):
        existing = admin_user()
        if existing is not None:
            self.stdout.write(self.style.WARNING(
                f"Un administrateur existe deja : {existing.email}. Rien n'est modifie "
                f"(changer son mot de passe : python manage.py changepassword {existing.email})."))
            return
        email = options["email"].strip().lower()
        user_model = get_user_model()
        if options["later"]:
            user = user_model.objects.create_superuser(email=email, name=options["nom"], password=None)
            user.set_unusable_password()
            user.save(update_fields=["password"])
            self.stdout.write(self.style.SUCCESS(
                f"Administrateur cree sans mot de passe : {email}. Le definir avec : "
                f"python manage.py changepassword {email}"))
            return
        for _attempt in range(3):
            password = getpass.getpass(f"Mot de passe pour {email} : ")
            if password != getpass.getpass("Confirmer le mot de passe : "):
                self.stderr.write("Les deux mots de passe sont differents.")
                continue
            try:
                validate_password(password, user_model(email=email))
            except ValidationError as error:
                self.stderr.write("Mot de passe refuse : " + " ".join(error.messages))
                continue
            user_model.objects.create_superuser(email=email, name=options["nom"], password=password)
            self.stdout.write(self.style.SUCCESS(f"Administrateur cree : {email}"))
            return
        raise CommandError("Administrateur non cree (3 essais).")
