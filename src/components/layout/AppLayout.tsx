'use client';

import React, { useState, useEffect } from 'react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { DataService } from '@/lib/storage';
import { CompanySettings } from '@/types/database';

export const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [company, setCompany] = useState<CompanySettings>({
    id: '',
    company_name: 'Bharat Industrial Corp',
    state: 'Maharashtra',
    gstin: '27AAACB2234M1Z2'
  });

  useEffect(() => {
    DataService.getCompanySettings().then(setCompany);
  }, []);

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 font-sans">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      
      <div className="flex flex-col flex-1 min-w-0">
        <Header 
          onMenuToggle={() => setSidebarOpen(!sidebarOpen)} 
          company={company}
        />
        
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
