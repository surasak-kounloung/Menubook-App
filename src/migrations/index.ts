import * as migration_20261206_202722_initial from './20261206_202722_initial';
import * as migration_20261208_124750_drop_site_settings_favicon from './20261208_124750_drop_site_settings_favicon';

export const migrations = [
  {
    up: migration_20261206_202722_initial.up,
    down: migration_20261206_202722_initial.down,
    name: '20261206_202722_initial',
  },
  {
    up: migration_20261208_124750_drop_site_settings_favicon.up,
    down: migration_20261208_124750_drop_site_settings_favicon.down,
    name: '20261208_124750_drop_site_settings_favicon'
  },
];
