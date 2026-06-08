# Private Deployment + iPhone PWA

Goal: access the portfolio dashboard from an iPhone anywhere without exposing it publicly.

## Recommended First Path: Tailscale

1. Install Tailscale on the Mac/server that runs this project.
2. Install Tailscale on your iPhone.
3. Log both devices into the same Tailscale account.
4. Run the app on the Mac/server:

   ```bash
   uv run python -m uvicorn api.main:app --host 0.0.0.0 --port 8000
   ```

5. In Tailscale, find the Mac/server private IP or MagicDNS name.
6. On iPhone Safari, open:

   ```text
   http://<tailscale-device-name>:8000/app/
   ```

7. Tap Share -> Add to Home Screen.

This is private because only devices in your Tailscale network can reach it.

## Production-Style Path

Use this when you want a proper domain and HTTPS:

1. Put the app on a VPS or home server.
2. Run it behind Caddy or Nginx.
3. Add HTTPS.
4. Add authentication before exposing it publicly.
5. Install the PWA from Safari.

## Demo-Only Render Deploy

Use this when you want to publish the mock/demo page only and keep the real IBKR-backed app private.

1. In Render, create a new **Static Site** from this repo.
2. Set the **Root Directory** to `packages/web`.
3. Set the **Build Command** to:

   ```bash
   sh build_site.sh
   ```

4. Set the **Publish Directory** to:

   ```text
   packages/web/dist
   ```

5. Set the environment variable:

   ```text
   DEPLOY_DEMO_ONLY=true
   ```

6. Deploy the site. The published `index.html` will be the demo page only.

The build script also rewrites the manifest and PWA asset paths so the demo can stand alone at the site root.
The demo frontend now unregisters any existing service worker and clears browser caches on load, so it behaves like a fresh static demo rather than a cached app shell.

## Minimum Security Before Public Internet

- HTTPS
- Authentication
- No IBKR tokens in logs
- Regular backups of `data/finance.db`
- Firewall allowing only needed ports
- Prefer read-only mode unless trading is explicitly enabled later

## Files Added For PWA

- `packages/web/manifest.webmanifest`
- `packages/web/service-worker.js`
- `packages/web/pwa.js`
- `packages/web/icon.svg`

## Still Needed From You

- Decide Tailscale/private VPN vs public domain.
- Tell me the machine where this should run permanently.
- If using a public domain, provide the domain name and hosting target.
