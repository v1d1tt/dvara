import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  redirect,
} from '@tanstack/react-router'
import { SettingsPage } from './account/SettingsPage'
import { SignInPage } from './account/SignInPage'
import { ownPath } from './account/session'
import { WelcomePage } from './account/WelcomePage'
import { HomePage } from './home/HomePage'
import { Broken, Layout, NotFound } from './Layout'
import { PrivacyPage } from './legal/PrivacyPage'
import { TermsPage } from './legal/TermsPage'
import { PractisePage } from './student/PractisePage'
import { keepToken } from './teams/inviteToken'
import { JoinPage } from './teams/JoinPage'
import { TeamPage } from './teams/TeamPage'
import { TeamsPage } from './teams/TeamsPage'

const word = (value: unknown) => (typeof value === 'string' ? value : undefined)

const root = createRootRoute({ component: Layout, notFoundComponent: NotFound })
const route = { getParentRoute: () => root }

const routes = [
  createRoute({ ...route, path: '/', component: HomePage }),
  createRoute({
    ...route,
    path: '/sign-in',
    component: SignInPage,
    validateSearch: (search): { next?: string | undefined; error?: string | undefined } => ({
      next: ownPath(search.next),
      error: word(search.error),
    }),
  }),
  createRoute({
    ...route,
    path: '/welcome',
    component: WelcomePage,
    validateSearch: (search): { next?: string | undefined } => ({ next: ownPath(search.next) }),
  }),
  createRoute({
    ...route,
    path: '/settings',
    component: SettingsPage,
    validateSearch: (search): { error?: string | undefined } => ({ error: word(search.error) }),
  }),
  createRoute({ ...route, path: '/practise', component: PractisePage }),
  createRoute({
    ...route,
    path: '/interviews/$interview',
    component: lazyRouteComponent(() => import('./room/RoomPage'), 'RoomPage'),
  }),
  createRoute({ ...route, path: '/teams', component: TeamsPage }),
  createRoute({ ...route, path: '/teams/$team', component: TeamPage }),
  createRoute({
    ...route,
    path: '/join',
    component: JoinPage,
    beforeLoad: ({ location }) => {
      if (!location.hash) return
      keepToken(location.hash)
      throw redirect({ to: '/join', hash: '', replace: true })
    },
  }),
  createRoute({ ...route, path: '/privacy', component: PrivacyPage }),
  createRoute({ ...route, path: '/terms', component: TermsPage }),
] as const

export const router = createRouter({
  routeTree: root.addChildren(routes),
  defaultErrorComponent: Broken,
  scrollRestoration: true,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
