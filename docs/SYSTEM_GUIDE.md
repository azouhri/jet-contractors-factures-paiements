# Invoicing System User Guide

> **Update September 2026** - The Hypersoft integration has been rewritten. The FACTURE_HDR/LIG and
> REGLEMENT_HDR/LIG CSV files and the `C:\HYPERSOFT\IMPORT` folders described in earlier versions of
> this document **never existed in Hypersoft** and have been removed. JetControl now writes tab-delimited
> entry files imported through Hypersoft's *Fichier / Importation* wizard, and can read Hypersoft's
> Hyper File 5.5 data directly. See **[HYPERSOFT_INTEGRATION.md](HYPERSOFT_INTEGRATION.md)** for the
> current design; the invoice workflow is the 7-state flow described in
> [GUIDE_UTILISATEUR_JETCONTROL.md](GUIDE_UTILISATEUR_JETCONTROL.md).

## Table of Contents

1. [Introduction](#1-introduction)
2. [Getting Started](#2-getting-started)
3. [User Roles & Permissions](#3-user-roles--permissions)
4. [Invoice Management](#4-invoice-management)
5. [Payment Management](#5-payment-management)
6. [Reports & Analytics](#6-reports--analytics)
7. [Settings & Configuration](#7-settings--configuration)
8. [CSV Integration](#8-csv-integration)
9. [Multilingual Support](#9-multilingual-support)
10. [Troubleshooting](#10-troubleshooting)

## 1. Introduction

This invoicing system is designed for businesses operating in Benin, following SYSCOHADA Révisé chart of accounts and Benin's fiscal rules. The system integrates with Hypersoft accounting software through CSV file exports and supports multi-currency transactions, partial payments, and advance payments management.

### 1.1. System Features

- Role-based access control with five distinct user roles
- Complete invoice lifecycle management
- Payment batch processing
- Multi-currency support
- CSV generation for accounting system integration
- Payment order PDF generation
- Advanced reporting and analytics
- Multilingual interface (French and English)

### 1.2. System Architecture

The system consists of:

- **Frontend**: Next.js 15 web application
- **Backend**: Django 5 REST API
- **Database**: PostgreSQL
- **Integration**: tab-delimited entry files for Hypersoft's import wizard, direct read of Hypersoft data files

## 2. Getting Started

### 2.1. System Access

1. Access the application at the URL provided by your administrator
2. Log in with your username and password
3. The system will automatically redirect you to your role-appropriate dashboard

### 2.2. Navigation

The main navigation menu provides access to:

- Dashboard
- Invoices
- Payments
- Reports
- Settings (admin only)

The interface adapts based on your role, showing only the features and actions you're authorized to perform.

## 3. User Roles & Permissions

The system implements five distinct roles with specific responsibilities:

### 3.1. Assistant

**Responsibilities**:
- Creating draft invoices
- Basic data entry

**Access**:
- Create new invoices
- View and edit own draft invoices
- View basic reports

### 3.2. Accountant

**Responsibilities**:
- Validating invoices
- Generating CSV files for accounting system
- Managing reports and reconciliation

**Access**:
- Validate draft invoices
- Send back invoices for correction
- Generate invoice and payment CSV files
- Mark payments as posted
- View and export reports

### 3.3. Manager

**Responsibilities**:
- Approving invoices for payment
- Oversight of invoices and payments

**Access**:
- Approve validated invoices
- View all invoices and their status
- View payment and financial reports

### 3.4. Treasury

**Responsibilities**:
- Processing payments
- Managing payment batches

**Access**:
- Mark invoices as paid (partially or fully)
- Create payment batches
- Add invoices to payment batches
- Process advance payments

### 3.5. Admin

**Responsibilities**:
- System configuration
- User management
- Currency settings

**Access**:
- All functionalities of other roles
- Manage users and assign roles
- Configure currencies and system settings

## 4. Invoice Management

### 4.1. Creating a New Invoice (Assistant)

1. Navigate to **Invoices > New Invoice**
2. Fill in the invoice header information:
   - Supplier code
   - Currency (select from active currencies)
   - Invoice date
3. Add invoice lines:
   - Article code
   - GL account
   - Quantity
   - Unit price
   - VAT rate
4. Save as draft
5. Submit for validation

### 4.2. Validating Invoices (Accountant)

1. Navigate to **Invoices > To Validate**
2. Review invoice details
3. Click "Validate" to approve, or "Send Back" with comments
4. Once validated, the invoice awaits manager approval

### 4.3. Approving Invoices (Manager)

1. Navigate to **Invoices > To Approve**
2. Review invoice and validation details
3. Click "Approve" to authorize payment
4. Approved invoices become available for payment

### 4.4. Invoice States

- **Draft**: Created but not yet validated
- **Validated**: Reviewed by accountant
- **Approved**: Authorized for payment by manager (payments may start here)
- **Liability posted**: Entry file generated for Hypersoft (accountant)
- **Paid (Partial)**: Partially paid
- **Paid (Full)**: Fully paid
- **Payment posted**: Payment entry file generated for Hypersoft

### 4.5. Managing Advance Payments

1. Navigate to **Payments > Advances**
2. Create new advance:
   - Supplier code
   - Currency and amount
   - Date and reference
3. Apply advance to invoice:
   - When creating a payment, select relevant advances
   - System will apply open advances first

## 5. Payment Management

### 5.1. Creating Single Payments (Treasury)

1. Navigate to **Payments > New Single Payment**
2. Select the supplier
3. Select invoice to pay
4. Enter payment details:
   - Amount (full or partial)
   - Bank account
   - Payment date
5. Submit payment

### 5.2. Creating Batch Payments (Treasury)

1. Navigate to **Payments > New Batch Payment**
2. Select the supplier and currency
3. Add multiple invoices:
   - Select invoices to include
   - Enter payment amount for each (full or partial)
4. Review total amount and submit batch

### 5.3. Processing Payments (Accountant)

1. Navigate to **Payments > To Process**
2. For each pending payment/batch:
   - Click "Generate CSV & PDF"
   - System creates files in the designated folders
   - Review payment order PDF
3. After importing to accounting system, mark as "Posted"

### 5.4. Payment States

- **Pending**: Created by treasury
- **Validated**: Checked by treasury
- **Sent**: PDF payment order generated and sent to the bank
- **Processing**: Being processed by the bank
- **Paid**: Confirmed paid by treasury (linked invoices become paid)
- **Posted**: Entry file generated for Hypersoft by the accountant

## 6. Reports & Analytics

### 6.1. Unpaid Invoices Report

1. Navigate to **Reports > Unpaid Invoices**
2. Apply filters as needed:
   - Date range
   - Supplier
   - Currency
3. View summary charts and detailed list
4. Export to Excel using "Export" button

### 6.2. Payment Status Report

1. Navigate to **Reports > Payment Status**
2. View breakdown of payments by status
3. Drill down for detailed information
4. Export data as needed

### 6.3. Excel Export Options

- Unpaid invoices with aging analysis
- Payment batches with linked invoices
- Currency exchange rate history
- Advance payment status

## 7. Settings & Configuration

### 7.1. Currency Management (Admin)

1. Navigate to **Settings > Currencies**
2. View list of configured currencies
3. Add new currency:
   - Code (3-character ISO code)
   - Name
   - Symbol
   - Decimal places
   - Active status
4. Edit existing currencies as needed

### 7.2. User Management (Admin)

1. Navigate to **Settings > Users**
2. View list of system users
3. Create new user:
   - Username and password
   - Personal information
   - Assign role(s)
4. Edit existing users as needed

## 8. Hypersoft Integration

See [HYPERSOFT_INTEGRATION.md](HYPERSOFT_INTEGRATION.md): file format, accounts/journals configuration, and the accountant's import procedure (Hypersoft *Fichier / Importation* then *Reparation des fichiers*).

## 9. Multilingual Support

### 9.1. Changing Language

1. Click on the language selector in the top right corner
2. Choose your preferred language (French or English)
3. The interface will update immediately

### 9.2. Language-Specific Features

- All reports can be generated in either language
- PDFs will be generated in the user's selected language
- Data entry accepts inputs in any language

## 10. Troubleshooting

### 10.1. Common Issues

- **CSV Export Failure**: Check that the export directories exist and are writable
- **Missing Invoices**: Verify your role permissions and invoice status filters
- **Currency Issues**: Ensure currencies are properly configured in settings

### 10.2. Support Contact

For technical assistance, please contact your system administrator or IT support team.

---

## Appendix A: Workflow Diagrams

### A.1. Invoice Lifecycle

```
[Assistant] → Create Draft Invoice
    ↓
[Accountant] → Validate Invoice
    ↓
[Manager] → Approve Invoice
    ↓
[Treasury] → Process Payment (Full/Partial)
    ↓
[Accountant] → Generate CSV & Post
```

### A.2. Payment Process

```
[Treasury] → Create Payment/Batch
    ↓
[Accountant] → Generate CSV & PDF
    ↓
[Accountant] → Mark as Posted after import
```

## Appendix B: SYSCOHADA Accounts

Key accounts used in the system:

- **401xxx**: Supplier accounts
- **4091xx**: Supplier advances
- **512xxx**: Bank accounts
- **6xxxxx**: Expense accounts
- **656xxx**: Foreign exchange losses
- **756xxx**: Foreign exchange gains


