import { I18nProvider } from '@heroui/react'
import { NuqsAdapter } from 'nuqs/adapters/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* The page is English only, whatever the browser's language: numbers and units too. */}
    <I18nProvider locale="en-GB">
      <NuqsAdapter>
        <App />
      </NuqsAdapter>
    </I18nProvider>
  </StrictMode>,
)
