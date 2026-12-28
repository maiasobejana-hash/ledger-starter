# Ledger • Your payday budget

Plan from payday to payday. Sort bills into account columns, check off payments, and see what remains after saving and investing. Use the same budget on your laptop and phone.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Alemorelli13/ledger-starter)

## Set up your own Ledger

1. Click **Deploy to Cloudflare** above. Sign in to your own Cloudflare and GitHub accounts. Create a fresh repository and Worker. Choose a private repository if available. Use a new Worker name if you already have one called ledger-starter.
2. For **LEDGER_KEY**, generate a unique random password of at least 32 characters in your password manager. Save it there. Enter it as a Worker secret. Keep this value out of GitHub. If the setup screen skips the key, open your Worker in Cloudflare, go to Settings → Variables and Secrets, add LEDGER_KEY as a Secret and deploy again.
3. Deploy and open the new workers.dev address Cloudflare gives you. Sign in with your key. Each deployment in its own account gets its own database.
4. Choose **Explore a sample budget** to try fictional figures. Changes in the demo disappear when you leave. Choose **Start budget** for your own figures. Enter your payday, income in euros and main account name. Rename or remove spare columns and add your bills. Savings and investment allocations start at zero.
5. On your phone, open the same address. In iPhone Safari, use Share → Add to Home Screen. Sign in on each device.

## Privacy and recovery

One deployment holds one shared budget. Anyone with its key can read and change the entire budget. Give friends this template link so they can create their own installation. Keep your key and budget exports private.

The app needs an internet connection. Wait for **Saved to cloud** before closing. A visible tab checks for updates about every 15 seconds. If two edits conflict, download your unsaved changes before reloading. Sessions last up to 30 days. Sign out on shared devices.

Cloudflare stores the latest 30 versions in a SQLite-backed Durable Object. The server can read these records. There is no end-to-end encryption. Use Settings → Download backup regularly and keep the JSON file in private storage. Use Settings → Automatic backup history to review a prior version, or Restore Ledger 2.0 backup to replace your current budget from a file.

## For developers

Use Node.js 22 or later. Run `npm ci`, then `npm run build`. For local testing, copy `.dev.vars.example` to `.dev.vars`, supply a fresh test key and run `npm run dev`. Never reuse a production key for testing. Run `npx wrangler deploy --dry-run` to inspect the package.

The checked-in app assets enable deployment without a separate build step. After editing src, rebuild and commit the regenerated files in app. The budget model is in app/model.js. The server and authentication live in cloud/worker.mjs. The storage binding and migrations are in wrangler.jsonc. The shadcn/ui license is in src/ui/LICENSE.md.
