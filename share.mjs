import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const port = Number(process.env.PORT) || 3000;
const local = `http://localhost:${port}`;
const answers = () => fetch(local).then(() => true, () => false);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

if (await answers()) {
  console.log(`\n  Something already runs on port ${port}. Stop "npm run dev" first (Ctrl+C), then try again.\n`);
  process.exit(1);
}

console.log('\n  Step 1 of 3: preparing the game\n');
if (!existsSync(new URL('./node_modules/ws', import.meta.url)) && spawnSync('npm install', { shell: true, stdio: 'inherit' }).status !== 0) process.exit(1);
if (spawnSync('npx next build', { shell: true, stdio: 'inherit' }).status !== 0) process.exit(1);

console.log('\n  Step 2 of 3: starting the server\n');
const server = spawn(process.execPath, ['server.mjs'], { stdio: 'inherit' });
let link = null;
const stop = (code = 0) => {
  server.kill();
  link?.kill();
  process.exit(code);
};
server.on('exit', () => stop(1));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop());
for (let i = 0; i < 120 && !(await answers()); i++) await wait(500);

console.log('\n  Step 3 of 3: making the link\n  Send your friends the link below that ends with trycloudflare.com.');
console.log('  It works until you close this window. Next time the link will be new.\n');
link = spawn(`npx --yes wrangler@4 tunnel quick-start ${local}`, { shell: true, stdio: 'inherit' });
link.on('exit', (code) => {
  if (code) console.log(`\n  The link could not be made. The game still runs on ${local}\n`);
});
