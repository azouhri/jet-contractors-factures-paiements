# Test content

import csv
import openpyxl
from decimal import Decimal
from django.db import transaction
from django.utils.text import slugify
from datetime import datetime
import logging
import pandas as pd
import io

from ..models import (
    GLAccount, VATRate, Currency,
    Supplier, SupplierContact, SupplierBankAccount,
    Article
)

logger = logging.getLogger(__name__)


class ImportResult:
    """Class to store import results and errors"""
    
    def __init__(self):
        self.created = 0
        self.updated = 0
        self.errors = []
        self.row_results = []
    
    def add_error(self, row, message):
        self.errors.append({"row": row, "message": message})
    
    def add_row_result(self, row, status, message=""):
        self.row_results.append({
            "row": row,
            "status": status,
            "message": message
        })
    
    @property
    def success(self):
        return len(self.errors) == 0
    
    @property
    def total_processed(self):
        return self.created + self.updated
    
    def to_dict(self):
        return {
            "success": self.success,
            "created": self.created,
            "updated": self.updated,
            "total_processed": self.total_processed,
            "errors": self.errors,
            "row_results": self.row_results
        }



def _cell(row, key, default=''):
    """Cell value as a stripped string; empty / NaN / None cells become ``default``."""
    value = row.get(key, default)
    if value is None:
        return default
    text = str(value).strip()
    return default if text.lower() in ('', 'none', 'nan', 'null') else text


def process_file_content(file_content, file_extension):
    """Process file content based on file extension"""
    
    try:
        logger.info(f"Processing file content with extension: {file_extension}")
        
        if file_extension.lower() == 'csv':
            # Process CSV - try multiple encodings
            encodings_to_try = ['utf-8', 'utf-8-sig', 'latin1', 'iso-8859-1', 'cp1252']
            
            for encoding in encodings_to_try:
                try:
                    logger.info(f"Attempting to read CSV with encoding: {encoding}")
                    df = pd.read_csv(io.BytesIO(file_content), dtype=str, encoding=encoding)
                    logger.info(f"Successfully read CSV with encoding: {encoding}")
                    logger.info(f"Columns found: {list(df.columns)}")
                    logger.info(f"Data shape: {df.shape}")
                    return df.replace({pd.NA: None})
                except UnicodeDecodeError:
                    logger.warning(f"Failed to decode with {encoding}, trying next encoding")
                    continue
                except Exception as e:
                    logger.error(f"Error reading CSV with {encoding}: {str(e)}")
                    raise
            
            # If all encodings fail
            logger.error("Failed to read CSV with any encoding")
            raise ValueError("Could not decode CSV file with any known encoding")
            
        elif file_extension.lower() in ['xlsx', 'xls']:
            # Process Excel
            logger.info("Reading Excel file")
            try:
                df = pd.read_excel(io.BytesIO(file_content), dtype=str)
                logger.info(f"Successfully read Excel file")
                logger.info(f"Columns found: {list(df.columns)}")
                logger.info(f"Data shape: {df.shape}")
                return df.replace({pd.NA: None})
            except Exception as e:
                logger.error(f"Error reading Excel file: {str(e)}")
                raise ValueError(f"Failed to read Excel file: {str(e)}")
        else:
            logger.error(f"Unsupported file extension: {file_extension}")
            raise ValueError(f"Unsupported file extension: {file_extension}")
    except Exception as e:
        logger.error(f"Error in process_file_content: {str(e)}", exc_info=True)
        raise


def clean_decimal(value):
    """Convert a string to a decimal, handling various formats"""
    if value is None:
        return None
    
    if isinstance(value, (int, float, Decimal)):
        return Decimal(str(value))
    
    # Remove currency symbols, spaces, and other non-numeric chars except decimal point and minus
    value = str(value).replace(',', '.').strip()
    # Keep only digits, decimal point, and minus sign
    cleaned = ''.join(c for c in value if c.isdigit() or c in ['.', '-'])
    
    if cleaned:
        try:
            return Decimal(cleaned)
        except:
            return None
    return None


def clean_boolean(value):
    """Convert various string values to boolean"""
    if value is None:
        return False
    
    if isinstance(value, bool):
        return value
    
    value = str(value).strip().lower()
    return value in ['yes', 'y', 'true', 't', '1', 'oui', 'o', 'si']


