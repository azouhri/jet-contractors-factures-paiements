# Invoicing System Implementation Plan and Guide

> **Update September 2026** - The Hypersoft integration has been rewritten. The FACTURE_HDR/LIG and
> REGLEMENT_HDR/LIG CSV files and the `C:\HYPERSOFT\IMPORT` folders described in earlier versions of
> this document **never existed in Hypersoft** and have been removed. JetControl now writes tab-delimited
> entry files imported through Hypersoft's *Fichier / Importation* wizard, and can read Hypersoft's
> Hyper File 5.5 data directly. See **[HYPERSOFT_INTEGRATION.md](HYPERSOFT_INTEGRATION.md)** for the
> current design; the invoice workflow is the 7-state flow described in
> [GUIDE_UTILISATEUR_JETCONTROL.md](GUIDE_UTILISATEUR_JETCONTROL.md).

## 1. Project Implementation Status

| Phase                | Tasks                                                                                      | Timeline  | Status           |
| -------------------- | ------------------------------------------------------------------------------------------ | --------- | ---------------- |
| **1. Project Setup** | - Update Django settings<br>- Configure docker-compose<br>- Set up multilingual support    | Week 1    | Completed ✅     |
| **2. Core Models**   | - Create models<br>- Set up FSM transitions<br>- Configure permissions                     | Weeks 1-2 | Completed ✅     |
| **3. Backend API**   | - Create serializers & viewsets<br>- Implement CSV/PDF generators<br>- Configure endpoints | Weeks 2-3 | Completed ✅     |
| **4. Frontend**      | - Build role context<br>- Create UI pages<br>- Implement flows                             | Weeks 3-4 | In Progress 🔄   |
| **5. Testing**       | - Write unit & integration tests<br>- Create fixtures                                      | Week 4-5  | In Progress 🔄   |
| **6. Documentation** | - Complete documentation<br>- Finalize deployment guide                                    | Week 5    | Completed ✅     |

## 2. Current Implementation Status

### 2.1. Completed Components

- ✅ **Core Models**: All models implemented (Currency, Invoice, InvoiceLine, Advance, PaymentBatch, PaymentLine)
- ✅ **FSM Transitions**: State machine transitions for all workflows
- ✅ **Permissions System**: Role-based permissions with object-level access control
- ✅ **API Endpoints**: Complete REST API with all necessary actions
- ✅ **CSV Generation**: Invoice and payment CSV exports for Hypersoft integration
- ✅ **PDF Generation**: Payment order PDF creation
- ✅ **Docker Setup**: Development environment with PostgreSQL, Django, and Next.js

### 2.2. In Progress Components

- 🔄 **Frontend UI**: Basic structure implemented, forms and tables in progress
- 🔄 **Internationalization**: Setup complete, translations in progress
- 🔄 **Dashboard Components**: Initial widgets implemented, additional visualizations needed

### 2.3. To Be Started

- ⏳ **Comprehensive Testing**: Unit, integration, and end-to-end tests
- ⏳ **Report Generation**: Excel exports for business analytics
- ⏳ **Performance Optimization**: Query optimization and indexing
- ⏳ **User Training Materials**: Role-specific guides and videos

## 3. System Architecture & Requirements

### 3.1. Roles & Responsibilities

| Role           | Responsibilities                                                     | Actions Permitted                                                                                                                             |
| -------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **Assistant**  | Creates draft invoices                                               | - Create new invoices<br>- View own invoices                                                                                                  |
| **Accountant** | Validates invoices<br>Generates & posts CSV files<br>Manages reports | - Validate invoices<br>- Send back invoices to draft<br>- Generate FACTURE_HDR/LIG CSV<br>- Mark payments as posted<br>- Export Excel reports |
| **Manager**    | Approves invoices                                                    | - Approve invoices<br>- View all invoices<br>- View payment reports                                                                           |
| **Treasury**   | Creates & manages payments                                           | - Mark invoices as paid (partial/full)<br>- Create payment batches<br>- Add invoices to payment batches<br>- Send payment CSVs                |
| **Admin**      | System administration                                                | - All of the above<br>- Manage users & roles<br>- Manage currencies<br>- Configure system settings                                            |

