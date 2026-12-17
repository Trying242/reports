# Group Reports

Group Reports is a simple place for people to send the total hours they worked in a month to their group leader. There is no daily clock-in. A member enters one number, optional notes, and submits.

Sign-in is the account that opens the app (Grok Build for the published app). Email verification and password recovery belong to that account. The app stores names, groups, roles, and hours in its own Postgres database and enforces access with row-level security.

## Roles

- **Member** joins a group with an invitation code, submits monthly hours, edits them until they are approved, and sees a yearly total.
- **Group leader** sees who has and has not submitted, approves reports, asks for a correction, enters hours for someone, sends reminders, and exports the group.
- **Administrator** is the first person who opens a new copy of the app. Administrators manage people, groups, codes, roles, deadlines, and organization-wide reports. Every change to hours, roles, groups, and settings is written to an audit log.

A member only sees their own reports, plus the name of their group leader. A group leader only sees their own group. Only an administrator can grant administrator or group leader access.

## Local development

```bash
npm install
npm run seed
npm run dev
```

Open http://127.0.0.1:3000. The local viewer is a simulated account (`dev@example.com`), not a real sign-in. `npm run seed` loads two sample groups:

| Group | Code | Leader |
| --- | --- | --- |
| North Team | `NORTH234` | Maria Lopez |
| South Team | `SOUTH234` | Diego Vega |

Sample people cannot sign in. They exist so the dashboards, reminders, and exports have something to show. The seed is for local development only. A published app starts empty, and the first signed-in person becomes the administrator.

Stop the dev server before running `npm run seed` again. Local data lives in `.pglite/`, which is not committed. Delete that folder if you need a clean database.

```bash
npm test
npm run typecheck
```

## Monthly hours

The form asks for the month, the total hours, and optional notes. Decimals such as `10.5` are allowed. `0` is allowed. The same person cannot submit twice for the same month. Until a report is approved, they can change it. After approval, a leader or administrator can correct it, and the audit log keeps the previous value.

The reporting month defaults to the previous calendar month on or before the deadline day, and to the current month after that. The deadline and reminder days are in Settings. Reminders are created in the app during that window for people who have not submitted. Email delivery is not connected.

## Publishing

This app is meant to be published as a **private** or **team** app so only signed-in people can open it. Choose that when you confirm publishing. Do not publish it as public: the hours belong to the organization.

The host provides:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres for the running app |
| `DATABASE_URL_UNPOOLED` | Direct connection used by migrations |
| `CURSOR_APP_ID` | Checks the signed-in viewer |
| `CURSOR_APP_IDENTITY_ISSUER` | Checks the signed-in viewer |

Do not put those values in a file. Local development leaves them unset and uses the built-in database. `npm run build` applies new SQL files in `migrations/` after the Next.js build. Migrations only add tables, columns, and indexes.

## Phone

The app is a progressive web app. On iPhone, use Safari’s Share menu and tap Add to Home Screen. On Android, use the browser menu and tap Install app.

## Languages

English and Spanish are available from the EN / ES control. Light and dark appearance are next to it.

## Project map

- `migrations/` database schema, triggers, and row-level policies
- `src/server/` database access, permissions, actions, and exports
- `src/app/` pages for members, group leaders, and administrators
- `src/lib/i18n.ts` English and Spanish copy
