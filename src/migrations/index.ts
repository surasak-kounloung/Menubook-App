import * as migration_20261206_202722_initial from './20261206_202722_initial';

export const migrations = [
  {
    up: migration_20261206_202722_initial.up,
    down: migration_20261206_202722_initial.down,
    name: '20261206_202722_initial'
  },
];
