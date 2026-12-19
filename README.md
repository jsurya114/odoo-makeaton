# Dharti Agri Rentals

The digital backbone of an agricultural equipment rental business, from the first farmer request to the final payment after harvest.

See the [ER diagram and data model](docs/data-model.md#entity-relationship-diagram) for the design and the [data dictionary](docs/data-dictionary.md) for every table and column.

## Getting started

Use Node.js 22.12 or later and npm. From the repository root:

```bash
npm ci
```

Before running checks, follow [Database setup and commands](db/README.md) to
configure local PostgreSQL and reset the development database.

```bash
npm run check
```

The API and web application setup instructions will be added as their respective slices are implemented.

## Project documentation

- [Requirements](docs/requirements.md)
- [Implementation plan](docs/implementation-plan.md)
- [Engineering standards](docs/engineering-standards.md)
- [API reference](docs/api.md)
