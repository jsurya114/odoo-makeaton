# Dharti Agri Rentals

The digital backbone of an agricultural equipment rental business, from the first farmer request to the final payment after harvest.

See the [ER diagram and data model](docs/data-model.md#entity-relationship-diagram) for the design and the [data dictionary](docs/data-dictionary.md) for every table and column.

## Tech stack

The web shell uses React 19, Vite, TypeScript, React Router, TanStack Query, Tailwind CSS 4, shared Zod schemas, react-hook-form and react-i18next. The full stack and implementation rules are in [engineering standards](docs/engineering-standards.md#1-stack).

## Getting started

Use Node.js 22.12 or later and npm. From the repository root, install dependencies:

```sh
npm install
```

Run repository checks:

```sh
npm run check
```

Start the API in one terminal after setting up `apps/api/.env` from
[`apps/api/.env.example`](apps/api/.env.example):

```bash
npm run dev --workspace @dharti/api
```

Start the web app in another terminal:

```bash
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` requests to the API at `http://localhost:4000`; the login screen uses `/api/auth/login` and `/api/auth/me`.

If the web app is served from another origin, set `WEB_ORIGIN` in `apps/api/.env` to that origin. The API sends CORS headers to that one origin only.

## Project structure

```text
apps/web/                 React shell and shared web components
apps/web/src/features/    Feature pages grouped by module
db/                       PostgreSQL migrations, seeds and checks
docs/                     Requirements, implementation plan and standards
packages/shared/          Shared validation, pagination and formatting
```

## Project documentation

- [Requirements](docs/requirements.md)
- [Implementation plan](docs/implementation-plan.md)
- [Engineering standards](docs/engineering-standards.md)
- [API reference](docs/api.md)
- [Data model](docs/data-model.md)
