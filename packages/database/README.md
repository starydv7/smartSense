# @smartsense/database

Offline-first SQLite data engine for SmartSense applications. It manages the connection,
versioned migrations, transactions, typed repositories, autosave, and JSON export/import.
It contains no application tables; applications add their own through migrations.

Depends on `@smartsense/core` and `@smartsense/types`. On devices it uses `expo-sqlite`
through the separate `@smartsense/database/expo` entry point.

## Usage

```ts
import {
  createDatabase,
  createRepository,
  defineEntity,
  type Migration,
} from '@smartsense/database';
import { openExpoDatabase } from '@smartsense/database/expo';

const migrations: Migration[] = [
  {
    version: 1,
    name: 'create items',
    up: (tx) => tx.exec('CREATE TABLE items (id TEXT PRIMARY KEY NOT NULL, label TEXT NOT NULL)'),
  },
];

const database = createDatabase({ name: 'app.db', openConnection: openExpoDatabase, migrations });
const opened = await database.open(); // Result: check opened.ok

interface Item {
  readonly id: string;
  readonly label: string;
}
const items = defineEntity<Item>({
  table: 'items',
  fields: { id: { type: 'text' }, label: { type: 'text' } },
});

const repo = createRepository(database, items);
const item = await repo.create({ label: 'First' });
const page = await repo.page({ where: { label: { like: 'F%' } }, pageSize: 20 });

await database.transaction(async (tx) => {
  const txItems = createRepository(tx, items);
  await txItems.update(item.id, { label: 'Renamed' });
  // Throwing here rolls back everything in this callback.
});
```

## API summary

| Area          | Exports                                                                                                                                                           |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lifecycle     | `createDatabase` → `open()` (returns `Result`), `status`, `getInfo()`, `close()`                                                                                  |
| Queries       | `run`, `all`, `first`, `exec`, `runBatch` on the database or a transaction's `tx`. Always pass values as parameters.                                              |
| Transactions  | `database.transaction(work)`: commits on success, rolls back on any throw. Not nestable; use `tx` inside the callback.                                            |
| Migrations    | `Migration { version, name, up(tx) }`, applied in order during `open()`, each in its own transaction, recorded in `_smartsense_migrations`.                       |
| Repositories  | `defineEntity`, `createRepository` → `create`, `findById`, `list`, `count`, `page`, `update`, `delete`. Filters: equality, `null`, `eq/ne/gt/gte/lt/lte/in/like`. |
| Autosave      | `createAutosave({ save, delayMs })` → `update`, `flush`, `cancel`, `dispose`, `getState`, `subscribe`.                                                            |
| Export/import | `exportEntities(db, schemas)`, `importEntities(db, schemas, jsonOrObject, { onConflict })`. Imports are validated fully, then applied in one transaction.         |
| Errors        | `DatabaseError` (`code: 'DATABASE'`) with `kind`, `constraint` and `issues`. Messages never contain SQL, SQLite messages or stored values.                        |

## Reliability rules

- Every operation on one `Database` is serialized, so a transaction never interleaves with other queries.
- Foreign keys are enforced (`PRAGMA foreign_keys = ON`) and the journal uses WAL.
- A failed migration is rolled back and later migrations do not run. Data is never deleted
  automatically, and a database created by a newer app version is refused, not modified.
- `open()` never throws. After a failure the file is left as it was and `open()` can be retried.
- There is no automatic reset. Deleting a database is a deliberate, separate action
  (`deleteDatabaseAsync` from `expo-sqlite`) and is not exposed by this package.

## Security limitations

- **Not encrypted at rest.** The database file is plain SQLite in the app's private storage.
  Other apps cannot read it on a non-rooted device, but anyone with root access, a device
  backup, or a debuggable build can. Encryption at rest is planned for production readiness.
- Do not store passwords, tokens or other credentials in ordinary tables. Use the platform's
  secure storage for secrets.
- Values are always bound as parameters. Table and column names come from definitions and are
  validated; never build identifiers from user input.
- The engine logs lifecycle events and error kinds only, never SQL parameters or record values.
- Exports contain plain JSON of the selected tables. Treat exported files as sensitive.

## Testing

Tests run the engine against a real SQLite database: Node's built-in `node:sqlite`, through the
same driver interface the Expo adapter implements (`testing/nodeSqlite.ts`). Node prints an
`ExperimentalWarning` for `node:sqlite`; it is expected. The Expo adapter itself is native and is
verified only by a mapping test; it still needs on-device verification.
