# Technical Specifications

## Package Management

### Backend Dependencies (Poetry)

We'll use Poetry for dependency management in the backend. The following adjustments will be made to the project:

```bash
# Initialize Poetry in the backend directory
cd backend
poetry init
```

`pyproject.toml` will include:

```toml
[tool.poetry]
name = "jeccontrol-backend"
version = "0.1.0"
description = "JecControl Backend API"
authors = ["Your Name <your.email@example.com>"]

[tool.poetry.dependencies]
python = "^3.10"
django = "^5.0.0"
djangorestframework = "^3.14.0"
django-cors-headers = "^4.3.0"
django-environ = "^0.11.2"
djoser = "^2.2.0" 
django-filter = "^23.3"
psycopg2-binary = "^2.9.9"
djangorestframework-simplejwt = "^5.3.0"
drf-yasg = "^1.21.7"

# New dependencies
django-guardian = "^2.4.0"
django-fsm = "^2.8.1"
reportlab = "^4.0.7"
pandas = "^2.1.3"
openpyxl = "^3.1.2"

[tool.poetry.dev-dependencies]
pytest = "^7.4.0"
pytest-django = "^4.5.2"
black = "^23.9.1"
isort = "^5.12.0"

[build-system]
requires = ["poetry-core>=1.0.0"]
build-backend = "poetry.core.masonry.api"

[tool.black]
line-length = 88
target-version = ['py310']

[tool.isort]
profile = "black"
line_length = 88
```

### Adding Dependencies

```bash
# To add a new dependency
poetry add package-name

# To add a development dependency
poetry add --dev package-name
```

## Frontend UI Components

### shadcn/ui Components

We will exclusively use shadcn/ui for UI components. All UI components are already installed according to the requirements.

Key components we'll leverage:

- **Data Display**: Table, Card, Avatar
- **Forms**: Form, Input, Select, Checkbox, DatePicker
- **Feedback**: Alert, Progress
- **Layout**: Tabs, Separator, Collapsible
- **Navigation**: Pagination, Breadcrumb, DropdownMenu
- **Overlays**: Dialog, Sheet, Hover Card

### Toast Notifications with Sonner

We'll use Sonner for toast notifications as specified:

```tsx
// Example implementation in a shared context
import { Toaster } from 'sonner';
import { toast } from 'sonner';

// In layout
export default function Layout({ children }) {
  return (
    <>
      {children}
      <Toaster position="top-right" />
    </>
  );
}

// Using toast in components
const handleAction = async () => {
  try {
    await performAction();
    toast.success('Action completed successfully');
  } catch (error) {
    toast.error('Failed to complete action');
  }
};
```

## Application Structure

### Backend Structure

```
backend/
├── core/                   # Django project settings
│   ├── settings.py         # Updated with new dependencies
│   └── urls.py             # Root URL configuration
├── invoicing/              # Main invoicing app
│   ├── models.py           # Models definition
│   ├── serializers.py      # DRF serializers
│   ├── views.py            # API views/viewsets
│   ├── urls.py             # URL routing
│   ├── permissions.py      # Custom permissions
│   ├── fsm.py              # State machine transitions
│   ├── admin.py            # Admin interface
│   └── tests/              # Test files
│       ├── test_models.py
│       └── test_api.py
├── users/                  # User management
│   ├── models.py           # Existing user models
│   └── roles.py            # Role management helpers
├── utils/                  # Shared utilities
│   ├── csv_writer.py       # CSV generation
│   └── payment_order.py    # PDF generation
└── pyproject.toml          # Poetry configuration
```

### Frontend Structure

```
frontend/
├── src/
│   ├── app/                # Next.js app directory
│   │   ├── (auth)/         # Authentication pages
│   │   │   └── login/      # Login page
│   │   ├── (protected)/    # Protected routes
│   │   │   ├── dashboard/  # Dashboard
│   │   │   ├── invoices/   # Invoice pages
│   │   │   ├── payments/   # Payment pages
│   │   │   ├── reports/    # Report pages
│   │   │   └── settings/   # Settings pages
│   │   └── layout.tsx      # Root layout with Sonner
│   ├── components/         # shadcn/ui components
│   │   ├── ui/             # Base shadcn components
│   │   ├── forms/          # Form components
│   │   └── data-tables/    # Table components
│   ├── hooks/              # Custom hooks
│   │   ├── useAuth.ts      # Authentication hook
│   │   └── useRole.ts      # Role-based permission hook
│   └── lib/                # Utilities
│       ├── api.ts          # API client
│       └── utils.ts        # Helper functions
```

