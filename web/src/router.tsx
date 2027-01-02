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
import { keepCandidateToken, keptCandidateToken } from './hiring/candidate/token'
import { HomePage } from './home/HomePage'
import { Broken, Layout, NotFound } from './Layout'
import { PrivacyPage } from './legal/PrivacyPage'
import { TermsPage } from './legal/TermsPage'
import { StatusPage } from './status/StatusPage'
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
    validateSearch: (search): { error?: string | undefined; own_account?: string | undefined } => ({
      error: word(search.error),
      own_account: word(search.own_account),
    }),
  }),
  createRoute({ ...route, path: '/practise', component: PractisePage }),
  createRoute({
    ...route,
    path: '/setup',
    component: lazyRouteComponent(() => import('./student/setup/SetupPage'), 'SetupPage'),
  }),
  createRoute({
    ...route,
    path: '/interviews/$interview',
    component: lazyRouteComponent(() => import('./room/RoomPage'), 'RoomPage'),
  }),
  createRoute({ ...route, path: '/teams', component: TeamsPage }),
  createRoute({
    ...route,
    path: '/teams/$team',
    component: TeamPage,
    validateSearch: (search): { own_account?: string | undefined } => ({
      own_account: word(search.own_account),
    }),
  }),
  createRoute({
    ...route,
    path: '/teams/$team/openings',
    component: lazyRouteComponent(() => import('./hiring/OpeningsPage'), 'OpeningsPage'),
  }),
  createRoute({
    ...route,
    path: '/openings/$opening',
    component: lazyRouteComponent(() => import('./hiring/OpeningPage'), 'OpeningPage'),
  }),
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
  createRoute({
    ...route,
    path: '/i',
    component: lazyRouteComponent(
      () => import('./hiring/candidate/CandidatePage'),
      'CandidatePage',
    ),
    beforeLoad: ({ location }) => {
      if (!location.hash) return { token: keptCandidateToken() }
      keepCandidateToken(location.hash)
      throw redirect({ to: '/i', hash: '', replace: true })
    },
  }),
  createRoute({ ...route, path: '/status', component: StatusPage }),
  createRoute({ ...route, path: '/privacy', component: PrivacyPage }),
  createRoute({ ...route, path: '/terms', component: TermsPage }),
  createRoute({
    ...route,
    path: '/licences',
    component: lazyRouteComponent(() => import('./legal/LicencesPage'), 'LicencesPage'),
  }),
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