### 3.2. Data Models & Relationships

#### Core Models

```
Currency
├── code (primary key)
├── name
├── symbol
├── decimal_places
└── active

Invoice
├── id (UUID primary key)
├── code_tiers (supplier code)
├── currency (FK to Currency)
├── fx_rate
├── total_ht (excl. tax)
├── total_ttc (incl. tax)
├── status (FSM field)
├── created_by (FK to User)
└── created_at

InvoiceLine
├── invoice (FK to Invoice)
├── line_no
├── code_art
├── gl_account
├── qty
├── unit_price
├── tva (VAT rate)
└── amount_ht

Advance
├── id (UUID primary key)
├── code_tiers (supplier code)
├── currency (FK to Currency)
├── fx_rate
├── amount
├── remaining_amount
├── status (open/cleared)
└── created_at

PaymentBatch
├── id (UUID primary key)
├── code_tiers (supplier code)
├── currency (FK to Currency)
├── fx_rate
├── total_amount
├── bank_account
├── payment_date
├── status (FSM field)
├── type (single/batch)
└── created_at

PaymentLine
├── batch (FK to PaymentBatch)
├── invoice (FK to Invoice)
├── amount_applied
└── inv_fx_rate
```

### 3.3. State Machines & Workflows

#### Invoice State Transitions

```
draft -> validated -> approved -> liability_posted -> paid_partial -> paid_full -> payment_posted
                  \-> (send_back) draft
```
Payments (batches or manual payment records) are accepted from `approved` onwards.

| Current State | Action            | Next State   | Role Permitted |
| ------------- | ----------------- | ------------ | -------------- |
| draft         | validate          | validated    | Accountant     |
| validated     | approve           | approved     | Manager        |
| validated     | send_back         | draft        | Accountant     |
| approved      | mark_paid_partial | paid_partial | Treasury       |
| approved      | mark_paid_full    | paid_full    | Treasury       |
| paid_partial  | mark_paid_full    | paid_full    | Treasury       |
| paid_full     | post              | posted       | Accountant     |

#### Payment State Transitions

```
pending -> validated -> sent -> processing -> paid -> posted
```

| Current State | Action | Next State | Role Permitted |
| ------------- | ------ | ---------- | -------------- |
| pending       | send   | sent       | Accountant     |
| sent          | post   | posted     | Accountant     |

### 3.4. Hypersoft Integration

See HYPERSOFT_INTEGRATION.md.

### 3.5. API Endpoints

#### Authentication

- `POST /api/auth/login/` - Login
- `POST /api/auth/logout/` - Logout
- `POST /api/auth/refresh/` - Refresh token

#### Invoices

- `POST /api/invoices/` - Create new invoice (Assistant)
- `GET /api/invoices/` - List invoices based on user role
- `GET /api/invoices/{id}/` - View invoice details
- `PATCH /api/invoices/{id}/validate/` - Validate invoice (Accountant)
- `PATCH /api/invoices/{id}/approve/` - Approve invoice (Manager)
- `PATCH /api/invoices/{id}/mark-paid/` - Mark invoice as paid (Treasury)
- `POST /api/invoices/post-csv/` - Generate CSV files (Accountant)

#### Payments

- `POST /api/payments/single/` - Create single payment (Treasury)
- `POST /api/payments/batch/` - Create batch payment (Treasury)
- `POST /api/payments/{id}/add-invoice/` - Add invoice to payment batch (Treasury)
- `PATCH /api/payments/{id}/send-csv/` - Generate CSV files and PDF order (Accountant)
- `PATCH /api/payments/{id}/post/` - Mark payment as posted (Accountant)

#### Currencies

- `GET /api/currencies/` - List currencies
- `POST /api/currencies/` - Create currency (Admin)
- `PATCH /api/currencies/{code}/` - Update currency (Admin)

#### Reports

