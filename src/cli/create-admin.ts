import { main } from './createAdmin'

// `payload run` imports this file and exits with 0 as soon as the import settles,
// so the command's own exit code is set here, once `main` is done.
process.exit(await main(process.argv.slice(2)))