def parse_date(value, formats=None):
    """Parse a date string using multiple possible formats"""
    if not value:
        return None
        
    if isinstance(value, datetime):
        return value.date()
    
    # Default formats to try
    if formats is None:
        formats = [
            '%Y-%m-%d', '%d/%m/%Y', '%m/%d/%Y', 
            '%d-%m-%Y', '%m-%d-%Y', '%d.%m.%Y',
            '%Y/%m/%d'
        ]
    
    value = str(value).strip()
    
    for fmt in formats:
        try:
            return datetime.strptime(value, fmt).date()
        except ValueError:
            continue
    
    return None


@transaction.atomic
def import_gl_accounts(file_content, file_extension, update_existing=True):
    """
    Import GL Accounts from a file
    
    Expected columns (supports both English and French field names):
    - code/Code Compte: Account code (required)
    - name/Nom Compte: Account name (required)
    - description/Description: Account description
    - type/Type: Account type (asset, liability, equity, revenue, expense)
    - account_class/Classe Comptable: Account class (numeric)
    - subclass/Sous-classe: Account subclass
    - is_active/Actif: Whether account is active
    - allow_posting/Permettre Écriture: Whether posting is allowed to this account
    - parent_account/Compte Parent: Code of parent account
    - level/Niveau: Account level in hierarchy (numeric)
    """
    result = ImportResult()
    
    try:
        logger.info(f"Starting GL account import with file extension: {file_extension}")
        logger.info(f"File content length: {len(file_content)} bytes")
        
        df = process_file_content(file_content, file_extension)
        
        logger.info(f"Processed file content. Data frame columns: {list(df.columns)}")
        logger.info(f"Data frame shape: {df.shape}")
        
        # Define field mappings from French to English
        field_mappings = {
            # French field name: English field name
            'Code Compte': 'code',
            'Nom Compte': 'name',
            'Description': 'description',
            'Type': 'type',
            'Classe Comptable': 'account_class',
            'Sous-classe': 'subclass',
            'Actif': 'is_active',
            'Permettre Écriture': 'allow_posting',
            'Compte Parent': 'parent_account',
            'Niveau': 'level'
        }
        
        # Rename columns based on mapping
        df_columns = list(df.columns)
        for i, col in enumerate(df_columns):
            # Look up the field name in our mapping dictionary
            if col in field_mappings:
                # Rename column to its English equivalent
                df.rename(columns={col: field_mappings[col]}, inplace=True)
                logger.info(f"Renamed column {col} to {field_mappings[col]}")
            else:
                logger.info(f"Column {col} not in mapping dictionary")
                
        logger.info(f"After mapping, data frame columns: {list(df.columns)}")
        
        # Validate required columns
        required_columns = ['code', 'name']
        for col in required_columns:
            if col not in df.columns:
                result.add_error(0, f"Missing required column: {col}")
                return result
        
        # Process rows
        for index, row in df.iterrows():
            row_num = index + 2  # +2 because pandas 0-index + header row
            
            try:
                # Extract data
                code = str(row['code']).strip()
                name = str(row['name']).strip()
                
                logger.info(f"Processing row {row_num}: code={code}, name={name}")
                
                # Skip rows with empty required fields
                if not code or not name:
                    result.add_error(row_num, f"Missing required field: code or name")
                    continue
                
                # Get optional fields with defaults
                description = _cell(row, 'description', '')
                account_type = _cell(row, 'type', 'asset').lower()
                account_class = _cell(row, 'account_class', '')
                subclass = _cell(row, 'subclass', '')
                
                # Handle boolean values which might be in French
                is_active_value = row.get('is_active', True)
                if isinstance(is_active_value, str):
                    is_active_value = is_active_value.strip().lower()
                    if is_active_value in ['vrai', 'true', 'oui', 'yes', '1', 'actif']:
                        is_active = True
                    elif is_active_value in ['faux', 'false', 'non', 'no', '0', 'inactif']:
                        is_active = False
                    else:
                        is_active = True
                else:
                    is_active = clean_boolean(is_active_value)
                
                # Handle boolean values which might be in French
                allow_posting_value = row.get('allow_posting', False)
                if isinstance(allow_posting_value, str):
                    allow_posting_value = allow_posting_value.strip().lower()
                    if allow_posting_value in ['vrai', 'true', 'oui', 'yes', '1', 'actif']:
                        allow_posting = True
                    elif allow_posting_value in ['faux', 'false', 'non', 'no', '0', 'inactif']:
                        allow_posting = False
                    else:
                        allow_posting = False
                else:
                    allow_posting = clean_boolean(allow_posting_value)
                
                raw_parent = row.get('parent_account', '')
                parent_code = '' if raw_parent is None or str(raw_parent).strip().lower() in ('', 'none', 'nan', 'null') else str(raw_parent).strip()
                level_value = row.get('level', 1)
                if isinstance(level_value, str) and level_value.strip():
                    try:
                        level = int(level_value.strip())
                    except ValueError:
                        level = 1
                else:
                    level = int(level_value) if level_value else 1
                
                logger.info(f"Row {row_num} optional fields: type={account_type}, class={account_class}, subclass={subclass}, active={is_active}, allow_posting={allow_posting}")
                
                # Validate type
                valid_types = ['asset', 'liability', 'equity', 'revenue', 'expense']
                if account_type not in valid_types:
                    logger.warning(f"Invalid account type: {account_type}, defaulting to 'asset'")
                    account_type = 'asset'
                
                # Check for parent account if specified
                parent_account = None
                if parent_code:
                    try:
                        parent_account = GLAccount.objects.get(code=parent_code)
                        logger.info(f"Found parent account: {parent_account.code} - {parent_account.name}")
                    except GLAccount.DoesNotExist:
                        error_msg = f"Parent account with code '{parent_code}' not found"
                        logger.warning(error_msg)
                        result.add_error(row_num, error_msg)
                        continue
                
                # Check if account exists
                account_exists = GLAccount.objects.filter(code=code).exists()
                
                if account_exists and update_existing:
                    # Update existing account
                    account = GLAccount.objects.get(code=code)
                    account.name = name
                    account.description = description
                    account.type = account_type
                    account.account_class = account_class
                    account.subclass = subclass
                    account.is_active = is_active
                    account.allow_posting = allow_posting
                    account.parent_account = parent_account
                    account.level = level
                    account.save()
                    
                    logger.info(f"Updated GL account: {code}")
                    result.updated += 1
                    result.add_row_result(row_num, "updated")
                    
                elif not account_exists:
                    # Create new account
                    GLAccount.objects.create(
                        code=code,
                        name=name,
                        description=description,
                        type=account_type,
                        account_class=account_class,
                        subclass=subclass,
                        is_active=is_active,
                        allow_posting=allow_posting,
                        parent_account=parent_account,
                        level=level
                    )
                    
                    logger.info(f"Created new GL account: {code}")
                    result.created += 1
                    result.add_row_result(row_num, "created")
                    
                else:
                    # Skip if exists and update_existing is False
                    logger.info(f"Skipped GL account: {code} (exists and update_existing is False)")
                    result.add_row_result(row_num, "skipped", "Account exists and update_existing is False")
                    
            except Exception as e:
                error_msg = f"Error processing row: {str(e)}"
                logger.error(f"Error processing row {row_num}: {str(e)}", exc_info=True)
                result.add_error(row_num, error_msg)
        
        logger.info(f"Import completed: {result.created} created, {result.updated} updated, {len(result.errors)} errors")
    except Exception as e:
        error_msg = f"Error processing file: {str(e)}"
        logger.error(error_msg, exc_info=True)
        result.add_error(0, error_msg)
    
    return result


