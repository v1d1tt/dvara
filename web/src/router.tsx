import { createRootRoute, createRoute, createRouter } from '@tanstack/react-router'
import { HomePage } from './home/HomePage'
import { Layout, NotFound } from './Layout'

const root = createRootRoute({ component: Layout, notFoundComponent: NotFound })
const home = createRoute({ getParentRoute: () => root, path: '/', component: HomePage })

export const router = createRouter({ routeTree: root.addChildren([home]) })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
