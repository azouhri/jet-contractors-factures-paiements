'use client';

import * as React from 'react';
import { format } from 'date-fns';
import { Calendar as CalendarIcon } from 'lucide-react';

import { cn, dateFnsLocale } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

export interface DatePickerProps {
  value?: Date | null;
  onChange?: (date: Date | null) => void;
  // Support for the old API
  date?: Date | null;
  setDate?: (date: Date | null) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

export function DatePicker({
  value,
  onChange,
  // Handle old API
  date,
  setDate,
  placeholder = 'Select date',
  disabled = false,
  className,
}: DatePickerProps) {
  // Use the new or old API props
  const dateValue = value ?? date;

  const handleSelect = React.useCallback(
    (date: Date | undefined) => {
      // Call both handlers if provided, for backwards compatibility
      onChange?.(date || null);
      setDate?.(date || null);
    },
    [onChange, setDate]
  );

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant={'outline'}
          className={cn(
            'w-full justify-start text-left font-normal',
            !dateValue && 'text-muted-foreground',
            className
          )}
          disabled={disabled}>
          <CalendarIcon className="mr-2 h-4 w-4" />
          {dateValue ? format(dateValue, 'PPP', { locale: dateFnsLocale() }) : <span>{placeholder}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0">
        <Calendar
          mode="single"
          selected={dateValue || undefined}
          onSelect={handleSelect}
          initialFocus
        />
      </PopoverContent>
    </Popover>
  );
}