@transaction.atomic
def import_suppliers(file_content, file_extension, update_existing=True):
    """
    Import Suppliers from a file with their contacts and bank accounts
    
    Expected columns for suppliers (supports both English and French field names):
    - code/Code Fournisseur: Supplier code (required)
    - legal_name/Nom Légal: Legal name (required)
    - vat_number/Numéro de TVA: VAT number
    - address_street/Adresse: Street address
    - address_city/Ville: City
    - address_postal_code/Code Postal: Postal code
    - address_country/Pays: Country
    - currency_code/Devise: Currency code
    - default_gl_code/Compte GL par Défaut: Default GL account code
    - payment_terms/Délai de Paiement (Jours): Payment terms in days
    - is_active/Statut: Whether supplier is active (Actif/Inactif)
    """
    result = ImportResult()
    
    try:
        logger.info(f"Starting supplier import with file extension: {file_extension}")
        logger.info(f"File content length: {len(file_content)} bytes")
        
        df = process_file_content(file_content, file_extension)
        
        logger.info(f"Processed file content. Data frame columns: {list(df.columns)}")
        logger.info(f"Data frame shape: {df.shape}")
        
        # Define field mappings from French to English
        field_mappings = {
            # French field name: English field name
            'Code Fournisseur': 'code',
            'Nom Légal': 'legal_name',
            'Numéro de TVA': 'vat_number',
            'Adresse': 'address_street',
            'Ville': 'address_city',
            'Code Postal': 'address_postal_code',
            'Pays': 'address_country',
            'Devise': 'currency_code',
            'Compte GL par Défaut': 'default_gl_code',
            'Délai de Paiement (Jours)': 'payment_terms',
            'Fin de Mois': 'payment_terms_eom',
            'Statut': 'is_active'
        }
        
        # Rename columns based on mapping
        df_columns = list(df.columns)
        for i, col in enumerate(df_columns):
            # Look up the field name in our mapping dictionary
            if col in field_mappings:
                # Rename column to its English equivalent
                df.rename(columns={col: field_mappings[col]}, inplace=True)
                logger.info(f"Renamed column {col} to {field_mappings[col]}")
            else:
                logger.info(f"Column {col} not in mapping dictionary")
                
        logger.info(f"After mapping, data frame columns: {list(df.columns)}")
        
        # Validate required columns
        required_columns = ['code', 'legal_name']
        for col in required_columns:
            if col not in df.columns:
                error_msg = f"Missing required column: {col}"
                logger.error(error_msg)
                result.add_error(0, error_msg)
                return result
        
        # Process rows
        for index, row in df.iterrows():
            row_num = index + 2  # +2 because pandas 0-index + header row
            
            try:
                # Extract main supplier data
                code = str(row['code']).strip()
                legal_name = str(row['legal_name']).strip()
                
                logger.info(f"Processing row {row_num}: code={code}, name={legal_name}")
                
                # Skip rows with empty required fields
                if not code or not legal_name:
                    error_msg = f"Missing required field: code or legal_name"
                    logger.warning(error_msg)
                    result.add_error(row_num, error_msg)
                    continue
                
                # Get optional fields with defaults
                vat_number = _cell(row, 'vat_number', '')
                address_street = _cell(row, 'address_street', '')
                address_city = _cell(row, 'address_city', '')
                address_postal_code = _cell(row, 'address_postal_code', '')
                address_country = _cell(row, 'address_country', '')
                currency_code = _cell(row, 'currency_code', '')
                default_gl_code = _cell(row, 'default_gl_code', '')
                
                # Handle payment_terms which might be a string
                payment_terms_value = row.get('payment_terms', 30)
                if isinstance(payment_terms_value, str):
                    try:
                        payment_terms = int(payment_terms_value.strip())
                    except:
                        payment_terms = 30
                else:
                    payment_terms = int(payment_terms_value) if payment_terms_value else 30
                
                # Handle payment_terms_eom boolean field which might be in French
                payment_terms_eom_value = row.get('payment_terms_eom', False)
                if isinstance(payment_terms_eom_value, str):
                    payment_terms_eom_value = payment_terms_eom_value.strip().lower()
                    if payment_terms_eom_value in ['vrai', 'true', 'oui', 'yes', '1', 'fin de mois', 'end of month', 'eom']:
                        payment_terms_eom = True
                    elif payment_terms_eom_value in ['faux', 'false', 'non', 'no', '0']:
                        payment_terms_eom = False
                    else:
                        payment_terms_eom = False
                else:
                    payment_terms_eom = clean_boolean(payment_terms_eom_value)
                
                credit_limit = clean_decimal(row.get('credit_limit', 0))
                category = _cell(row, 'category', '')
                industry = _cell(row, 'industry', '')
                website = _cell(row, 'website', '')
                
                # Handle boolean values which might be in French
                is_active_value = row.get('is_active', True)
                if isinstance(is_active_value, str):
                    is_active_value = is_active_value.strip().lower()
                    if is_active_value in ['vrai', 'true', 'oui', 'yes', '1', 'actif']:
                        is_active = True
                    elif is_active_value in ['faux', 'false', 'non', 'no', '0', 'inactif']:
                        is_active = False
                    else:
                        is_active = True
                else:
                    is_active = clean_boolean(is_active_value)
                
                logger.info(f"Row {row_num} is_active: {is_active}")
                
                # Get currency by code
                currency = None
                if currency_code:
                    try:
                        currency = Currency.objects.get(code=currency_code)
                        logger.info(f"Found currency: {currency.code}")
                    except Currency.DoesNotExist:
                        error_msg = f"Currency with code '{currency_code}' not found"
                        logger.warning(error_msg)
                        result.add_error(row_num, error_msg)
                        # Continue anyway, just don't set the currency
                
                # Get default GL account by code
                default_gl = None
                if default_gl_code:
                    try:
                        default_gl = GLAccount.objects.get(code=default_gl_code)
                        logger.info(f"Found GL account: {default_gl.code}")
                    except GLAccount.DoesNotExist:
                        error_msg = f"GL Account with code '{default_gl_code}' not found"
                        logger.warning(error_msg)
                        result.add_error(row_num, error_msg)
                        # Continue anyway, just don't set the default GL account
                
                # Check if supplier exists
                supplier_exists = Supplier.objects.filter(code=code).exists()
                
                if supplier_exists and update_existing:
                    # Update existing supplier
                    supplier = Supplier.objects.get(code=code)
                    supplier.legal_name = legal_name
                    supplier.vat_number = vat_number
                    supplier.address_street = address_street
                    supplier.address_city = address_city
                    supplier.address_postal_code = address_postal_code
                    supplier.address_country = address_country
                    if currency:
                        supplier.currency = currency
                    if default_gl:
                        supplier.default_gl = default_gl
                    supplier.payment_terms = payment_terms
                    supplier.payment_terms_eom = payment_terms_eom
                    supplier.credit_limit = credit_limit or 0
                    supplier.category = category
                    supplier.industry = industry
                    supplier.website = website
                    supplier.is_active = is_active
                    supplier.save()
                    
                    logger.info(f"Updated supplier: {code}")
                    result.updated += 1
                    result.add_row_result(row_num, "updated")
                    
                elif not supplier_exists:
                    # Create new supplier
                    supplier = Supplier.objects.create(
                        code=code,
                        legal_name=legal_name,
                        vat_number=vat_number,
                        address_street=address_street,
                        address_city=address_city,
                        address_postal_code=address_postal_code,
                        address_country=address_country,
                        currency=currency,
                        default_gl=default_gl,
                        payment_terms=payment_terms,
                        payment_terms_eom=payment_terms_eom,
                        credit_limit=credit_limit or 0,
                        category=category,
                        industry=industry,
                        website=website,
                        is_active=is_active
                    )
                    
                    logger.info(f"Created new supplier: {code}")
                    result.created += 1
                    result.add_row_result(row_num, "created")
                    
                else:
                    # Skip if exists and update_existing is False
                    logger.info(f"Skipped supplier: {code} (exists and update_existing is False)")
                    result.add_row_result(row_num, "skipped", "Supplier exists and update_existing is False")
                    continue
                
                # Process contacts
                process_supplier_contacts(row, supplier, result, row_num)
                
                # Process bank accounts
                process_supplier_bank_accounts(row, supplier, result, row_num)
                
            except Exception as e:
                error_msg = f"Error processing row: {str(e)}"
                logger.error(f"Error processing row {row_num}: {str(e)}", exc_info=True)
                result.add_error(row_num, error_msg)
        
        logger.info(f"Import completed: {result.created} created, {result.updated} updated, {len(result.errors)} errors")
    except Exception as e:
        error_msg = f"Error processing file: {str(e)}"
        logger.error(error_msg, exc_info=True)
        result.add_error(0, error_msg)
    
    return result


