# SkillMap-AI Client

React + Vite frontend for SkillMap-AI.

## Local development

```bash
cd client
npm install
copy .env.example .env   # sets VITE_API_BASE_URL=http://localhost:5000/api/v1
npm run dev
```

The API server must be running (default `http://localhost:5000`).

## Environment

| Variable | Purpose |
| --- | --- |
| `VITE_API_BASE_URL` | Server API base URL including `/api/v1`. Baked in at build time, so rebuild after changing it. |

Never put server secrets (`OPENROUTER_API_KEY`, `JWT_SECRET`, `MONGODB_URI`) in
`VITE_*` variables; they are visible to every browser.

## Free static deployment

Deploy this `client` directory to Cloudflare Pages, Vercel, or Netlify:

- Install command: `npm ci`
- Build command: `npm run build`
- Output directory: `dist`
- Environment variable: `VITE_API_BASE_URL=https://<your-api-host>/api/v1`

SPA fallback files are included: `public/_redirects` (Cloudflare Pages and
Netlify) and `vercel.json` (Vercel). They serve `index.html` for client routes
such as `/home`, `/analyze`, and `/history`.

After deploying, set the API server's `CLIENT_URL` to this site's exact origin
(for example `https://skillmap-ai.pages.dev`) so CORS allows requests.

See `../server/README.md` for the full free deployment guide with Render,
MongoDB Atlas, and OpenRouter.
