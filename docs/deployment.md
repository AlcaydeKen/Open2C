# Open2C Deployment

Open2C is a static single-page app with hash routes. Deep links such as `/#/curves` and `/#/profiles` work without server rewrites. All three targets serve the strict CSP header listed in `docs/security-review.md`.

Build output goes to `dist/`. Run `npm run build` to build and run the CSP check. Run `npm run preview` to serve the build with the same CSP headers locally.

No target needs secrets, environment files, or server-side code.

## GitHub Pages

The workflow `.github/workflows/deploy.yml` runs on pushes to `main` or by manual dispatch. It runs lint, typecheck, unit tests, E2E tests, and the build, then deploys `dist/` with `actions/deploy-pages`.

1. In GitHub, open **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Push to `main`, or run **Deploy to GitHub Pages** from the Actions tab.

Base path:

- For a project site (`https://<user>.github.io/<repo>/`), the workflow sets `VITE_BASE=/<repo>/`.
- For a user or organization site (`https://<user>.github.io/`), the workflow sets `VITE_BASE=/`.
- To build a custom base locally:

  ```bash
  VITE_BASE=/Open2C/ npm run build
  npm run preview
  ```

`vite.config.ts` reads `base: process.env.VITE_BASE ?? '/'`. The favicon link is relative, so it follows the base path.

## Vercel

1. Import the repository in Vercel.
2. Use the defaults from `vercel.json`:
   - Build command: `npm run build`
   - Output directory: `dist`
   - Framework: Vite
3. No environment variables are needed for the root path. Leave the base path at `/`.

`vercel.json` adds `Content-Security-Policy`, `X-Content-Type-Options`, and `Referrer-Policy` for all routes.

## Cloudflare Pages

1. Create a Pages project and connect the repository.
2. Set:
   - Build command: `npm run build`
   - Build output directory: `dist`
3. No environment variables are needed. Leave the base path at `/`.

`public/_headers` is copied to `dist/_headers` by Vite. Cloudflare Pages applies `Content-Security-Policy`, `X-Content-Type-Options`, and `Referrer-Policy` to every path.

## Local checks before deploy

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
npm run preview   # open http://localhost:4173 and check the console for CSP errors
```
