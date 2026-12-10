/**
 * Owner commands from the project folder, same as over SSH:
 *   bun run resume links add "Company"
 *   bun run resume stats
 */
import { runOwnerCommand } from '../lib/resume/admin';

console.log(runOwnerCommand(process.argv.slice(2)).join('\n'));