def process_supplier_contacts(row, supplier, result, row_num):
    """Process supplier contacts from row data"""
    # Find contact columns
    contact_columns = {}
    for col in row.index:
        if col.startswith('contact') and '_' in col:
            prefix, field = col.split('_', 1)
            contact_num = ''.join(filter(str.isdigit, prefix))
            if not contact_num:
                contact_num = '1'  # Default to 1 if no number specified
            
            if contact_num not in contact_columns:
                contact_columns[contact_num] = {}
            
            contact_columns[contact_num][field] = row[col]
    
    # Process each contact
    for contact_num, fields in contact_columns.items():
        # Skip if no first_name or no last_name
        if not fields.get('first_name') and not fields.get('last_name'):
            continue
        
        first_name = str(fields.get('first_name', '')).strip()
        last_name = str(fields.get('last_name', '')).strip()
        position = str(fields.get('position', '')).strip()
        department = str(fields.get('department', '')).strip()
        email = str(fields.get('email', '')).strip()
        phone = str(fields.get('phone', '')).strip()
        mobile = str(fields.get('mobile', '')).strip()
        preferred_language = str(fields.get('preferred_language', '')).strip()
        preferred_contact_method = str(fields.get('preferred_contact_method', '')).strip()
        is_primary = clean_boolean(fields.get('is_primary', False))
        is_active = clean_boolean(fields.get('is_active', True))
        notes = str(fields.get('notes', '')).strip()
        
        # Check if contact exists by email (if provided) or name+supplier
        contact = None
        if email:
            contact = SupplierContact.objects.filter(supplier=supplier, email=email).first()
        
        if not contact and first_name and last_name:
            contact = SupplierContact.objects.filter(
                supplier=supplier, 
                first_name=first_name, 
                last_name=last_name
            ).first()
        
        if contact:
            # Update existing contact
            contact.first_name = first_name
            contact.last_name = last_name
            contact.position = position
            contact.department = department
            contact.email = email
            contact.phone = phone
            contact.mobile = mobile
            contact.preferred_language = preferred_language
            contact.preferred_contact_method = preferred_contact_method
            contact.is_primary = is_primary
            contact.is_active = is_active
            contact.notes = notes
            contact.save()
        else:
            # Create new contact
            contact = SupplierContact.objects.create(
                supplier=supplier,
                first_name=first_name,
                last_name=last_name,
                position=position,
                department=department,
                email=email,
                phone=phone,
                mobile=mobile,
                preferred_language=preferred_language,
                preferred_contact_method=preferred_contact_method,
                is_primary=is_primary,
                is_active=is_active,
                notes=notes
            )
        
        # Update supplier default contact if this is primary
        if is_primary:
            supplier.default_contact_id = contact.id
            supplier.save()
            
            # Set all other contacts to not primary
            SupplierContact.objects.filter(supplier=supplier).exclude(id=contact.id).update(is_primary=False)


