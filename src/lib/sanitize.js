import { AppError } from './errors.js';
import { VALID_LANGUAGES, VALID_LEVELS, VALID_STYLES } from '../config/env.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function assertUuid(value, fieldName = 'id') {
  if (typeof value !== 'string' || !UUID_REGEX.test(value.trim())) {
    throw new AppError(400, 'INVALID_ID', `Invalid ${fieldName} format.`);
  }
  return value.trim();
}

export function sanitizeText(value, { fieldName = 'text', minLength = 1, maxLength = 2000, required = true } = {}) {
  if (value === undefined || value === null) {
    if (required) {
      throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} is required.`);
    }
    return '';
  }

  if (typeof value !== 'string') {
    throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} must be a string.`);
  }

  // Remove ASCII control characters except newlines and tabs
  const cleaned = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();

  if (required && cleaned.length < minLength) {
    throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} must be at least ${minLength} character(s).`);
  }

  if (cleaned.length > maxLength) {
    throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} must not exceed ${maxLength} characters.`);
  }

  return cleaned;
}

export function validateEmail(email) {
  const cleaned = sanitizeText(email, { fieldName: 'email', minLength: 5, maxLength: 254 }).toLowerCase();
  if (!EMAIL_REGEX.test(cleaned)) {
    throw new AppError(400, 'INVALID_EMAIL', 'Please enter a valid email address.');
  }
  return cleaned;
}

export function validateEnum(value, allowedSet, fieldName) {
  if (typeof value !== 'string' || !allowedSet.has(value)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Invalid ${fieldName}. Allowed values: ${Array.from(allowedSet).join(', ')}.`
    );
  }
  return value;
}

export function validateLearningLevel(level) {
  return validateEnum(level, VALID_LEVELS, 'learning_level');
}

export function validatePreferredLanguage(lang) {
  return validateEnum(lang, VALID_LANGUAGES, 'preferred_language');
}

export function validateExplanationStyle(style) {
  return validateEnum(style, VALID_STYLES, 'preferred_explanation_style');
}

/**
 * Wraps untrusted learner input in XML-like boundary tags and strips closing tags
 * so learner messages cannot break out of prompt delimiters or override system rules.
 */
export function fenceLearnerInput(rawText) {
  const safe = String(rawText ?? '')
    .replace(/<\/?learner_response>/gi, '[filtered_tag]')
    .replace(/<\/?system_instructions>/gi, '[filtered_tag]')
    .slice(0, 2000);
  return `<learner_response>\n${safe}\n</learner_response>`;
}
