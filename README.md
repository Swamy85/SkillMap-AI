# SkillMap-AI

SkillMap-AI is a React and Vite client with an Express API for resume and job skill analysis, account management, saved analyses, and learning roadmaps.

## Local development

Requirements: Node.js 20 or newer and a MongoDB database.

1. Copy `server/.env.example` to `server/.env` and set `MONGODB_URI`, `JWT_SECRET`, and an AI provider configuration.
2. Install and start the API:

   ```sh
   cd server
   npm ci
   npm run dev
   ```

3. Copy `client/.env.example` to `client/.env` and keep `VITE_API_BASE_URL=http://localhost:5000/api/v1`.
4. In another terminal, install and start the client:

   ```sh
   cd client
   npm ci
   npm run dev
   ```

The client runs at `http://localhost:5173`; the API health check is `http://localhost:5000/api/v1/health`.

## Deploy the API to Render

The root `render.yaml` defines the `skillmap-ai-api` web service. Connect this repository to Render and create the service from the Blueprint. Set these values when Render prompts for them:

- `MONGODB_URI`: a MongoDB Atlas connection string. Configure Atlas network access to accept connections from Render.
- `OPENROUTER_API_KEY`: an OpenRouter key. The blueprint uses the free model router by default.
- `CLIENT_URL`: the exact Vercel production origin, such as `https://your-project.vercel.app`.

Render generates `JWT_SECRET`. After deploy, check `https://<render-service>.onrender.com/api/v1/health`.

## Deploy the client to Vercel

Import the repository into Vercel and set the project root directory to `client`. Vercel detects Vite; the build command is `npm run build` and output directory is `dist`. Add this environment variable in the Vercel project settings:

```text
VITE_API_BASE_URL=https://<render-service>.onrender.com/api/v1
```

Deploy the client, then set Render's `CLIENT_URL` to the resulting Vercel origin and redeploy the Render service so CORS allows the client. Redeploy Vercel after changing its environment variables.

## Environment files

Keep `server/.env` and `client/.env` local. They are ignored by Git. The `.env.example` files contain placeholders and are safe to commit; never put server credentials in a `VITE_*` variable.
