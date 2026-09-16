import os
import logging
import re
from datetime import datetime
from django.conf import settings
from django.utils.translation import gettext_lazy as _
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import cm, mm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image, KeepTogether
from io import BytesIO
from django.core.files.base import ContentFile
from django.contrib.auth import get_user_model
import io

# For DOCX generation
from docx import Document as DocxDocument
from docx.shared import Pt, Cm, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

# Import the Document model - adjust path if necessary
try:
    from documents.models import Document
except ImportError:
    Document = None

# Import the Company model
try:
    from invoicing.models import Company
except ImportError:
    Company = None

logger = logging.getLogger(__name__)


def get_payment_order_path(payment_batch):
    """Get the path for payment order PDF"""
    # Ensure payment_orders directory exists under media
    base_path = os.path.join(settings.MEDIA_ROOT, 'payment_orders')
    os.makedirs(base_path, exist_ok=True)
    return os.path.join(base_path, f"PO_{payment_batch.id}.pdf")


def get_payment_order_docx_path(payment_batch):
    """Get the path for payment order DOCX"""
    # Ensure payment_orders directory exists under media
    base_path = os.path.join(settings.MEDIA_ROOT, 'payment_orders')
    os.makedirs(base_path, exist_ok=True)
    return os.path.join(base_path, f"PO_{payment_batch.id}.docx")


