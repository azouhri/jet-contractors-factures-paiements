import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

interface LoadingCardProps {
  rows?: number;
  header?: boolean;
  footer?: boolean;
  className?: string;
}

export function LoadingCard({
  rows = 3,
  header = true,
  footer = false,
  className,
}: LoadingCardProps) {
  return (
    <Card className={className}>
      {header && (
        <CardHeader className="gap-2">
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-4 w-1/2" />
        </CardHeader>
      )}
      <CardContent className="flex flex-col gap-4">
        {Array.from({ length: rows }).map((_, i) => (
          <Skeleton
            key={i}
            className="h-4 w-full"
          />
        ))}
      </CardContent>
      {footer && (
        <CardFooter>
          <Skeleton className="h-10 w-28" />
        </CardFooter>
      )}
    </Card>
  );
}

export function LoadingDashboardCards() {
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <LoadingCard
          key={i}
          rows={1}
        />
      ))}
    </div>
  );
}

export function LoadingTableCard() {
  return (
    <Card>
      <CardHeader>
        <Skeleton className="h-6 w-1/4" />
        <Skeleton className="h-4 w-1/3" />
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          <Skeleton className="h-8 w-full" />
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton
              key={i}
              className="h-12 w-full"
            />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
