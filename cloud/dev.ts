// Local only; Wrangler keeps its own database inside cloud/.wrangler.
import { spawnSync } from 'node:child_process';
const run = (args: string[], cwd = import.meta.dirname) => { const r = spawnSync(process.execPath, args, { cwd, stdio:'inherit', env: { ...process.env, WRANGLER_SEND_METRICS:'false' } }); if (r.status !== 0) process.exit(r.status ?? 1); };
run(['prepare.ts']);
run(['../tools/build.ts']);
run(['node_modules/wrangler/bin/wrangler.js','dev','--port',process.env.CLOUD_PORT ?? '8791','--ip','127.0.0.1','--var','LOCAL:true']);