def num_to_words_fr(num):
    """Convert number to French words"""
    units = ['', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf']
    tens = ['', 'dix', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante-dix', 'quatre-vingt', 'quatre-vingt-dix']
    
    def _to_words(n):
        if n < 20:
            return units[n]
        elif n < 100:
            ten, unit = divmod(n, 10)
            if ten == 7:
                return tens[6] + ('-et-' if unit == 1 else '-') + units[10 + unit]
            elif ten == 9:
                return tens[8] + ('-' + units[10 + unit])
            else:
                return tens[ten] + ('-et-' if unit == 1 and ten != 8 else '-' if unit else '') + units[unit]
        elif n < 1000:
            hundred, rest = divmod(n, 100)
            if hundred == 1:
                return 'cent' + (' ' + _to_words(rest) if rest else '')
            else:
                return units[hundred] + ' cent' + ('s' if hundred > 1 and rest == 0 else '') + (' ' + _to_words(rest) if rest else '')
        elif n < 1000000:
            thousand, rest = divmod(n, 1000)
            if thousand == 1:
                return 'mille' + (' ' + _to_words(rest) if rest else '')
            else:
                return _to_words(thousand) + ' mille' + (' ' + _to_words(rest) if rest else '')
        elif n < 1000000000:
            million, rest = divmod(n, 1000000)
            if million == 1:
                return 'un million' + (' ' + _to_words(rest) if rest else '')
            else:
                return _to_words(million) + ' millions' + (' ' + _to_words(rest) if rest else '')
    
    if num == 0:
        return 'zéro'
    
    # Handle decimals
    if isinstance(num, float) or '.' in str(num) or ',' in str(num):
        str_num = str(num).replace(',', '.')
        try:
            integer_part, decimal_part = str_num.split('.')
            if len(decimal_part) == 1:
                decimal_part += '0'
            elif len(decimal_part) > 2:
                decimal_part = decimal_part[:2]
            
            integer_words = _to_words(int(integer_part))
            
            if int(decimal_part) == 0:
                return integer_words
            
            decimal_words = _to_words(int(decimal_part))
            return f"{integer_words} virgule {decimal_words}"
        except:
            return _to_words(int(num))
    
    return _to_words(int(num))


def format_amount_in_words(amount, currency):
    """Format the amount in words with currency"""
    # Split amount into integer and decimal parts
    amount_str = str(amount).replace(',', '.')
    
    # Handle the case where amount is an integer
    if '.' not in amount_str:
        integer_part = int(amount_str)
        cents = 0
    else:
        try:
            parts = amount_str.split('.')
            integer_part = int(parts[0])
            
            # Ensure cents has 2 digits
            cents_str = parts[1]
            if len(cents_str) == 1:
                cents_str += '0'
            elif len(cents_str) > 2:
                cents_str = cents_str[:2]
            
            cents = int(cents_str)
        except (ValueError, IndexError):
            integer_part = int(float(amount_str))
            cents = 0
    
    # Get words for the integer part
    integer_words = num_to_words_fr(integer_part)
    
    # Get currency name
    currency_name = currency.name if hasattr(currency, 'name') else currency
    
    # Format the result
    if cents == 0:
        return f"{integer_words} {currency_name}"
    else:
        cents_words = num_to_words_fr(cents)
        return f"{integer_words} {currency_name} et {cents_words} centimes"


def generate_payment_order_pdf(payment_batch):
    """Generate PDF payment order for a payment batch"""
    try:
        # Create buffer for PDF
        buffer = BytesIO()
        
        # Create the document
        doc = SimpleDocTemplate(
            buffer,
            pagesize=A4,
            rightMargin=2*cm,
            leftMargin=2*cm,
            topMargin=2*cm,
            bottomMargin=2*cm
        )
        
        # Define styles
        styles = getSampleStyleSheet()
        title_style = styles['Heading1']
        title_style.alignment = 1  # Center alignment
        
        subtitle_style = styles['Heading2']
        normal_style = styles['Normal']
        
        bold_style = ParagraphStyle(
            'Bold',
            parent=normal_style,
            fontName='Helvetica-Bold'
        )
        
        # Create a centered bold style for headers
        header_bold_style = ParagraphStyle(
            'HeaderBold',
            parent=normal_style,
            fontName='Helvetica-Bold',
            alignment=1  # Center alignment
        )
        
        header_style = ParagraphStyle(
            'Header',
            parent=styles['Heading3'],
            textColor=colors.navy,
            spaceAfter=6
        )
        
        # Company info style
        company_style = ParagraphStyle(
            'Company',
            parent=normal_style,
            fontSize=9,
            textColor=colors.black
        )
        
        # Table cell style with wrapping
        table_cell_style = ParagraphStyle(
            'TableCell',
            parent=normal_style,
            fontSize=10,
            leading=12,
            wordWrap='CJK'
        )
        
        # Signature style
        signature_style = ParagraphStyle(
            'Signature',
            parent=normal_style,
            alignment=1,  # Center alignment
            fontSize=10
        )
        
        # Start building the document content
        story = []
        
        # Add logo at the top left
        logo_path = os.path.join(settings.MEDIA_ROOT, 'logo.png')
        if os.path.exists(logo_path):
            try:
                # Reduced size from 2*cm to 1.5*cm
                logo = Image(logo_path, width=1.5*cm, height=1.5*cm)
                # Use table to position at top left with no additional padding
                logo_table = Table([[logo]], colWidths=[1.5*cm])
                logo_table.setStyle(TableStyle([
                    ('ALIGN', (0, 0), (0, 0), 'LEFT'),
                    ('LEFTPADDING', (0, 0), (0, 0), 0),
                    ('TOPPADDING', (0, 0), (0, 0), 0),
                ]))
                story.append(logo_table)
                story.append(Spacer(1, 0.3*cm))  # Reduced spacing after logo
            except Exception as e:
                logger.warning(f"Could not add logo: {str(e)}")
        else:
            logger.warning(f"Logo not found at {logo_path}")
        
        # Add date in top
        payment_date = datetime.now()
        if hasattr(payment_batch, 'payment_date') and payment_batch.payment_date:
            payment_date = payment_batch.payment_date
        
        date_str = payment_date.strftime("%d-%m-%Y")
        date_paragraph = Paragraph(f"Date {date_str}", normal_style)
        story.append(date_paragraph)
        story.append(Spacer(1, 0.5*cm))
        
        # Add formal recipient address - use the bank from the company bank account
        bank_name = ""
        
        # First try to get directly from payment_batch.company_bank_account
        if payment_batch.company_bank_account:
            bank_name = payment_batch.company_bank_account.bank_name
        
        # Format recipient information
        recipient_text = f"A l'aimable attention de M. Le Directeur De<br/>{bank_name}<br/>Cotonou, BENIN"
        story.append(Paragraph(recipient_text, normal_style))
        story.append(Spacer(1, 0.8*cm))  # Reduced space
        
        # Add reference and subject - use payment batch number for reference
        batch_ref = payment_batch.id
        if payment_batch.batch_number:
            batch_ref = payment_batch.batch_number
            
        ref_number = f"Virement/{batch_ref}/{payment_date.strftime('%Y')}"
        ref_text = f"<b>Réf</b> : {ref_number}"
        story.append(Paragraph(ref_text, normal_style))
        
        # Get currency - use the actual currency from the payment batch
        currency_code = ""
        if payment_batch.currency:
            currency_code = payment_batch.currency.code
        
        # Format amount with proper decimal separator
        formatted_amount = f"{payment_batch.total_amount:,.2f}".replace(",", " ").replace(".", ",")
        subject_text = f"<b>Objet</b> : Virement de {formatted_amount} {currency_code}"
        story.append(Paragraph(subject_text, normal_style))
        story.append(Spacer(1, 0.8*cm))  # Reduced space
        
        # Add formal letter greeting
        story.append(Paragraph("Monsieur le Directeur Général,", normal_style))
        story.append(Spacer(1, 0.4*cm))  # Reduced space
        
        # Add request text with account number - use the account from company bank account
        company_account = ""
        
        # Get account number directly from company_bank_account
        if payment_batch.company_bank_account:
            company_account = payment_batch.company_bank_account.account_number
            
        request_text = f"Nous vous demandons de bien vouloir exécuter le virement ci-dessous par le débit de notre compte ouvert chez vous sous le numéro {company_account}"
        story.append(Paragraph(request_text, normal_style))
        story.append(Spacer(1, 0.8*cm))  # Reduced space
        
        # Payment amount in both digits and words
        amount_text = f"<b>Montant</b> : {formatted_amount}, {format_amount_in_words(payment_batch.total_amount, currency_code)}"
        story.append(Paragraph(amount_text, normal_style))
        story.append(Spacer(1, 0.4*cm))  # Reduced space
        
        # Get supplier/beneficiary information
        beneficiary_name = ""
        
        # First try to get from supplier (which is a foreign key on PaymentBatch)
        if payment_batch.supplier:
            beneficiary_name = payment_batch.supplier.legal_name
        
        # Override with supplier bank account name if payment_batch has a supplier_bank_account
        if payment_batch.supplier_bank_account and payment_batch.supplier_bank_account.account_name:
            beneficiary_name = payment_batch.supplier_bank_account.account_name
        
        # Get bank details for the beneficiary
        bank_name = ""
        iban = ""
        swift = ""
        
        # Get supplier bank account details from payment_batch
        if payment_batch.supplier_bank_account:
            bank_name = payment_batch.supplier_bank_account.bank_name or ""
            iban = payment_batch.supplier_bank_account.iban or ""
            swift = payment_batch.supplier_bank_account.swift_code or ""
        
        # Add beneficiary details
        story.append(Paragraph(f"<b>Nom Bénéficiaire</b> : {beneficiary_name}", normal_style))
        story.append(Paragraph(f"<b>Banque Bénéficiaire</b> : {bank_name}", normal_style))
        story.append(Paragraph(f"<b>IBAN Bénéficiaire</b> : {iban}", normal_style))
        story.append(Paragraph(f"<b>Code SWIFT</b> : {swift}", normal_style))
        story.append(Spacer(1, 0.4*cm))  # Reduced space
        
        # Add value date - use payment date
        story.append(Paragraph(f"<b>Date de valeur</b> : {date_str}", normal_style))
        story.append(Spacer(1, 0.8*cm))  # Reduced space
        
        # Add invoice table
        invoice_header = [
            "Date",
            "N° facture",
            "Montant en Chiffre",
            "Montant en Lettres"
        ]
        
        # Create paragraphs for header to properly format them
        header_paragraphs = [
            Paragraph(invoice_header[0], header_bold_style),
            Paragraph(invoice_header[1], header_bold_style),
            Paragraph(invoice_header[2], header_bold_style),
            Paragraph(invoice_header[3], header_bold_style),
        ]
        
        # Initialize table data with header row
        invoice_data = [header_paragraphs]
        
        # Add all payment lines as separate rows
        total_amount = 0
        if payment_batch.lines.count() > 0:
            for line in payment_batch.lines.all():
                if line and line.invoice:
                    invoice = line.invoice
                    invoice_date = invoice.invoice_date.strftime("%d-%m-%Y")
                    invoice_number = f"{invoice.invoice_number}"
                    
                    # Format amount
                    amount = line.amount_applied
                    total_amount += amount
                    formatted_line_amount = f"{amount:,.2f}".replace(",", " ").replace(".", ",")
                    formatted_line_amount_with_currency = f"{formatted_line_amount} {currency_code}"
                    
                    # Convert amount to words
                    amount_in_words = format_amount_in_words(amount, currency_code)
                    
                    # Create paragraphs for each cell to ensure proper wrapping
                    date_cell = Paragraph(invoice_date, table_cell_style)
                    number_cell = Paragraph(invoice_number, table_cell_style)
                    amount_cell = Paragraph(formatted_line_amount_with_currency, table_cell_style)
                    words_cell = Paragraph(amount_in_words, table_cell_style)
                    
                    invoice_row = [date_cell, number_cell, amount_cell, words_cell]
                    invoice_data.append(invoice_row)
            
            # Add total row if there are multiple invoices
            if payment_batch.lines.count() > 1:
                formatted_total = f"{total_amount:,.2f}".replace(",", " ").replace(".", ",")
                formatted_total_with_currency = f"{formatted_total} {currency_code}"
                total_in_words = format_amount_in_words(total_amount, currency_code)
                
                # Create paragraphs for total row
                total_label = Paragraph("Total", header_bold_style)
                empty_cell = Paragraph("", header_bold_style)
                total_amount_cell = Paragraph(formatted_total_with_currency, header_bold_style)
                total_words_cell = Paragraph(total_in_words, header_bold_style)
                
                # Add a total row
                total_row = [total_label, empty_cell, total_amount_cell, total_words_cell]
                invoice_data.append(total_row)
        else:
            # If no payment lines, leave the table with just the header
            logger.warning("No payment lines found for payment batch")
        
        # Create the table with specific column widths
        col_widths = [2.5*cm, 3*cm, 4*cm, 8*cm]
        invoice_table = Table(invoice_data, colWidths=col_widths, repeatRows=1)
        
        # Style the table
        table_style = [
            ('FONTNAME', (0, 0), (-1, -1), 'Helvetica'),
            ('FONTSIZE', (0, 0), (-1, -1), 10),
            ('ALIGN', (0, 0), (-1, 0), 'CENTER'),  # Center all header cells
            ('ALIGN', (0, 1), (0, -1), 'CENTER'),
            ('ALIGN', (1, 1), (1, -1), 'CENTER'),
            ('ALIGN', (2, 1), (2, -1), 'RIGHT'),
            ('ALIGN', (3, 1), (3, -1), 'LEFT'),
            ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.black),
            ('BOX', (0, 0), (-1, -1), 0.5, colors.black),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 6),
            ('TOPPADDING', (0, 0), (-1, -1), 6),
            ('LEFTPADDING', (0, 0), (-1, -1), 4),
            ('RIGHTPADDING', (0, 0), (-1, -1), 4),
            ('WORDWRAP', (0, 0), (-1, -1), True),
        ]
        
        # Add bold formatting for the header row
        table_style.append(('BACKGROUND', (0, 0), (-1, 0), colors.lightgrey))
        
        # If we have a total row, make it bold
        if len(invoice_data) > 2:
            total_row_index = len(invoice_data) - 1
            table_style.append(('FONTNAME', (0, total_row_index), (-1, total_row_index), 'Helvetica-Bold'))
        
        invoice_table.setStyle(TableStyle(table_style))
        
        # Create table and signature as one flowable element to keep together
        table_and_signature = []
        
        # Add the table
        table_and_signature.append(invoice_table)
        table_and_signature.append(Spacer(1, 1.5*cm))
        
        # Add signature field - only company signature
        table_and_signature.append(Paragraph("Signature:", bold_style))
        table_and_signature.append(Spacer(1, 0.5*cm))
        
        # Try to get company name, default to "Jet" if not found
        company_name = "Jet"
        try:
            if Company is not None:
                default_company = Company.objects.filter(is_active=True).first()
                if default_company:
                    company_name = default_company.legal_name
        except Exception as e:
            logger.warning(f"Could not get company legal name: {str(e)}")
        
        # Create a table for signature with one column for company only
        signature_data = [
            [Paragraph(company_name, signature_style)],
            [Paragraph("_________________", signature_style)],
            [Paragraph("Nom et fonction", signature_style)],
        ]
        
        signature_table = Table(signature_data, colWidths=[10*cm])
        signature_table_style = [
            ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
            ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
            ('TOPPADDING', (0, 0), (-1, -1), 10),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 10),
        ]
        signature_table.setStyle(TableStyle(signature_table_style))
        
        table_and_signature.append(signature_table)
        
        # Use KeepTogether to ensure the table and signature stay on the same page
        # If there are few lines, this will keep everything on one page
        # If there are many lines, this will force a page break before the table if needed
        story.append(KeepTogether(table_and_signature))
        
        # Build the PDF
        doc.build(story)
        
        # Save to file
        file_path = get_payment_order_path(payment_batch)
        with open(file_path, 'wb') as f:
            f.write(buffer.getvalue())
        
        logger.info(f"Payment order PDF created: {file_path}")
        
        # Save to Document table if available
        if Document is not None:
            try:
                # Get filename from path
                filename = os.path.basename(file_path)
                
                # Create a Content File from buffer
                content_file = ContentFile(buffer.getvalue(), name=filename)
                
                # Get a default user
                User = get_user_model()
                try:
                    # The document belongs to the user who sent the batch (or created it), else an admin
                    user = getattr(payment_batch, 'sent_by', None) or getattr(payment_batch, 'created_by', None)                         or User.objects.filter(is_superuser=True).first() or User.objects.first()
                except Exception:
                    user = None
                
                # Set document title
                title = f"Ordre de paiement (PDF) - {payment_batch.batch_number if payment_batch.batch_number else payment_batch.id}"
                
                # Create the document entry
                if user:
                    document = Document(
                        title=title,
                        description=f"Ordre de paiement du lot {payment_batch.batch_number if payment_batch.batch_number else payment_batch.id}",
                        document_type='payment_order',
                        uploaded_by=user
                    )
                    # Save to get an ID
                    document.save()
                    
                    # Now add the file with the correct name
                    document.file.save(filename, content_file)
                    document.save()
                    
                    logger.info(f"Payment order added to Documents with ID: {document.id}")
                else:
                    logger.warning("No user found to associate with the document")
            except Exception as e:
                logger.error(f"Error saving payment order to Documents: {str(e)}")
        
        # Reset buffer position for reading
        buffer.seek(0)
        return buffer
        
    except Exception as e:
        logger.error(f"Error generating payment order PDF: {str(e)}")
        # Return empty buffer in case of error
        return BytesIO()


