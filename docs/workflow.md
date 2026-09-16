# Invoice and Payment Workflow

This document describes the complete workflow for invoices and payments in the JecControl system, from creation to completion.

## Invoice Workflow

### 1. Invoice Creation

- **Status**: `draft`
- **Action**: User creates a new invoice with supplier details, invoice number, date, and line items
- **System Process**:
  - Invoice is created with an auto-generated UUID
  - `remaining_amount` is automatically set to match `total_ttc`
  - Invoice lines are associated with the invoice

### 2. Invoice Validation

- **Status Change**: `draft` → `validated`
- **Actor**: Accountant
- **Action**: Accountant validates invoice details for accuracy
- **Function Triggered**: `invoice.validate(user)`
- **Permission Required**: `invoicing.validate_invoice`
- **System Process**:
  - Status is updated
  - Notification is sent to relevant users
  - Invoice locked for further editing

### 3. Invoice Approval

- **Status Change**: `validated` → `approved`
- **Actor**: Manager
- **Action**: Manager approves the validated invoice
- **Function Triggered**: `invoice.approve(user)`
- **Permission Required**: `invoicing.approve_invoice`
- **System Process**:
  - Status is updated
  - Notification is sent to relevant users

### 4. Send Back (Optional)

- **Status Change**: `validated` → `draft`
- **Actor**: Accountant
- **Action**: Accountant sends back invoice for corrections
- **Function Triggered**: `invoice.send_back(user)`
- **Permission Required**: `invoicing.validate_invoice`
- **System Process**:
  - Status is reverted to draft
  - Notification is sent to relevant users

### 5. Post Liability

- **Status Change**: `approved` → `liability_posted`
- **Actor**: Accountant
- **Action**: Accountant posts liability to accounting system
- **Function Triggered**: `invoice.post_liability(user)`
- **Permission Required**: `invoicing.post_invoice`
- **System Process**:
  - Status is updated
  - Notification is sent to relevant users
  - Invoice is recorded as a liability in accounting system

### 6. Payment Application (Partial)

- **Status Change**: `liability_posted` → `paid_partial`
- **Actor**: Treasury
- **Action**: Treasury officer applies partial payment
- **Function Triggered**: `invoice.mark_paid_partial(user)`
- **Permission Required**: `invoicing.mark_paid_invoice`
- **System Process**:
  - Status is updated
  - `remaining_amount` is reduced based on payment amount
  - Notification is sent to relevant users

### 7. Payment Application (Full)

- **Status Change**: `liability_posted` or `paid_partial` → `paid_full`
- **Actor**: Treasury
- **Action**: Treasury officer applies full payment
- **Function Triggered**: `invoice.mark_paid_full(user)`
- **Permission Required**: `invoicing.mark_paid_invoice`
- **System Process**:
  - Status is updated
  - `remaining_amount` becomes zero
  - Notification is sent to relevant users

### 8. Post Payment

- **Status Change**: `paid_full` → `payment_posted`
- **Actor**: Accountant
- **Action**: Accountant posts payment to accounting system
- **Function Triggered**: `invoice.post_payment(user)`
- **Permission Required**: `invoicing.post_invoice`
- **System Process**:
  - Status is updated
  - Notification is sent to relevant users
  - Payment is recorded in accounting system
  - Invoice workflow is complete

## Payment Batch Workflow

### 1. Payment Batch Creation

- **Status**: `pending`
- **Action**: User creates a payment batch for one or multiple invoices
- **System Process**:
  - Payment batch is created with an auto-generated UUID
  - Payment lines are associated with the batch
  - Batch can be single payment or multiple payments

### 2. Payment Validation

- **Status Change**: `pending` → `validated`
- **Actor**: Accountant/Finance Officer
- **Action**: Finance officer validates payment details
- **Function Triggered**: `payment_batch.validate(user)`
- **Permission Required**: `invoicing.validate_payment`
- **System Process**:
  - Status is updated
  - Notification is sent to relevant users

### 3. Payment Sending

- **Status Change**: `validated` → `sent`
- **Actor**: Finance Officer
- **Action**: Finance officer sends payment to bank/payment processor
- **Function Triggered**: `payment_batch.send(user)`
- **Permission Required**: `invoicing.send_payment`
- **System Process**:
  - Status is updated
  - Notification is sent to relevant users
  - Payment instructions sent to banking system

### 4. Payment Processing

- **Status Change**: `sent` → `processing`
- **Actor**: Finance Officer
- **Action**: Finance officer marks payment as processing in banking system
- **Function Triggered**: `payment_batch.mark_processing(user)`
- **Permission Required**: `invoicing.process_payment`
- **System Process**:
  - Status is updated
  - Notification is sent to relevant users

