/**
 * validators.js
 * Shared input validation and database error sanitization helpers.
 */

const VALID_SKILL_LEVELS = new Set(['beginner', 'intermediate', 'advanced']);

/**
 * Parse a route/query parameter as a strictly positive safe integer.
 * Returns null if invalid.
 */
const parsePositiveInt = (value) => {
  if (value === undefined || value === null) return null;
  const str = String(value).trim();
  if (!/^\d+$/.test(str)) return null;
  const num = Number(str);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
};

/**
 * Validate basic email syntax and Oracle column length (VARCHAR2(150)).
 */
const isValidEmail = (email) => {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  return trimmed.length > 0 && trimmed.length <= 150 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
};

/**
 * Validate POST /api/roadmap/interest payload against DB constraints.
 */
const validateRoadmapInput = (body = {}) => {
  const { interestName, skillLevel, targetWeeks, depthAnswers } = body;

  if (typeof interestName !== 'string' || !interestName.trim()) {
    return { valid: false, message: 'Interest name is required' };
  }
  const cleanName = interestName.trim();
  if (cleanName.length > 200) {
    return { valid: false, message: 'Interest name must be 200 characters or fewer' };
  }

  if (typeof skillLevel !== 'string' || !VALID_SKILL_LEVELS.has(skillLevel.trim().toLowerCase())) {
    return { valid: false, message: 'Skill level must be beginner, intermediate, or advanced' };
  }
  const cleanLevel = skillLevel.trim().toLowerCase();

  if (targetWeeks === undefined || targetWeeks === null || typeof targetWeeks === 'boolean' || String(targetWeeks).trim() === '') {
    return { valid: false, message: 'Target weeks must be an integer between 1 and 520' };
  }
  const parsedWeeks = Number(targetWeeks);
  if (!Number.isInteger(parsedWeeks) || parsedWeeks < 1 || parsedWeeks > 520) {
    return { valid: false, message: 'Target weeks must be an integer between 1 and 520' };
  }

  if (depthAnswers !== undefined && depthAnswers !== null) {
    if (typeof depthAnswers !== 'object' || Array.isArray(depthAnswers)) {
      return { valid: false, message: 'Depth answers must be an object' };
    }
  }

  return {
    valid: true,
    value: {
      interestName: cleanName,
      skillLevel: cleanLevel,
      targetWeeks: parsedWeeks,
      depthAnswers: depthAnswers || {},
    },
  };
};

/**
 * Prevent Oracle/PLSQL error codes or internal details from reaching API clients.
 */
const sanitizeClientMessage = (msg, fallback = 'Operation could not be completed') => {
  if (typeof msg !== 'string' || !msg.trim()) return fallback;
  if (/\b(?:ORA|PLS|NJS|DPI)-\d+\b/i.test(msg) || /^ERROR:/i.test(msg.trim())) {
    return fallback;
  }
  return msg;
};

module.exports = {
  parsePositiveInt,
  isValidEmail,
  validateRoadmapInput,
  sanitizeClientMessage,
};

