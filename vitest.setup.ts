// Integration tests always run against the test database (see test.env).
import { config } from 'dotenv'

config({ path: 'test.env', override: true })
