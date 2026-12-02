/**
 * rateLimiter.js
 * Lightweight in-memory fixed-window rate limiter for auth endpoints.
 * Suitable for single-instance deployments (student project).
 * Not distributed-safe; intended for local/dev and single-server use.
 *
 * Counters are separated per IP + route so that login and registration
 * have independent limits. Expired entries are swept periodically via a
 * request counter (no timers, does not keep the event loop alive).
 */

const WINDOW_MS = 60 * 1000;   // 1 minute
const MAX_REQUESTS = 10;       // 10 attempts per minute per IP+route
const CLEANUP_INTERVAL = 100;  // sweep expired entries every N requests

const hits = new Map(); // key => { count, resetAt }
let requestCount = 0;

const sweepExpired = () => {
  const now = Date.now();
  for (const [key, entry] of hits) {
    if (now >= entry.resetAt) {
      hits.delete(key);
    }
  }
};

const rateLimiter = (req, res, next) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const route = req.path || req.url || 'unknown';
  const key = `${ip}:${route}`;
  const now = Date.now();

  let entry = hits.get(key);
  if (!entry || now >= entry.resetAt) {
    entry = { count: 0, resetAt: now + WINDOW_MS };
    hits.set(key, entry);
  }

  entry.count += 1;

  // Lightweight periodic cleanup — no timers, no event-loop keep-alive.
  requestCount += 1;
  if (requestCount % CLEANUP_INTERVAL === 0) {
    sweepExpired();
  }

  if (entry.count > MAX_REQUESTS) {
    return res.status(429).json({
      success: false,
      message: 'Too many requests. Please try again later.',
    });
  }

  next();
};

// Exposed for testing
rateLimiter.reset = () => {
  hits.clear();
  requestCount = 0;
};
rateLimiter.sweepExpired = sweepExpired;
rateLimiter.size = () => hits.size;

module.exports = rateLimiter;