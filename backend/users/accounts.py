"""
Addresses of the accounts created by the installation scripts (seed_users).

Jet Contractors' domain is jet-contractors.bj. The first installations used
jetcontrol.com; changer_domaine_emails renames those accounts.
"""

EMAIL_DOMAIN = "jet-contractors.bj"
LEGACY_EMAIL_DOMAIN = "jetcontrol.com"

ADMIN_EMAIL = f"admin@{EMAIL_DOMAIN}"
SEED_ROLES = ["assistant", "manager", "accountant", "treasury"]
SEED_COUNT = 2


def seed_email(role, number, domain=EMAIL_DOMAIN):
    return f"{role}{number}@{domain}"


def test_account_emails(domain=EMAIL_DOMAIN):
    """The role accounts created by seed_users (password test123), not the admin."""
    return [seed_email(role, i, domain) for role in SEED_ROLES for i in range(1, SEED_COUNT + 1)]


def admin_user():
    """The installation's administrator (new or old address), else the first active superuser."""
    from django.contrib.auth import get_user_model
    User = get_user_model()
    for email in (ADMIN_EMAIL, f"admin@{LEGACY_EMAIL_DOMAIN}"):
        user = User.objects.filter(email__iexact=email).first()
        if user:
            return user
    return User.objects.filter(is_superuser=True, is_active=True).order_by("id").first()


def admin_user_or_fail():
    """admin_user(), raising the user model's DoesNotExist when there is none."""
    from django.contrib.auth import get_user_model
    user = admin_user()
    if user is None:
        raise get_user_model().DoesNotExist("no administrator account")
    return user
