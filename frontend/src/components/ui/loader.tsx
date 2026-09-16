import { cn } from '@/lib/utils';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';

const loaderVariants = cva('animate-spin text-primary', {
  variants: {
    size: {
      default: 'h-8 w-8',
      sm: 'h-4 w-4',
      lg: 'h-12 w-12',
      xl: 'h-16 w-16',
    },
  },
  defaultVariants: {
    size: 'default',
  },
});

export interface LoaderProps extends VariantProps<typeof loaderVariants> {
  className?: string;
  fullPage?: boolean;
}

export function Loader({ size, className, fullPage }: LoaderProps) {
  const loader = (
    <Loader2 className={cn(loaderVariants({ size }), className)} />
  );

  if (fullPage) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background/80 backdrop-blur-sm z-50">
        <div className="flex flex-col items-center gap-2">
          {loader}
          <p className="text-sm text-muted-foreground animate-pulse">
            Loading...
          </p>
        </div>
      </div>
    );
  }

  return loader;
}

export function PageLoader() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[200px] w-full">
      <Loader size="lg" />
      <p className="mt-4 text-sm text-muted-foreground animate-pulse">
        Loading...
      </p>
    </div>
  );
}

export function TableLoader() {
  return (
    <div className="flex justify-center py-8 w-full">
      <Loader className="text-muted-foreground" />
    </div>
  );
}
