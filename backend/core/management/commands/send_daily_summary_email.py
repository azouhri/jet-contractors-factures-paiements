import datetime
import logging
import os
from datetime import timedelta

from django.core.mail import EmailMultiAlternatives
from django.core.management.base import BaseCommand
from django.conf import settings
from django.template.loader import render_to_string
from django.utils import timezone
from django.contrib.auth import get_user_model
from django.contrib.contenttypes.models import ContentType
from django.db.models import Sum, Count, F, ExpressionWrapper, DateField
from django.db.models.functions import Coalesce

from invoicing.models import (
    Invoice, StatusHistory, PaymentRecord, Advance, 
    PaymentBatch, Supplier
)

logger = logging.getLogger(__name__)
User = get_user_model()

# Dictionnaire de traduction des statuts
STATUS_TRANSLATIONS = {
    # Statuts des factures
    'draft': 'Brouillon',
    'validated': 'Validée',
    'approved': 'Approuvée',
    'liability_posted': 'Comptabilisée',
    'paid_partial': 'Partiellement Payée',
    'paid_full': 'Payée',
    'payment_posted': 'Paiement Comptabilisé',
    
    # Statuts des avances
    'applied': 'Appliquée',
    'posted': 'Comptabilisée',
    'cleared': 'Soldée',
    
    # Statuts des paiements
    'pending': 'En Attente',
    'sent': 'Envoyé',
    'processing': 'En Traitement',
    'paid': 'Payé',
    
    # Méthodes de paiement
    'bank_transfer': 'Virement Bancaire',
    'credit_card': 'Carte de Crédit',
    'check': 'Chèque',
    'cash': 'Espèces',
    'other': 'Autre',
    
    # Types de document
    'invoice': 'Facture',
    'purchase_order': 'Bon de Commande',
    'delivery_note': 'Bon de Livraison',
}