- `GET /api/reports/unpaid/` - Get unpaid invoices report
- `GET /api/reports/unpaid-excel/` - Get unpaid invoices Excel export

### 3.6. Frontend Pages & UI Flow

#### Invoice Flow

1. Assistant creates draft invoice at `/invoices/new`
2. Accountant validates invoice at `/invoices/validate`
3. Manager approves invoice at `/invoices/approve`
4. Treasury creates payment at `/payments/run` or `/payments/single`
5. Accountant generates CSV at `/invoices` (action button)

#### Payment Flow

1. Treasury creates payment batch at `/payments/run`
2. Treasury adds invoices to batch
3. Accountant sends CSV & generates PDF at `/payments` (action button)
4. Accountant marks as posted after journal import

#### Reports & Settings

- Unpaid invoices report at `/reports/unpaid`
- Currency management at `/settings/currencies` ✅

### 3.7. Docker & Environment Configuration

```yaml
# docker-compose.yml
version: '3.8'

services:
  db:
    image: postgres:15
    volumes:
      - pgdata:/var/lib/postgresql/data
    env_file:
      - .env
    environment:
      - POSTGRES_PASSWORD=${DB_PASSWORD}
      - POSTGRES_USER=${DB_USER}
      - POSTGRES_DB=${DB_NAME}

  backend:
    build: ./backend
    volumes:
      - ./backend:/app
      - ./exports:/app/exports
      - C:/HYPERSOFT/IMPORT:/data/import
    env_file:
      - .env
    depends_on:
      - db
    ports:
      - '8000:8000'

  frontend:
    build: ./frontend
    volumes:
      - ./frontend:/app
      - /app/node_modules
    ports:
      - '3000:3000'
    env_file:
      - .env
    depends_on:
      - backend

volumes:
  pgdata:
```

## 4. Next Steps and Timeline

| Task                        | Description                                               | Priority | Timeline |
| --------------------------- | --------------------------------------------------------- | -------- | -------- |
| **Complete Frontend Forms** | Finish all forms for invoice and payment management       | High     | 2 weeks  |
| **Enhance UI/UX**           | Improve responsiveness and user interaction flows         | Medium   | 2 weeks  |
| **Implement Dashboard**     | Create role-specific dashboards with data visualization   | Medium   | 1 week   |
| **Add Comprehensive Tests** | Write unit and integration tests for backend and frontend | High     | 2 weeks  |
| **Optimize Performance**    | Improve database queries and frontend performance         | Medium   | 1 week   |
| **Prepare for Production**  | Configure production settings and deployment pipeline     | High     | 1 week   |

## 5. Additional Features for Future Consideration

- **Audit Trail**: Track all changes to invoices and payments with user attribution
- **Bulk Operations**: Add support for batch processing of invoices and payments
- **Email Notifications**: Send alerts for pending approvals and other key events
- **Advanced Analytics**: Create detailed financial reports and forecasts
- **Mobile Optimization**: Enhance mobile experience for on-the-go approvals

## 6. Known Issues to Address

- **CSV Decimal Formatting**: Ensure proper decimal formatting for different locales
- **Currency Exchange Rate Updates**: Implement automatic FX rate updates
- **PDF Template Customization**: Allow customization of payment order PDFs
- **State Transition Edge Cases**: Handle edge cases in FSM transitions

---

## Appendix: Object-Level Permission Matrix

| Model                  | Role       | Permissions            |
| ---------------------- | ---------- | ---------------------- |
| Invoice (draft)        | Assistant  | view, change           |
| Invoice (draft)        | Accountant | view, validate, delete |
| Invoice (validated)    | Accountant | view, send_back        |
| Invoice (validated)    | Manager    | view, approve          |
| Invoice (approved)     | Treasury   | view, mark_paid        |
| Invoice (paid_partial) | Treasury   | view, mark_paid_full   |
| Invoice (paid_full)    | Accountant | view, post             |
| PaymentBatch           | Treasury   | view, add, change      |
| PaymentBatch           | Accountant | view, send, post       |
| Currency               | Admin      | view, add, change      |
| Currency               | Others     | view                   |
