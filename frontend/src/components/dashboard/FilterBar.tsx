'use client';

import React from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { DateRange } from 'react-day-picker';
import { DatePickerWithRange } from '../../components/ui/date-picker-range';
import { useTranslation } from 'react-i18next';
import { RotateCcw } from 'lucide-react';

interface FilterOption {
  value: string;
  label: string;
}

interface FilterBarProps {
  timePeriodOptions: FilterOption[];
  timePeriod: string;
  onTimePeriodChange: (value: string) => void;
  currencyOptions?: FilterOption[];
  currency?: string;
  onCurrencyChange?: (value: string) => void;
  statusOptions?: FilterOption[];
  status?: string;
  onStatusChange?: (value: string) => void;
  supplierOptions?: FilterOption[];
  supplier?: string;
  onSupplierChange?: (value: string) => void;
  dateRange?: DateRange;
  onDateRangeChange?: (range: DateRange | undefined) => void;
  onResetFilters: () => void;
  showDatePicker?: boolean;
}

const FilterBar: React.FC<FilterBarProps> = ({
  timePeriodOptions,
  timePeriod,
  onTimePeriodChange,
  currencyOptions,
  currency,
  onCurrencyChange,
  statusOptions,
  status,
  onStatusChange,
  supplierOptions,
  supplier,
  onSupplierChange,
  dateRange,
  onDateRangeChange,
  onResetFilters,
  showDatePicker = false,
}) => {
  const { t } = useTranslation('insights');

  return (
    <div className="flex flex-wrap items-center gap-4 mb-6 p-4 bg-muted/30 rounded-lg">
      <div className="flex flex-col">
        <span className="text-sm mb-1 text-muted-foreground">
          {t('filters.time_period')}
        </span>
        <Select
          value={timePeriod}
          onValueChange={onTimePeriodChange}>
          <SelectTrigger className="w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {timePeriodOptions.map((option) => (
              <SelectItem
                key={option.value}
                value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {showDatePicker && onDateRangeChange && (
        <div className="flex flex-col">
          <span className="text-sm mb-1 text-muted-foreground">Date Range</span>
          <DatePickerWithRange
            date={dateRange}
            onDateChange={onDateRangeChange}
          />
        </div>
      )}

      {currencyOptions && onCurrencyChange && (
        <div className="flex flex-col">
          <span className="text-sm mb-1 text-muted-foreground">
            {t('filters.currency')}
          </span>
          <Select
            value={currency}
            onValueChange={onCurrencyChange}>
            <SelectTrigger className="w-[150px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {currencyOptions.map((option) => (
                <SelectItem
                  key={option.value}
                  value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {statusOptions && onStatusChange && (
        <div className="flex flex-col">
          <span className="text-sm mb-1 text-muted-foreground">
            {t('filters.status')}
          </span>
          <Select
            value={status}
            onValueChange={onStatusChange}>
            <SelectTrigger className="w-[180px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {statusOptions.map((option) => (
                <SelectItem
                  key={option.value}
                  value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {supplierOptions && onSupplierChange && (
        <div className="flex flex-col">
          <span className="text-sm mb-1 text-muted-foreground">
            {t('filters.supplier')}
          </span>
          <Select
            value={supplier}
            onValueChange={onSupplierChange}>
            <SelectTrigger className="w-[200px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {supplierOptions.map((option) => (
                <SelectItem
                  key={option.value}
                  value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="flex flex-col ml-auto justify-end h-[68px]">
        <Button
          variant="outline"
          onClick={onResetFilters}
          className="mt-auto">
          <RotateCcw className="h-4 w-4 mr-2" />
          Reset
        </Button>
      </div>
    </div>
  );
};

export default FilterBar;