def process_supplier_bank_accounts(row, supplier, result, row_num):
    """Process supplier bank accounts from row data"""
    # Find bank account columns
    bank_columns = {}
    for col in row.index:
        if col.startswith('bank') and '_' in col:
            prefix, field = col.split('_', 1)
            bank_num = ''.join(filter(str.isdigit, prefix))
            if not bank_num:
                bank_num = '1'  # Default to 1 if no number specified
            
            if bank_num not in bank_columns:
                bank_columns[bank_num] = {}
            
            bank_columns[bank_num][field] = row[col]
    
    # Process each bank account
    for bank_num, fields in bank_columns.items():
        # Skip if no account_number
        if not fields.get('account_number'):
            continue
        
        account_name = str(fields.get('account_name', '')).strip()
        account_number = str(fields.get('account_number', '')).strip()
        bank_name = str(fields.get('bank_name', '')).strip()
        branch = str(fields.get('branch', '')).strip()
        currency_code = str(fields.get('currency_code', '')).strip()
        swift_code = str(fields.get('swift_code', '')).strip()
        iban = str(fields.get('iban', '')).strip()
        routing_number = str(fields.get('routing_number', '')).strip()
        bank_address = str(fields.get('bank_address', '')).strip()
        is_default = clean_boolean(fields.get('is_default', False))
        is_active = clean_boolean(fields.get('is_active', True))
        notes = str(fields.get('notes', '')).strip()
        
        # If no account name provided, create one
        if not account_name:
            account_name = f"{supplier.legal_name} - {bank_name}" if bank_name else f"{supplier.legal_name} - Account"
        
        # Get currency by code
        currency = None
        if currency_code:
            try:
                currency = Currency.objects.get(code=currency_code)
            except Currency.DoesNotExist:
                result.add_error(row_num, f"Currency with code '{currency_code}' not found for bank account")
                # Use supplier's currency as fallback
                currency = supplier.currency
        else:
            # Use supplier's currency as default
            currency = supplier.currency
        
        # Check if bank account exists by account number + supplier
        bank_account = SupplierBankAccount.objects.filter(
            supplier=supplier, 
            account_number=account_number
        ).first()
        
        if bank_account:
            # Update existing bank account
            bank_account.account_name = account_name
            bank_account.bank_name = bank_name
            bank_account.branch = branch
            if currency:
                bank_account.currency = currency
            bank_account.swift_code = swift_code
            bank_account.iban = iban
            bank_account.routing_number = routing_number
            bank_account.bank_address = bank_address
            bank_account.is_default = is_default
            bank_account.is_active = is_active
            bank_account.notes = notes
            bank_account.save()
        else:
            # Create new bank account
            bank_account = SupplierBankAccount.objects.create(
                supplier=supplier,
                account_name=account_name,
                account_number=account_number,
                bank_name=bank_name,
                branch=branch,
                currency=currency,
                swift_code=swift_code,
                iban=iban,
                routing_number=routing_number,
                bank_address=bank_address,
                is_default=is_default,
                is_active=is_active,
                notes=notes
            )
        
        # Update supplier default bank account if this is default
        if is_default:
            supplier.default_bank_account_id = bank_account.id
            supplier.save()
            
            # Set all other bank accounts to not default
            SupplierBankAccount.objects.filter(supplier=supplier).exclude(id=bank_account.id).update(is_default=False)


