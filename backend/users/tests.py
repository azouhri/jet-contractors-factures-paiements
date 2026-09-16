from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import CommandError, call_command
from django.test import TestCase

from users.accounts import ADMIN_EMAIL, admin_user


class EmailDomainTests(TestCase):

    def setUp(self):
        User = get_user_model()
        self.admin = User.objects.create_superuser(email="admin@jetcontrol.com", name="DG", password="secret-DG-1")
        User.objects.create_user(email="assistant1@jetcontrol.com", name="A", password="x")
        User.objects.create_user(email="p.dupont@autre.bj", name="P", password="x")

    def test_rename_keeps_password_and_other_domains(self):
        out = StringIO()
        call_command("changer_domaine_emails", stdout=out)          # preview
        self.assertTrue(get_user_model().objects.filter(email="admin@jetcontrol.com").exists())
        call_command("changer_domaine_emails", "--executer", stdout=out)
        User = get_user_model()
        self.assertEqual(sorted(User.objects.exclude(email="AnonymousUser").values_list("email", flat=True)),
                         ["admin@jet-contractors.bj", "assistant1@jet-contractors.bj", "p.dupont@autre.bj"])
        self.assertTrue(User.objects.get(email=ADMIN_EMAIL).check_password("secret-DG-1"))
        self.assertEqual(admin_user().pk, self.admin.pk)

    def test_conflict_changes_nothing(self):
        get_user_model().objects.create_user(email="assistant1@jet-contractors.bj", name="B", password="x")
        with self.assertRaises(CommandError):
            call_command("changer_domaine_emails", "--executer", stdout=StringIO())
        self.assertTrue(get_user_model().objects.filter(email="admin@jetcontrol.com").exists())

    def test_seed_users_does_not_create_a_second_admin(self):
        call_command("seed_users", stdout=StringIO())
        User = get_user_model()
        self.assertEqual(User.objects.filter(is_superuser=True).count(), 1)
        self.assertTrue(User.objects.filter(email="treasury2@jet-contractors.bj").exists())


class DemoCleanupAccountsTests(TestCase):

    def test_only_seeded_role_accounts_are_removed(self):
        User = get_user_model()
        User.objects.create_superuser(email=ADMIN_EMAIL, name="DG", password="x")
        for email in ("assistant1@jet-contractors.bj", "manager2@jetcontrol.com",
                      "m.bozari@jet-contractors.bj", "assistant9@jet-contractors.bj"):
            User.objects.create_user(email=email, name="U", password="x")
        call_command("nettoyer_donnees_demo", "--executer", "--supprimer-comptes-test", stdout=StringIO())
        self.assertEqual(sorted(User.objects.exclude(email="AnonymousUser").values_list("email", flat=True)),
                         [ADMIN_EMAIL, "assistant9@jet-contractors.bj", "m.bozari@jet-contractors.bj"])
