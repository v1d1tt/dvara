# 0009. Own sessions for people, a link for candidates

- Status: accepted
- Date: 2026-12-25

## Context

Students and team members need an account. Candidates must not need one. The data of a team must never reach another team.

## Decision

**People** sign in with GitHub or Google. `django-allauth` runs in headless mode: our page is the only page. The session is a cookie from our own server.

- The sign-in starts with a normal form that goes to `/_allauth/browser/v1/auth/provider/redirect`. The provider sends the person back to `/accounts/github/login/callback/` or `/accounts/google/login/callback/`. We read these paths from the installed package.
- There are no passwords. `SOCIALACCOUNT_ONLY` is on.
- If the email already belongs to an account from the other provider, the page says so. The person signs in the first way and connects the second one in the settings. Accounts are never joined by themselves.
- Tokens of GitHub and Google are not saved. We need only the name and the email.

**Candidates** open an invite link. The link holds 256 random bits, and the database holds only their hash. The server then sets its own candidate cookie, which works for exactly one interview. The same link works again until the end date, also on another device. The newest device wins. A visitor who tries one question gets the same kind of cookie, without a link.

**Rights** are checked in one place. Each route names who can call it. A route without a rule is closed. Each query for a record starts from the caller ('interviews of this person', 'openings of this team'), so a foreign ID gives 404.

## Rules for the code

1. Session cookies: `__Host-` prefix, `Secure`, `HttpOnly`, `SameSite=Lax`. Each write needs the CSRF header. The page must read the CSRF cookie, so this one has no `HttpOnly`.
2. The policy header needs `form-action 'self' https://github.com https://accounts.google.com`. Chrome checks this rule also for the redirect after the form.
3. A test sign-in exists only on a computer and in CI. On Vercel the server has no route for it, also not on a preview, and no setting can switch it on. A test loads the live settings and proves it.
4. A new session ID after each sign-in. 'Sign out everywhere' ends all sessions of a person.

## Options considered

- Clerk or Supabase Auth: fast to start, but another company holds the users, and we learn nothing.
- Email with a code: needs an email service. The plan has no emails.
- Own sign-in code from zero: more risk without a gain. The package is old, maintained and tested.

## Consequences

- Deleting an account deletes the practice data at once. An owner must first hand over or delete the team.
- The owner of this project must make two sign-in apps, one at GitHub and one at Google.
