import { main } from './mediaDateFolders'

// `payload run` exits with 0 as soon as the script settles, so the exit code is set here, once `main` is done.
process.exit(await main(process.argv.slice(2)))
