/**
 * Vercel Serverless Function Entrypoint
 *
 * Serves all `/api/*` and `/.well-known/http-message-signatures-directory` requests
 * on Vercel Functions (Node.js / Fluid Compute) while `dist/` serves the Vite SPA.
 */

import { createApiApp } from '../server/app.js';

const app = createApiApp();

export default app;
