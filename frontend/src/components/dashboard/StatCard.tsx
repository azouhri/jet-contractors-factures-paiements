'use client';

import React from 'react';
import Link from 'next/link';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowUpRight } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';

interface StatCardProps {
  title: string;
  value: string | number;
  description?: string;
  icon?: React.ReactNode;
  trend?: {
    value: number;
    label: string;
    positive?: boolean;
  };
  linkTo?: string;
  linkText?: string;
  isLoading?: boolean;
  variant?: 'default' | 'success' | 'warning' | 'danger';
  className?: string;
}

const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  description,
  icon,
  trend,
  linkTo,
  linkText,
  isLoading = false,
  variant = 'default',
  className,
}) => {
  if (isLoading) {
    return (
      <Card className={className}>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">{title}</CardTitle>
          {icon && <div className="h-4 w-4 text-muted-foreground">{icon}</div>}
        </CardHeader>
        <CardContent>
          <Skeleton className="h-8 w-24 mb-2" />
          {description && <Skeleton className="h-4 w-36" />}
        </CardContent>
        {linkTo && (
          <CardFooter className="p-2">
            <Skeleton className="h-8 w-full" />
          </CardFooter>
        )}
      </Card>
    );
  }

  // Determine text color based on variant
  const getVariantStyles = () => {
    switch (variant) {
      case 'success':
        return 'text-green-600';
      case 'warning':
        return 'text-amber-600';
      case 'danger':
        return 'text-red-600';
      default:
        return '';
    }
  };

  return (
    <Card className={className}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        {icon && (
          <div
            className={`h-4 w-4 ${
              variant !== 'default'
                ? getVariantStyles()
                : 'text-muted-foreground'
            }`}>
            {icon}
          </div>
        )}
      </CardHeader>
      <CardContent>
        <div className={`text-2xl font-bold ${getVariantStyles()}`}>
          {value}
        </div>
        <p className="text-xs text-muted-foreground">
          {description}
          {trend && (
            <span
              className={
                trend.positive ? 'text-green-600 ml-2' : 'text-red-600 ml-2'
              }>
              {trend.positive ? '↑' : '↓'} {trend.value}% {trend.label}
            </span>
          )}
        </p>
      </CardContent>
      {linkTo && (
        <CardFooter className="p-2">
          <Button
            variant="ghost"
            size="sm"
            className="w-full"
            asChild>
            <Link href={linkTo}>
              {linkText || 'View'} <ArrowUpRight className="h-4 w-4 ml-2" />
            </Link>
          </Button>
        </CardFooter>
      )}
    </Card>
  );
};

export default StatCard;
