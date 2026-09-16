'use client';

import * as React from 'react';
import { SidebarNav } from '@/components/layout/sidebar-nav';
import { TopBar } from '@/components/layout/top-bar';
import { SidebarProvider, SidebarInset } from '@/components/ui/sidebar';

interface DashboardLayoutProps {
  children: React.ReactNode;
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
  return (
    <SidebarProvider defaultOpen={true}>
      <div className="flex min-h-screen flex-col w-full max-w-full">
        <TopBar />
        <div className="flex flex-1 w-full max-w-full">
          <SidebarNav />
          <SidebarInset className="flex-1 bg-background w-full max-w-full">
            <main className="w-full max-w-full p-4 md:p-6">{children}</main>
          </SidebarInset>
        </div>
      </div>
    </SidebarProvider>
  );
}
