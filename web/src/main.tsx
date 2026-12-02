import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { noteVisit } from './attribution';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import './index.css';

noteVisit();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TooltipProvider>
      <App />
      <Toaster position="bottom-right" />
    </TooltipProvider>
  </StrictMode>,
);
