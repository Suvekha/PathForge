import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

// framer-motion runs fine in jsdom, but canvas-confetti needs a canvas.
// Stub it so components that call celebrate() do not crash.
vi.mock('canvas-confetti', () => ({
  default: vi.fn(),
}));

// Clean up the DOM between tests.
afterEach(() => {
  cleanup();
  localStorage.clear();
});