def generate_payment_order_docx(payment_batch):
    """Generate DOCX payment order for a payment batch"""
    try:
        # Create a new Document
        doc = DocxDocument()
        
        # Set some general document properties
        section = doc.sections[0]
        section.page_width = Cm(21)  # A4 width
        section.page_height = Cm(29.7)  # A4 height
        section.left_margin = Cm(2)
        section.right_margin = Cm(2)
        section.top_margin = Cm(2)
        section.bottom_margin = Cm(2)
        
        # Set default paragraph spacing - tighter than Word defaults
        style = doc.styles['Normal']
        style.paragraph_format.space_before = Pt(0)
        style.paragraph_format.space_after = Pt(6)  # Reduced from Word's default (10-12pt)
        style.paragraph_format.line_spacing = 1.0  # Single line spacing
        
        # Get the payment date
        payment_date = datetime.now()
        if hasattr(payment_batch, 'payment_date') and payment_batch.payment_date:
            payment_date = payment_batch.payment_date
        
        date_str = payment_date.strftime("%d-%m-%Y")
        
        # Try to add logo
        logo_path = os.path.join(settings.MEDIA_ROOT, 'logo.png')
        if os.path.exists(logo_path):
            try:
                doc.add_picture(logo_path, width=Cm(1.5), height=Cm(1.5))
            except Exception as e:
                logger.warning(f"Could not add logo to docx: {str(e)}")
        
        # Add date with no extra space
        date_para = doc.add_paragraph()
        date_para.add_run(f"Date {date_str}")
        date_para.paragraph_format.space_after = Pt(12)  # Add a bit more space after date
        
        # Add formal recipient address - use the bank from the company bank account
        bank_name = ""
        if payment_batch.company_bank_account:
            bank_name = payment_batch.company_bank_account.bank_name
        
        recipient_para = doc.add_paragraph()
        recipient_para.add_run("A l'aimable attention de M. Le Directeur De\n")
        recipient_para.add_run(f"{bank_name}\n")
        recipient_para.add_run("Cotonou, BENIN")
        recipient_para.paragraph_format.space_after = Pt(12)  # Add a bit more space
        
        # Add reference and subject - use payment batch number for reference
        batch_ref = payment_batch.id
        if payment_batch.batch_number:
            batch_ref = payment_batch.batch_number
            
        ref_number = f"Virement/{batch_ref}/{payment_date.strftime('%Y')}"
        
        ref_para = doc.add_paragraph()
        ref_run = ref_para.add_run("Réf : ")
        ref_run.bold = True
        ref_para.add_run(ref_number)
        ref_para.paragraph_format.space_after = Pt(6)  # Standard spacing
        
        # Get currency - use the actual currency from the payment batch
        currency_code = ""
        if payment_batch.currency:
            currency_code = payment_batch.currency.code
        
        # Format amount with proper decimal separator
        formatted_amount = f"{payment_batch.total_amount:,.2f}".replace(",", " ").replace(".", ",")
        
        subject_para = doc.add_paragraph()
        subject_run = subject_para.add_run("Objet : ")
        subject_run.bold = True
        subject_para.add_run(f"Virement de {formatted_amount} {currency_code}")
        subject_para.paragraph_format.space_after = Pt(12)  # Add a bit more space
        
        # Add formal letter greeting
        greeting_para = doc.add_paragraph("Monsieur le Directeur Général,")
        greeting_para.paragraph_format.space_after = Pt(10)  # Add a bit more space
        
        # Add request text with account number
        company_account = ""
        if payment_batch.company_bank_account:
            company_account = payment_batch.company_bank_account.account_number
            
        request_para = doc.add_paragraph()
        request_para.add_run(f"Nous vous demandons de bien vouloir exécuter le virement ci-dessous par le débit de notre compte ouvert chez vous sous le numéro {company_account}")
        request_para.paragraph_format.space_after = Pt(12)  # Add a bit more space
        
        # Payment amount in both digits and words
        amount_para = doc.add_paragraph()
        amount_run = amount_para.add_run("Montant : ")
        amount_run.bold = True
        amount_para.add_run(f"{formatted_amount}, {format_amount_in_words(payment_batch.total_amount, currency_code)}")
        
        # Get supplier/beneficiary information
        beneficiary_name = ""
        if payment_batch.supplier:
            beneficiary_name = payment_batch.supplier.legal_name
        if payment_batch.supplier_bank_account and payment_batch.supplier_bank_account.account_name:
            beneficiary_name = payment_batch.supplier_bank_account.account_name
        
        # Get bank details for the beneficiary
        bank_name = ""
        iban = ""
        swift = ""
        if payment_batch.supplier_bank_account:
            bank_name = payment_batch.supplier_bank_account.bank_name or ""
            iban = payment_batch.supplier_bank_account.iban or ""
            swift = payment_batch.supplier_bank_account.swift_code or ""
        
        # Add beneficiary details with minimal spacing
        beneficiary_para = doc.add_paragraph()
        ben_name_run = beneficiary_para.add_run("Nom Bénéficiaire : ")
        ben_name_run.bold = True
        beneficiary_para.add_run(beneficiary_name)
        beneficiary_para.paragraph_format.space_after = Pt(3)  # Minimal spacing between beneficiary details
        
        bank_para = doc.add_paragraph()
        bank_run = bank_para.add_run("Banque Bénéficiaire : ")
        bank_run.bold = True
        bank_para.add_run(bank_name)
        bank_para.paragraph_format.space_after = Pt(3)  # Minimal spacing
        
        iban_para = doc.add_paragraph()
        iban_run = iban_para.add_run("IBAN Bénéficiaire : ")
        iban_run.bold = True
        iban_para.add_run(iban)
        iban_para.paragraph_format.space_after = Pt(3)  # Minimal spacing
        
        swift_para = doc.add_paragraph()
        swift_run = swift_para.add_run("Code SWIFT : ")
        swift_run.bold = True
        swift_para.add_run(swift)
        swift_para.paragraph_format.space_after = Pt(3)  # Minimal spacing
        
        # Add value date
        value_date_para = doc.add_paragraph()
        value_date_run = value_date_para.add_run("Date de valeur : ")
        value_date_run.bold = True
        value_date_para.add_run(date_str)
        value_date_para.paragraph_format.space_after = Pt(12)  # Add a bit more space before table
        
        # Keep the value date paragraph with the next content (table)
        value_date_para.keep_with_next = True
        
        # Determine if we should force a page break before the table
        # If we have more than 3 payment lines, it's safer to start a new page
        if payment_batch.lines.count() > 3:
            section = doc.add_section()  # Add a section break before the table
        
        # Create invoice table
        table = doc.add_table(rows=1, cols=4)
        table.style = 'Table Grid'
        table.alignment = WD_TABLE_ALIGNMENT.CENTER
        
        # Set table properties to prevent splitting across pages
        # This will be applied to the table through XML manipulation
        def set_table_keep_together(table):
            tblPr = table._element.xpath('w:tblPr')[0]
            tblLayout = tblPr.find('{{{w}}}tblLayout'.format(w='{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'))
            if tblLayout is None:
                tblLayout = OxmlElement('w:tblLayout')
                tblPr.append(tblLayout)
            
            # Add the property that prevents table splitting across pages
            keep_element = OxmlElement('w:cantSplit')
            keep_element.set(qn('w:val'), "true")
            tblPr.append(keep_element)
        
        # Apply the keep-together property to the table
        set_table_keep_together(table)
        
        # Add headers
        header_cells = table.rows[0].cells
        header_cells[0].text = "Date"
        header_cells[1].text = "N° facture"
        header_cells[2].text = "Montant en Chiffre"
        header_cells[3].text = "Montant en Lettres"
        
        # Format header row
        for cell in header_cells:
            cell.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER
            for run in cell.paragraphs[0].runs:
                run.bold = True
        
        # Add all payment lines as separate rows
        total_amount = 0
        if payment_batch.lines.count() > 0:
            for line in payment_batch.lines.all():
                if line and line.invoice:
                    invoice = line.invoice
                    invoice_date = invoice.invoice_date.strftime("%d-%m-%Y")
                    invoice_number = f"{invoice.invoice_number}"
                    
                    # Format amount
                    amount = line.amount_applied
                    total_amount += amount
                    formatted_line_amount = f"{amount:,.2f}".replace(",", " ").replace(".", ",")
                    formatted_line_amount_with_currency = f"{formatted_line_amount} {currency_code}"
                    
                    # Convert amount to words
                    amount_in_words = format_amount_in_words(amount, currency_code)
                    
                    # Add row
                    row_cells = table.add_row().cells
                    row_cells[0].text = invoice_date
                    row_cells[1].text = invoice_number
                    row_cells[2].text = formatted_line_amount_with_currency
                    row_cells[3].text = amount_in_words
                    
                    # Center date and invoice number
                    row_cells[0].paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER
                    row_cells[1].paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER
                    # Right-align amount in figures
                    row_cells[2].paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.RIGHT
            
            # Add total row if there are multiple invoices
            if payment_batch.lines.count() > 1:
                formatted_total = f"{total_amount:,.2f}".replace(",", " ").replace(".", ",")
                formatted_total_with_currency = f"{formatted_total} {currency_code}"
                total_in_words = format_amount_in_words(total_amount, currency_code)
                
                # Add total row
                total_cells = table.add_row().cells
                total_cells[0].text = "Total"
                total_cells[0].paragraphs[0].runs[0].bold = True
                total_cells[1].text = ""
                total_cells[2].text = formatted_total_with_currency
                total_cells[2].paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.RIGHT
                total_cells[2].paragraphs[0].runs[0].bold = True
                total_cells[3].text = total_in_words
                total_cells[3].paragraphs[0].runs[0].bold = True
        
        # Set column widths
        table.autofit = False
        widths = (Cm(2.5), Cm(3), Cm(4), Cm(8))
        for i, width in enumerate(widths):
            for cell in table.columns[i].cells:
                cell.width = width
        
        # Add signature after table with proper spacing
        sig_title_para = doc.add_paragraph()
        sig_title_para.paragraph_format.space_before = Pt(12)  # Add space before signature
        sig_title_run = sig_title_para.add_run("Signature:")
        sig_title_run.bold = True
        sig_title_para.keep_with_next = True
        
        # Try to get company name, default to "Jet" if not found
        company_name = "Jet"
        try:
            if Company is not None:
                default_company = Company.objects.filter(is_active=True).first()
                if default_company:
                    company_name = default_company.legal_name
        except Exception as e:
            logger.warning(f"Could not get company legal name for docx: {str(e)}")
        
        # Add company name
        company_para = doc.add_paragraph()
        company_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
        company_para.add_run(company_name)
        company_para.keep_with_next = True
        company_para.paragraph_format.space_after = Pt(6)
        
        # Add signature line
        sig_line_para = doc.add_paragraph()
        sig_line_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
        sig_line_para.add_run("_________________")
        sig_line_para.keep_with_next = True
        sig_line_para.paragraph_format.space_after = Pt(6)
        
        # Add name and function text
        name_func_para = doc.add_paragraph()
        name_func_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
        name_func_para.add_run("Nom et fonction")
        
        # Create output buffer and save document to it
        buffer = BytesIO()
        doc.save(buffer)
        
        # Save to file
        file_path = get_payment_order_docx_path(payment_batch)
        with open(file_path, 'wb') as f:
            f.write(buffer.getvalue())
        
        logger.info(f"Payment order DOCX created: {file_path}")
        
        # Save to Document table if available
        if Document is not None:
            try:
                # Get filename from path
                filename = os.path.basename(file_path)
                
                # Create a Content File from buffer
                content_file = ContentFile(buffer.getvalue(), name=filename)
                
                # Get a default user
                User = get_user_model()
                try:
                    # The document belongs to the user who sent the batch (or created it), else an admin
                    user = getattr(payment_batch, 'sent_by', None) or getattr(payment_batch, 'created_by', None)                         or User.objects.filter(is_superuser=True).first() or User.objects.first()
                except Exception:
                    user = None
                
                # Set document title
                title = f"Ordre de paiement (Word) - {payment_batch.batch_number if payment_batch.batch_number else payment_batch.id}"
                
                # Create the document entry
                if user:
                    document = Document(
                        title=title,
                        description=f"Ordre de paiement (Word) du lot {payment_batch.batch_number if payment_batch.batch_number else payment_batch.id}",
                        document_type='payment_order_docx',
                        uploaded_by=user
                    )
                    # Save to get an ID
                    document.save()
                    
                    # Now add the file with the correct name
                    document.file.save(filename, content_file)
                    document.save()
                    
                    logger.info(f"Payment order DOCX added to Documents with ID: {document.id}")
                else:
                    logger.warning("No user found to associate with the document")
            except Exception as e:
                logger.error(f"Error saving payment order DOCX to Documents: {str(e)}")
        
        # Reset buffer position for reading
        buffer.seek(0)
        return buffer
        
    except Exception as e:
        logger.error(f"Error generating payment order DOCX: {str(e)}")
        # Return empty buffer in case of error
        return BytesIO()
