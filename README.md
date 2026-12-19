# Dharti Agri Rentals

Rental management for agricultural equipment, built around a local PostgreSQL database. The application helps staff manage farmer requests, equipment bookings, field work, tool checkouts and billing. See [requirements](docs/requirements.md) and the [implementation plan](docs/implementation-plan.md) for the demo scope.

## Tech stack

The web shell uses React 19, Vite, TypeScript, React Router, TanStack Query, Tailwind CSS 4 and react-i18next. The full stack and implementation rules are in [engineering standards](docs/engineering-standards.md#1-stack).

## Getting started

1. Install Node.js 22 and npm.
2. Install workspace dependencies:

   ```sh
   npm install
   ```

3. Start the web application:

   ```sh
   npm run dev
   ```

4. Open `http://localhost:5173`. The login screen expects the API at the same origin under `/api`; the API skeleton is being built in its own task.

5. Check the web workspace:

   ```sh
   npm run check
   ```

## Project structure

```text
apps/web/                 React shell and shared web components
apps/web/src/features/    Feature pages grouped by module
db/                       PostgreSQL migrations, seeds and checks
docs/                     Requirements, implementation plan and standards
packages/shared/          Shared validation and formatting (added separately)
```

The API route contract is in [docs/api.md](docs/api.md). The database schema and hard rule checks are in `db/migrations/` and `db/checks/`.
