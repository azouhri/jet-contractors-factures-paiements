import { Button } from '@/components/ui/button';
import { RefreshCw } from 'lucide-react';
import React from 'react';

interface LoadingButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  isLoading?: boolean;
  loadingText?: string;
  variant?:
    | 'default'
    | 'destructive'
    | 'outline'
    | 'secondary'
    | 'ghost'
    | 'link';
  size?: 'default' | 'sm' | 'lg' | 'icon';
}

export function LoadingButton({
  children,
  isLoading = false,
  loadingText = 'Processing...',
  disabled,
  ...props
}: LoadingButtonProps) {
  // Extract loadingText from props to prevent it from being passed to the DOM element
  const { loadingText: _, ...buttonProps } = props as any;

  return (
    <Button
      disabled={isLoading || disabled}
      {...buttonProps}>
      {isLoading ? (
        <>
          <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
          {loadingText}
        </>
      ) : (
        children
      )}
    </Button>
  );
}
