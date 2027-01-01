import './ui/font.css'
import './ui/theme.css'
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { signInQuery } from './account/session'
import { Problem } from './api/client'
import { router } from './router'

// The feedback tool for the page. A build for the live site leaves this whole branch out.
const Feedback = import.meta.env.DEV
  ? lazy(() => import('agentation').then(({ Agentation }) => ({ default: Agentation })))
  : null

const queries: QueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // A clear 'no' of the server stays a 'no', so only other errors get a second try.
      retry: (count, error) => count < 2 && !(error instanceof Problem && error.status < 500),
    },
  },
  queryCache: new QueryCache({
    onError: (error) => {
      // The sign-in ended while the page was open. The gate of the page then asks for a new one.
      if (error instanceof Problem && error.status === 401) {
        queries.invalidateQueries({ queryKey: signInQuery.queryKey })
      }
    },
  }),
})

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
