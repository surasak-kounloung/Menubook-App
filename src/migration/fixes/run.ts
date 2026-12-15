import { main } from './cli'

// `payload run` imports this file and exits with 0 as soon as it settles, so the exit code is set here, once `main` is done.
process.exit(await main(process.argv.slice(2)))
