import './ui/font.css'
import './ui/theme.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { router } from './router'

// The feedback tool for the page. A build for the live site leaves this whole branch out.
const Feedback = import.meta.env.DEV
  ? lazy(() => import('agentation').then(({ Agentation }) => ({ default: Agentation })))
  : null

const queries = new QueryClient({ defaultOptions: { queries: { retry: 2 } } })

const place = document.getElementById('root')
if (!place) throw new Error('index.html has no #root')

createRoot(place).render(
  <StrictMode>
    <QueryClientProvider client={queries}>
      <RouterProvider router={router} />
    </QueryClientProvider>
    {Feedback && (
      <Suspense>
        <Feedback />
      </Suspense>
    )}
  </StrictMode>,
)
