import * as migration_20261206_202722_initial from './20261206_202722_initial';
import * as migration_20261208_124750_drop_site_settings_favicon from './20261208_124750_drop_site_settings_favicon';
import * as migration_20261209_062105_media_date_folders from './20261209_062105_media_date_folders';
import * as migration_20261216_065840_review_show_in from './20261216_065840_review_show_in';

export const migrations = [
  {
    up: migration_20261206_202722_initial.up,
    down: migration_20261206_202722_initial.down,
    name: '20261206_202722_initial',
  },
  {
    up: migration_20261208_124750_drop_site_settings_favicon.up,
    down: migration_20261208_124750_drop_site_settings_favicon.down,
    name: '20261208_124750_drop_site_settings_favicon',
  },
  {
    up: migration_20261209_062105_media_date_folders.up,
    down: migration_20261209_062105_media_date_folders.down,
    name: '20261209_062105_media_date_folders',
  },
  {
    up: migration_20261216_065840_review_show_in.up,
    down: migration_20261216_065840_review_show_in.down,
    name: '20261216_065840_review_show_in'
  },
];