### 5. Payment Completion

- **Status Change**: `processing` → `paid`
- **Actor**: Treasury Officer
- **Action**: Treasury officer confirms payment has been processed
- **Function Triggered**: `payment_batch.mark_paid(user)`
- **Permission Required**: `invoicing.mark_paid_payment`
- **System Process**:
  - Status is updated
  - Notification is sent to relevant users
  - Associated invoices are updated:
    - If full payment: `liability_posted` → `paid_full`
    - If partial payment: `liability_posted` → `paid_partial`
  - Invoice `remaining_amount` is updated

### 6. Payment Posting

- **Status Change**: `paid` → `posted`
- **Actor**: Accountant
- **Action**: Accountant posts payment to accounting system
- **Function Triggered**: `payment_batch.post(user)`
- **Permission Required**: `invoicing.post_payment`
- **System Process**:
  - Status is updated
  - Notification is sent to relevant users
  - Payment is recorded in accounting system
  - Payment workflow is complete

## Advance Payment Workflow

### 1. Advance Creation

- **Status**: `open`
- **Action**: User creates an advance payment record for a supplier
- **System Process**:
  - Advance is created with an auto-generated UUID
  - `remaining_amount` is automatically set to match `amount`

### 2. Advance Application

- **Action**: A payment is applied to an invoice using an advance
- **System Process**:
  - Advance `remaining_amount` is reduced
  - If fully applied, status changes from `open` → `cleared`
  - Associated with invoice payment record

## Manual Payment Records

### 1. Manual Payment Creation

- **Action**: User creates a manual payment record for an invoice
- **System Process**:
  - Payment record is created with payment details
  - Associated invoice's `remaining_amount` is updated
  - If payment covers full amount, invoice status updates to `paid_full`
  - If payment is partial, invoice status updates to `paid_partial`

## Currency Exchange Rate Handling

### 1. Invoice Exchange Rate Management

- **Creation Process**:

  - Each invoice stores its own exchange rate (`fx_rate`) at creation time
  - For the local currency (XOF), the exchange rate is fixed at 1.0
  - For foreign currencies (USD, EUR, etc.), the current exchange rate is entered manually
  - All monetary values are stored in the original invoice currency

- **Business Logic**:
  - The exchange rate captures the conversion rate at the moment of invoice creation
  - This allows for historical record-keeping of rates that may fluctuate over time
  - The system supports invoicing in any currency for any supplier, regardless of their default currency

### 2. Payment Exchange Rate Management

- **Payment Batch Creation**:

  - Each payment batch stores its own exchange rate (`fx_rate`) at creation time
  - This represents the current exchange rate at the time of payment
  - May differ from the original invoice exchange rate due to currency fluctuations

- **Payment Line Handling**:

  - When a payment is applied to an invoice, the system stores:
    - The original invoice exchange rate (`inv_fx_rate` in payment line)
    - The current payment batch exchange rate (`fx_rate` in payment batch)
  - This dual tracking enables calculation of currency exchange gains/losses

- **Bank Payment Process**:

  - Payment instructions are sent to the bank in the original invoice currency
  - The bank applies their current exchange rate for the actual conversion
  - The system maintains both the original and payment rates for accounting purposes

- **Example Scenario**:
  - Invoice: $1,000 at 550 CFA/USD = 550,000 CFA (at invoice time)
  - Payment: $1,000 at 570 CFA/USD = 570,000 CFA (at payment time)
  - Exchange difference: 20,000 CFA (recorded as gain/loss)

### 3. Advance Exchange Rate Management

- **Advance Creation**:

  - Advances store their own exchange rate (`fx_rate`) at creation time
  - This captures the exchange rate when the advance was initially paid

- **Advance Application**:

  - When an advance is applied to an invoice, the system tracks:
    - The original advance exchange rate
    - The invoice's exchange rate
  - If rates differ, the system can account for the exchange gain/loss

- **Multi-Currency Handling**:

  - Advances can be created in any currency
  - They can be applied to invoices in the same or different currencies
  - Exchange rate differences are tracked throughout the lifecycle

- **Clearing Process**:
  - As an advance is applied to invoices, the `remaining_amount` decreases
  - When fully utilized, status changes from `open` to `cleared`
  - All exchange rate differences are properly accounted for

## Notifications

Throughout the workflow, notifications are automatically sent on status changes:

- When an invoice status changes
- When a payment batch status changes
- When actions require attention from specific roles

## Access Control

The workflow is enforced through permissions:

- Each status transition requires specific permissions
- Different roles have different permission sets:
  - Accountants: validate_invoice, post_invoice
  - Managers: approve_invoice
  - Treasury: mark_paid_invoice
  - Finance: validate_payment, send_payment, process_payment
