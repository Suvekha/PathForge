/**
 * cors.js
 * Centralized CORS configuration.
 *
 * CLIENT_URL must match the exact origin the frontend is served from
 * (Vite dev server: http://localhost:3000). If it does not match, the
 * browser blocks cross-origin API responses and the UI surfaces a generic
 * "Something went wrong" message (the axios error has no `err.response`).
 */

const cors = require('cors');

const DEFAULT_CLIENT_URL = 'http://localhost:5173';

const clientUrl = process.env.CLIENT_URL || DEFAULT_CLIENT_URL;

const corsOptions = {
  origin:      clientUrl,
  credentials: true,
};

module.exports = { cors, corsOptions, clientUrl, DEFAULT_CLIENT_URL };