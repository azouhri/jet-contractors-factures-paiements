import React from 'react';

export interface LoadingIndicatorProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  color?: 'primary' | 'secondary' | 'white';
}

export const LoadingIndicator: React.FC<LoadingIndicatorProps> = ({
  className = '',
  size = 'md',
  color = 'primary',
}) => {
  // Size classes
  const sizeClasses = {
    sm: 'h-4 w-4',
    md: 'h-5 w-5',
    lg: 'h-6 w-6',
  }[size];

  // Color classes
  const colorClasses = {
    primary: 'text-primary',
    secondary: 'text-secondary',
    white: 'text-white',
  }[color];

  return (
    <div
      className={`inline-block animate-spin rounded-full border-2 border-solid border-current border-r-transparent ${sizeClasses} ${colorClasses} ${className}`}
      role="status">
      <span className="sr-only">Loading...</span>
    </div>
  );
};