## API Implementation

### Django REST Framework Viewsets

We'll implement ViewSets with custom actions for state transitions:

```python
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from guardian.shortcuts import get_objects_for_user

class InvoiceViewSet(viewsets.ModelViewSet):
    permission_classes = [InvoicePermission]
    
    def get_queryset(self):
        user = self.request.user
        # Use guardian to filter by permissions
        return get_objects_for_user(user, 'invoicing.view_invoice')
    
    @action(detail=True, methods=['patch'])
    def validate(self, request, pk=None):
        invoice = self.get_object()
        # State transition logic
        return Response(status=200)
```

## Frontend Implementation

### Role-Based Auth with Next.js

```tsx
// src/hooks/useRole.ts
import { useAuth } from './useAuth';

export function useRole() {
  const { user } = useAuth();
  
  const hasRole = (role: string) => {
    return user?.roles.includes(role);
  };
  
  const isAssistant = hasRole('assistant');
  const isAccountant = hasRole('accountant');
  const isManager = hasRole('manager');
  const isTreasury = hasRole('treasury');
  const isAdmin = hasRole('admin');
  
  // Permissions for specific actions
  const canCreateInvoice = isAssistant || isAdmin;
  const canValidateInvoice = isAccountant || isAdmin;
  const canApproveInvoice = isManager || isAdmin;
  const canCreatePayment = isTreasury || isAdmin;
  
  return {
    isAssistant,
    isAccountant,
    isManager,
    isTreasury,
    isAdmin,
    canCreateInvoice,
    canValidateInvoice,
    canApproveInvoice,
    canCreatePayment
  };
}
```

### Form Implementation with shadcn/ui

```tsx
// src/app/(protected)/invoices/new/page.tsx
'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { toast } from 'sonner';

// shadcn components
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

// Schema definition
const invoiceSchema = z.object({
  code_tiers: z.string().min(1, 'Supplier code is required'),
  currency: z.string().min(1, 'Currency is required'),
  // Additional fields...
});

export default function NewInvoicePage() {
  const form = useForm({
    resolver: zodResolver(invoiceSchema),
    defaultValues: {
      code_tiers: '',
      currency: '',
      // Default values...
    },
  });

  const onSubmit = async (data) => {
    try {
      // API call
      await createInvoice(data);
      toast.success('Invoice created successfully');
    } catch (error) {
      toast.error('Failed to create invoice');
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Create New Invoice</CardTitle>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <FormField
              control={form.control}
              name="code_tiers"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Supplier Code</FormLabel>
                  <FormControl>
                    <Input placeholder="Enter supplier code" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            
            <FormField
              control={form.control}
              name="currency"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Currency</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select currency" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="XOF">XOF - CFA Franc</SelectItem>
                      <SelectItem value="USD">USD - US Dollar</SelectItem>
                      <SelectItem value="EUR">EUR - Euro</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            
            {/* Additional form fields */}
            
            <Button type="submit" className="mt-4">Create Invoice</Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}
```

## Docker Configuration

The Docker setup will remain as planned, but we'll ensure Poetry is used in the backend Dockerfile:

```dockerfile
# backend/Dockerfile
FROM python:3.10-slim

WORKDIR /app

# Install Poetry
RUN pip install poetry && \
    poetry config virtualenvs.create false

# Copy Poetry configuration files
COPY pyproject.toml poetry.lock* /app/

# Install dependencies
RUN poetry install --no-dev

# Copy project files
COPY . /app/

# Run the application
CMD ["python", "manage.py", "runserver", "0.0.0.0:8000"]
```

## Testing Strategy

We'll maintain the testing strategy outlined previously, but ensure we're using pytest for backend testing and appropriate testing libraries for the frontend components.

## Multilingual Support

Multilingual support will be implemented using i18next on the frontend and Django's built-in translation system on the backend, as specified in the original plan.

---

This technical specification aligns with the requirements to use Poetry for package management, shadcn/ui for UI components, and Sonner for toast notifications.