@transaction.atomic
def import_articles(file_content, file_extension, update_existing=True):
    """
    Import Articles from a file
    
    Expected columns (supports both English and French field names):
    - code/code: Article code (required)
    - name/nom: Article name (required)
    - description/description: Article description
    - type/type: Article type (product, service, other)
    - default_gl_code/compte_gl: Default GL account code
    - default_vat_code/taux_tva: Default VAT rate code
    - purchase_price/prix_achat: Purchase price
    - currency_code/devise: Currency code
    - unit_of_measure/unite_mesure: Unit of measure
    - is_active/actif: Whether article is active
    """
    result = ImportResult()
    
    try:
        logger.info(f"Starting article import with file extension: {file_extension}")
        logger.info(f"File content length: {len(file_content)} bytes")
        
        df = process_file_content(file_content, file_extension)
        
        logger.info(f"Processed file content. Data frame columns: {list(df.columns)}")
        logger.info(f"Data frame shape: {df.shape}")
        
        # Define field mappings from French to English
        field_mappings = {
            # French field name: English field name
            'code': 'code',
            'nom': 'name',
            'description': 'description',
            'type': 'type',
            'compte_gl': 'default_gl_code',
            'taux_tva': 'default_vat_code',
            'prix_achat': 'purchase_price',
            'devise': 'currency_code',
            'unite_mesure': 'unit_of_measure',
            'actif': 'is_active'
        }
        
        # Rename columns based on mapping
        df_columns = list(df.columns)
        for i, col in enumerate(df_columns):
            # Look up the field name in our mapping dictionary
            if col in field_mappings:
                # Rename column to its English equivalent
                df.rename(columns={col: field_mappings[col]}, inplace=True)
                logger.info(f"Renamed column {col} to {field_mappings[col]}")
            else:
                logger.info(f"Column {col} not in mapping dictionary")
                
        logger.info(f"After mapping, data frame columns: {list(df.columns)}")
        
        # Check for required columns after mapping
        required_columns = ['code', 'name']
        for col in required_columns:
            if col not in df.columns:
                error_msg = f"Missing required column: {col}"
                logger.error(error_msg)
                result.add_error(0, error_msg)
                return result
        
        # Process rows
        for index, row in df.iterrows():
            row_num = index + 2  # +2 because pandas 0-index + header row
            
            try:
                # Extract data
                code = str(row['code']).strip()
                name = str(row['name']).strip()
                
                logger.info(f"Processing row {row_num}: code={code}, name={name}")
                
                # Skip rows with empty required fields
                if not code or not name:
                    error_msg = f"Missing required field: code or name"
                    logger.warning(error_msg)
                    result.add_error(row_num, error_msg)
                    continue
                
                # Get optional fields with defaults
                description = _cell(row, 'description', '')
                article_type = _cell(row, 'type', 'product').lower()
                default_gl_code = _cell(row, 'default_gl_code', '')
                default_vat_code = _cell(row, 'default_vat_code', '')
                purchase_price = clean_decimal(row.get('purchase_price', 0))
                currency_code = _cell(row, 'currency_code', '')
                unit_of_measure = _cell(row, 'unit_of_measure', '')
                
                logger.info(f"Row {row_num} optional fields: type={article_type}, gl={default_gl_code}, vat={default_vat_code}, price={purchase_price}, currency={currency_code}, uom={unit_of_measure}")
                
                # Handle boolean values which might be in French
                is_active_value = row.get('is_active', True)
                if isinstance(is_active_value, str):
                    is_active_value = is_active_value.strip().lower()
                    if is_active_value in ['vrai', 'true', 'oui', 'yes', '1']:
                        is_active = True
                    elif is_active_value in ['faux', 'false', 'non', 'no', '0']:
                        is_active = False
                    else:
                        is_active = True
                else:
                    is_active = clean_boolean(is_active_value)
                
                logger.info(f"Row {row_num} is_active: {is_active}")
                
                # Validate type
                valid_types = ['product', 'service', 'asset']
                if article_type not in valid_types:
                    logger.warning(f"Invalid article type: {article_type}, defaulting to 'product'")
                    article_type = 'product'
                
                # Get currency by code
                currency = None
                if currency_code:
                    try:
                        currency = Currency.objects.get(code=currency_code)
                        logger.info(f"Found currency: {currency.code}")
                    except Currency.DoesNotExist:
                        error_msg = f"Currency with code '{currency_code}' not found"
                        logger.warning(error_msg)
                        result.add_error(row_num, error_msg)
                        # Continue anyway, just don't set the currency
                
                # Get default GL account by code
                default_gl = None
                if default_gl_code:
                    try:
                        default_gl = GLAccount.objects.get(code=default_gl_code)
                        logger.info(f"Found GL account: {default_gl.code} - {default_gl.name}")
                    except GLAccount.DoesNotExist:
                        error_msg = f"GL Account with code '{default_gl_code}' not found"
                        logger.warning(error_msg)
                        result.add_error(row_num, error_msg)
                        # Continue anyway, just don't set the default GL account
                
                # Get default VAT rate by code
                default_vat = None
                if default_vat_code:
                    try:
                        default_vat = VATRate.objects.get(code=default_vat_code)
                        logger.info(f"Found VAT rate: {default_vat.code} - {default_vat.name}")
                    except VATRate.DoesNotExist:
                        error_msg = f"VAT Rate with code '{default_vat_code}' not found"
                        logger.warning(error_msg)
                        result.add_error(row_num, error_msg)
                        # Continue anyway, just don't set the default VAT rate
                
                # Check if article exists
                article_exists = Article.objects.filter(code=code).exists()
                
                if article_exists and update_existing:
                    # Update existing article
                    article = Article.objects.get(code=code)
                    article.name = name
                    article.description = description
                    article.type = article_type
                    if default_gl:
                        article.default_gl = default_gl
                    if default_vat:
                        article.default_vat = default_vat
                    article.purchase_price = purchase_price or 0
                    if currency:
                        article.currency = currency
                    article.unit_of_measure = unit_of_measure
                    article.is_active = is_active
                    article.save()
                    
                    logger.info(f"Updated article: {code}")
                    result.updated += 1
                    result.add_row_result(row_num, "updated")
                    
                elif not article_exists:
                    # Create new article
                    Article.objects.create(
                        code=code,
                        name=name,
                        description=description,
                        type=article_type,
                        default_gl=default_gl,
                        default_vat=default_vat,
                        purchase_price=purchase_price or 0,
                        currency=currency,
                        unit_of_measure=unit_of_measure,
                        is_active=is_active
                    )
                    
                    logger.info(f"Created new article: {code}")
                    result.created += 1
                    result.add_row_result(row_num, "created")
                    
                else:
                    # Skip if exists and update_existing is False
                    logger.info(f"Skipped article: {code} (exists and update_existing is False)")
                    result.add_row_result(row_num, "skipped", "Article exists and update_existing is False")
                    
            except Exception as e:
                error_msg = f"Error processing row: {str(e)}"
                logger.error(f"Error processing row {row_num}: {str(e)}", exc_info=True)
                result.add_error(row_num, error_msg)
        
        logger.info(f"Import completed: {result.created} created, {result.updated} updated, {len(result.errors)} errors")
    except Exception as e:
        error_msg = f"Error processing file: {str(e)}"
        logger.error(error_msg, exc_info=True)
        result.add_error(0, error_msg)
    
    return result
