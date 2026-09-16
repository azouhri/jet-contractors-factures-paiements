# Jet Contractors - Invoicing System Summary

> **Update September 2026** - The Hypersoft integration has been rewritten. The FACTURE_HDR/LIG and
> REGLEMENT_HDR/LIG CSV files and the `C:\HYPERSOFT\IMPORT` folders described in earlier versions of
> this document **never existed in Hypersoft** and have been removed. JetControl now writes tab-delimited
> entry files imported through Hypersoft's *Fichier / Importation* wizard, and can read Hypersoft's
> Hyper File 5.5 data directly. See **[HYPERSOFT_INTEGRATION.md](HYPERSOFT_INTEGRATION.md)** for the
> current design; the invoice workflow is the 7-state flow described in
> [GUIDE_UTILISATEUR_JETCONTROL.md](GUIDE_UTILISATEUR_JETCONTROL.md).

## Overview

Jet Contractors is an invoicing and payment management system being built to integrate with Hypersoft accounting software in Benin. The system will handle the complete invoice lifecycle with proper segregation of duties, supporting multi-currency transactions, partial payments, and advance payments according to SYSCOHADA Révisé accounting standards.

## System Architecture

- **Frontend**: Next.js (pure client-side)
- **Backend**: Django REST API
- **Database**: PostgreSQL
- **Integration**: CSV file exports to Hypersoft accounting software
- **Deployment**: Docker-containerized application

## Key Features

### Role-Based Access Control

Five distinct roles with specific permissions:

- **Assistant**: Creates draft invoices
- **Accountant**: Validates invoices, generates CSVs, posts to accounting
- **Manager**: Approves invoices
- **Treasury**: Processes payments (partial/full)
- **Admin**: System administration and currency management

### Invoice Workflow

Complete invoice lifecycle with state transitions:

```
draft -> validated -> approved -> liability_posted -> paid_partial -> paid_full -> payment_posted
                  \-> (send_back) draft
```
Payments (batches or manual payment records) are accepted from `approved` onwards.

### Payment Processing

- Support for single and batch payments
- Partial payment handling
- Advance payment management (acomptes)
- Multi-currency support with exchange rate tracking
- Payment order PDF generation for bank transfers

### Hypersoft Integration

- Tab-delimited entry files (Windows-1252, one line per debit/credit) generated when an invoice, payment batch or advance is posted, imported by the accountant through Hypersoft's import wizard
- Read-only reader for Hypersoft's Hyper File 5.5 data files (`hypersoft_extract` command) for migration and reconciliation
- Details: HYPERSOFT_INTEGRATION.md

### Multi-Currency Support

- Configurable currency settings
- Exchange rate difference tracking
- Automated posting to 656/756 accounts (Pertes/Gains de change)

### Other Features

- Dashboard with financial analytics
- Excel export for reporting
- Security & OHADA compliance

## File Formats for Integration

See HYPERSOFT_INTEGRATION.md (the former FACTURE_*/REGLEMENT_* CSV specification was not a Hypersoft format and has been removed).

## Technical Implementation

### Backend

- Django models with FSM for state transitions
- Custom permissions with django-guardian
- CSV generation utilities
- PDF generation for payment orders

### Frontend

- Next.js with role-based UI components
- shadcn/ui component library
- TypeScript implementation
- Form validation with zod

### Integration

- Docker bind-mount of `HYPERSOFT_EXPORT_DIR` for file exchange
- Tab-delimited entry files for Hypersoft's import wizard

## Accounting Logic

### Invoice Posting

- **Supplier Invoice**: Debit 60x/3455, Credit 401
- **Customer Invoice**: Debit 411, Credit 7xx/3457

### Payment Posting

- **Supplier Payment**: Debit 401, Credit 521
- **Customer Receipt**: Debit 521, Credit 411
- **Advance Payment**: Debit 409100, Credit 521100 (SYSCOHADA bank accounts 52x)

### Exchange Rate Differences

Automatic posting to:

- 656 Pertes de change (exchange losses)
- 756 Gains de change (exchange gains)

## Current Status

The implementation plan has been defined, and development is in progress with core models and API endpoints implemented. The frontend interface is still under development, and comprehensive testing is yet to begin.

Next steps include completing the frontend forms, enhancing UI/UX, implementing dashboards, adding comprehensive tests, and optimizing performance before production deployment.