class Command(BaseCommand):
    help = 'Sends a daily summary email to the CFO with key financial information'
    
    def add_arguments(self, parser):
        parser.add_argument(
            '--test',
            action='store_true',
            help='Send a test email to the console instead of to the CFO',
        )
        
        parser.add_argument(
            '--email',
            type=str,
            help='Override the destination email address for testing',
        )
        parser.add_argument(
            '--force',
            action='store_true',
            help='Send even when DAILY_EMAIL_ENABLED is false',
        )
    
    def handle(self, *args, **options):
        today = timezone.now().date()
        today_start = timezone.make_aware(datetime.datetime.combine(today, datetime.time.min))
        
        # Préparer les données pour l'email
        email_data = self.prepare_email_data()
        
        # Générer le contenu de l'email au format texte d'abord
        md_content = self.generate_markdown_content(**email_data)
        
        # Convertir le markdown en HTML
        html_content = self.convert_markdown_to_html(md_content)
        
        # Create email subject
        subject = f"Résumé journalier - {today.strftime('%d/%m/%Y')}"
        
        # Get email settings from settings.py or .env
        from_email = getattr(settings, 'EMAIL_SENDER', 'jetcontractors.bj@gmail.com')
        recipient_email = options.get('email') or getattr(settings, 'EMAIL_RECEPIENT', 'm.bozari@jet-contractors.bj')
        
        # Create email message
        email = EmailMultiAlternatives(
            subject=subject,
            body="Ce courriel nécessite un client de messagerie prenant en charge le HTML.",  # Plain text fallback
            from_email=from_email,
            to=[recipient_email],
        )
        email.attach_alternative(html_content, "text/html")
        
        if options['test']:
            # Écrire le contenu Markdown
            with open('test_email.md', 'w', encoding='utf-8') as f:
                f.write(md_content)
            
            # Écrire le contenu HTML
            with open('test_email.html', 'w', encoding='utf-8') as f:
                f.write(html_content)
                
            self.stdout.write(self.style.SUCCESS(f"Test email saved to test_email.html and test_email.md. Would be sent to {recipient_email}"))
        elif not getattr(settings, 'DAILY_EMAIL_ENABLED', True) and not options.get('force'):
            self.stdout.write(self.style.WARNING(
                f"DAILY_EMAIL_ENABLED=0: email not sent (would go to {recipient_email}); use --test to preview or --force to send anyway"))
        else:
            try:
                # Send the email
                email.send(fail_silently=False)
                self.stdout.write(self.style.SUCCESS(f"Daily summary email sent to {recipient_email}"))
                logger.info(f"Daily summary email sent to {recipient_email}")
            except Exception as e:
                self.stdout.write(self.style.ERROR(f"Failed to send email: {e}"))
                logger.error(f"Failed to send daily summary email: {e}", exc_info=True)
    
    def prepare_email_data(self):
        """
        Prépare toutes les données nécessaires pour l'email et les renvoie 
        dans un dictionnaire qui peut être utilisé par generate_markdown_content.
        """
        today = timezone.now().date()
        today_start = timezone.make_aware(datetime.datetime.combine(today, datetime.time.min))
        
        # Get all users who logged in today
        logins = User.objects.filter(last_login__gte=today_start).order_by('-last_login')
        
        # Get invoices created today
        invoices_created = Invoice.objects.filter(created_at__date=today).select_related('supplier', 'currency')
        
        # Traduire les statuts des factures créées aujourd'hui
        for invoice in invoices_created:
            invoice.status_fr = STATUS_TRANSLATIONS.get(invoice.status, invoice.status)
            invoice.document_type_fr = STATUS_TRANSLATIONS.get(invoice.document_type, invoice.document_type)
        
        # Get status changes today
        invoice_content_type = ContentType.objects.get_for_model(Invoice)
        status_changes_queryset = StatusHistory.objects.filter(
            changed_at__date=today,
            content_type=invoice_content_type
        ).select_related('changed_by')
        
        # Création d'une liste de transitions de statuts traduits
        status_changes = []
        for change in status_changes_queryset:
            # Traduire les statuts
            from_status_fr = STATUS_TRANSLATIONS.get(change.from_status, change.from_status)
            to_status_fr = STATUS_TRANSLATIONS.get(change.to_status, change.to_status)
            
            # Déterminer le nom de la personne qui a effectué le changement
            changed_by_name = ""
            if change.changed_by:
                if hasattr(change.changed_by, 'email') and change.changed_by.email:
                    changed_by_name = change.changed_by.email
                else:
                    changed_by_name = str(change.changed_by)
            
            # Créer un dictionnaire simple
            status_changes.append({
                "object_id": str(change.object_id),
                "from_status_fr": from_status_fr,
                "to_status_fr": to_status_fr,
                "changed_by_name": changed_by_name,
                "changed_at": change.changed_at,
            })
        
        # Get payments created today
        payments_created = PaymentRecord.objects.filter(payment_date=today).select_related('invoice', 'created_by')
        
        # Traduire les méthodes de paiement
        for payment in payments_created:
            payment.payment_method_fr = STATUS_TRANSLATIONS.get(payment.payment_method, payment.payment_method)
        
        # Get advances created today
        advances_created = Advance.objects.filter(created_at__date=today).select_related('supplier', 'currency')
        
        # Traduire les statuts des avances
        for advance in advances_created:
            advance.status_fr = STATUS_TRANSLATIONS.get(advance.status, advance.status)
        
        # Calculate due dates for invoices and find delayed ones
        delayed_invoices = Invoice.objects.filter(
            status__in=['approved', 'liability_posted', 'paid_partial'],
            remaining_amount__gt=0
        ).select_related('supplier', 'currency')
        
        # Now filter for invoices that are past due
        today_date = timezone.now().date()
        
        # Add days_overdue to each invoice
        for invoice in delayed_invoices:
            # Calculate due date based on payment terms method
            if invoice.supplier.payment_terms_eom:
                # Calculate end of invoice month
                last_day_of_month = (invoice.invoice_date.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)
                # Add payment terms days to end of month
                due_date = last_day_of_month + timedelta(days=invoice.supplier.payment_terms)
            else:
                # Standard method: directly from invoice date
                due_date = invoice.invoice_date + timedelta(days=invoice.supplier.payment_terms)
            
            invoice.due_date = due_date
            if due_date < today_date:
                invoice.days_overdue = (today_date - due_date).days
            else:
                invoice.days_overdue = 0
            invoice.status_fr = STATUS_TRANSLATIONS.get(invoice.status, invoice.status)
        
        # Only keep overdue invoices
        delayed_invoices = [invoice for invoice in delayed_invoices if invoice.days_overdue > 0]
        
        # Get payment batches created but not marked as paid after 3 days
        three_days_ago = today - timedelta(days=3)
        delayed_payments = PaymentBatch.objects.filter(
            status__in=['sent', 'processing'],
            created_at__date__lte=three_days_ago
        ).select_related('supplier', 'currency')
        
        # Add days_pending to each payment and translate status
        for payment in delayed_payments:
            payment.days_pending = (today_date - payment.payment_date).days
            payment.status_fr = STATUS_TRANSLATIONS.get(payment.status, payment.status)
        
        # Get top 3 suppliers with highest unpaid balances
        top_suppliers = (
            Invoice.objects
            .filter(status__in=['approved', 'liability_posted', 'paid_partial'], remaining_amount__gt=0)
            .values('supplier__legal_name')
            .annotate(
                total_remaining=Sum('remaining_amount'),
                invoice_count=Count('id')
            )
            .order_by('-total_remaining')[:3]
        )
        
        # Renvoyer toutes les données dans un dictionnaire
        return {
            'today': today,
            'logins': logins,
            'invoices_created': invoices_created,
            'status_changes': status_changes,
            'payments_created': payments_created,
            'advances_created': advances_created,
            'delayed_invoices': delayed_invoices,
            'delayed_payments': delayed_payments,
            'top_suppliers': top_suppliers
        }
    
    def generate_markdown_content(self, today, logins, invoices_created, status_changes, payments_created, 
                                  advances_created, delayed_invoices, delayed_payments, top_suppliers):
        """
        Génère le contenu de l'email au format Markdown.
        """
        md = f"# Résumé journalier – {today.strftime('%d/%m/%Y')}\n\n"
        
        # Section utilisateurs connectés
        md += f"## Utilisateurs connectés aujourd'hui ({len(logins)})\n\n"
        if logins:
            md += "| Nom | Email | Dernière connexion |\n"
            md += "|-----|-------|-------------------|\n"
            for user in logins:
                md += f"| {user.email} | {user.email} | {user.last_login.strftime('%H:%M:%S')} |\n"
        else:
            md += "*Aucun utilisateur connecté aujourd'hui.*\n\n"
        
        # Section factures créées
        md += f"\n## Factures créées aujourd'hui ({len(invoices_created)})\n\n"
        if invoices_created:
            md += "| Numéro | Fournisseur | Date Facture | Montant TTC | Statut |\n"
            md += "|--------|------------|--------------|-------------|--------|\n"
            for invoice in invoices_created:
                md += (f"| {invoice.invoice_number} | {invoice.supplier.legal_name} | " 
                      f"{invoice.invoice_date.strftime('%d/%m/%Y')} | "
                      f"{invoice.total_ttc:.2f} {invoice.currency.code} | "
                      f"{invoice.status_fr} |\n")
        else:
            md += "*Aucune facture créée aujourd'hui.*\n\n"
        
        # Section transitions de statut
        md += f"\n## Transitions de statut ({len(status_changes)})\n\n"
        if status_changes:
            md += "| Numéro Facture | De Statut | À Statut | Modifié par | Heure |\n"
            md += "|---------------|-----------|----------|-------------|-------|\n"
            for change in status_changes:
                md += (f"| {change['object_id']} | {change['from_status_fr']} | "
                      f"{change['to_status_fr']} | {change['changed_by_name']} | "
                      f"{change['changed_at'].strftime('%H:%M:%S')} |\n")
        else:
            md += "*Aucune transition de statut aujourd'hui.*\n\n"
        
        # Section paiements créés
        md += f"\n## Paiements créés aujourd'hui ({len(payments_created)})\n\n"
        if payments_created:
            md += "| Référence | Facture | Montant | Méthode | Créé par |\n"
            md += "|-----------|---------|---------|---------|----------|\n"
            for payment in payments_created:
                created_by = payment.created_by.email if payment.created_by and hasattr(payment.created_by, 'email') else ''
                md += (f"| {payment.reference_number if hasattr(payment, 'reference_number') else payment.id} | {payment.invoice.invoice_number} | "
                      f"{payment.amount:.2f} {payment.invoice.currency.code} | "
                      f"{payment.payment_method_fr} | {created_by} |\n")
        else:
            md += "*Aucun paiement créé aujourd'hui.*\n\n"
        
        # Section avances créées
        md += f"\n## Avances créées aujourd'hui ({len(advances_created)})\n\n"
        if advances_created:
            md += "| Référence | Fournisseur | Montant | Date Paiement | Statut |\n"
            md += "|-----------|------------|---------|---------------|--------|\n"
            for advance in advances_created:
                md += (f"| {advance.reference if hasattr(advance, 'reference') else advance.id} | {advance.supplier.legal_name} | "
                      f"{advance.amount:.2f} {advance.currency.code} | "
                      f"{advance.payment_date.strftime('%d/%m/%Y')} | {advance.status_fr} |\n")
        else:
            md += "*Aucune avance créée aujourd'hui.*\n\n"
        
        # Section factures en retard
        md += f"\n## ⚠️ Factures en retard ({len(delayed_invoices)})\n\n"
        if delayed_invoices:
            md += "| Numéro | Fournisseur | Date Facture | Date Échéance | Jours de retard | Montant dû |\n"
            md += "|--------|------------|--------------|---------------|----------------|------------|\n"
            for invoice in delayed_invoices:
                md += (f"| {invoice.invoice_number} | {invoice.supplier.legal_name} | "
                      f"{invoice.invoice_date.strftime('%d/%m/%Y')} | "
                      f"{invoice.due_date.strftime('%d/%m/%Y')} | {invoice.days_overdue} | "
                      f"{invoice.remaining_amount:.2f} {invoice.currency.code} |\n")
        else:
            md += "*Aucune facture en retard.*\n\n"
        
        # Section paiements en attente
        md += f"\n## ⚠️ Paiements en attente ({len(delayed_payments)})\n\n"
        if delayed_payments:
            md += "| Référence | Montant | Fournisseur | Date envoi | Jours d'attente | Statut |\n"
            md += "|-----------|---------|------------|------------|-----------------|--------|\n"
            for payment in delayed_payments:
                md += (f"| {payment.batch_number if hasattr(payment, 'batch_number') else payment.id} | {payment.total_amount:.2f} {payment.currency.code} | "
                      f"{payment.supplier.legal_name} | {payment.payment_date.strftime('%d/%m/%Y')} | "
                      f"{payment.days_pending} | {payment.status_fr} |\n")
        else:
            md += "*Aucun paiement en attente.*\n\n"
        
        # Section Top 3 fournisseurs
        md += f"\n## Top 3 fournisseurs (solde impayé)\n\n"
        if top_suppliers:
            md += "| Fournisseur | Nombre de factures | Montant total |\n"
            md += "|------------|-------------------|---------------|\n"
            for supplier in top_suppliers:
                md += (f"| {supplier['supplier__legal_name']} | {supplier['invoice_count']} | "
                      f"{supplier['total_remaining']:.2f} |\n")
        else:
            md += "*Aucun fournisseur avec des factures impayées.*\n\n"
        
        # Pied de page
        md += f"\n\n---\n\nEnvoyé automatiquement à {timezone.now().strftime('%H:%M')} depuis JEC Control\n"
        
        return md
    
    def convert_markdown_to_html(self, markdown_content):
        """
        Convertit le contenu Markdown en HTML avec un style CSS intégré.
        """
        try:
            # Essayer d'utiliser markdown s'il est installé
            import markdown
            html = markdown.markdown(markdown_content, extensions=['tables'])
        except ImportError:
            # Sinon, utiliser une conversion basique
            html = self.basic_markdown_to_html(markdown_content)
        
        # Ajouter le CSS
        css = """
        <style>
            body {
                font-family: Arial, sans-serif;
                line-height: 1.5;
                color: #333;
                max-width: 800px;
                margin: 0 auto;
            }
            h1 {
                color: #1a5276;
                font-size: 22px;
                border-bottom: 1px solid #ddd;
                padding-bottom: 10px;
            }
            h2 {
                color: #2874a6;
                font-size: 18px;
                margin-top: 20px;
                margin-bottom: 10px;
            }
            table {
                width: 100%;
                border-collapse: collapse;
                margin-bottom: 20px;
            }
            th {
                background-color: #eaf2f8;
                text-align: left;
                padding: 8px;
                border: 1px solid #ddd;
            }
            td {
                padding: 8px;
                border: 1px solid #ddd;
            }
            hr {
                border: 0;
                border-top: 1px solid #ddd;
                margin: 20px 0;
            }
            em {
                font-style: italic;
                color: #777;
            }
        </style>
        """
        
        # Construire le document HTML complet
        full_html = f"""
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="UTF-8" />
            <meta name="viewport" content="width=device-width, initial-scale=1.0" />
            <title>Résumé journalier</title>
            {css}
          </head>
          <body>
            {html}
          </body>
        </html>
        """
        
        return full_html
    
    def basic_markdown_to_html(self, markdown_content):
        """
        Fonction de secours pour convertir le Markdown en HTML basique 
        si le module markdown n'est pas disponible
        """
        html = markdown_content
        
        # Convertir les titres
        html = html.replace('# ', '<h1>').replace('\n\n## ', '</h1>\n\n<h2>').replace('\n\n', '</h2>\n\n')
        
        # Convertir les listes et tableaux (implémentation très basique)
        lines = html.split('\n')
        in_table = False
        html_lines = []
        
        for line in lines:
            if line.startswith('|') and line.endswith('|'):
                if not in_table:
                    html_lines.append('<table>')
                    in_table = True
                
                if '---' in line:  # Ligne de séparation d'en-tête
                    continue
                    
                cells = line.split('|')[1:-1]  # Exclure les | du début et de la fin
                html_line = '<tr>'
                for cell in cells:
                    if line == lines[0] or line == lines[1]:  # En-tête
                        html_line += f'<th>{cell.strip()}</th>'
                    else:
                        html_line += f'<td>{cell.strip()}</td>'
                html_line += '</tr>'
                html_lines.append(html_line)
            else:
                if in_table:
                    html_lines.append('</table>')
                    in_table = False
                
                # Convertir les italiques
                if line.startswith('*') and line.endswith('*'):
                    line = f'<em>{line[1:-1]}</em>'
                
                # Convertir les séparateurs
                if line == '---':
                    line = '<hr>'
                    
                html_lines.append(line)
        
        if in_table:
            html_lines.append('</table>')
        
        return '\n'.join(html_lines) 