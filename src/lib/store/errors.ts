import type { FieldErrors } from '../schema.ts';

/** Base class: every error the store throws on purpose carries an HTTP status. */
export class StoreError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = new.target.name;
    this.status = status;
    this.code = code;
  }
}

export class NotFoundError extends StoreError {
  constructor(message = 'That post doesn’t exist') {
    super(message, 404, 'not-found');
  }
}

/** The file changed on disk since the editor loaded it. */
export class ConflictError extends StoreError {
  readonly currentVersion: string;
  constructor(currentVersion: string) {
    super('This post changed on disk', 409, 'conflict');
    this.currentVersion = currentVersion;
  }
}

export class SlugTakenError extends StoreError {
  constructor(slug: string) {
    super(`Another post already uses “${slug}”`, 409, 'slug-taken');
  }
}

export class ValidationError extends StoreError {
  readonly fieldErrors: FieldErrors;
  constructor(fieldErrors: FieldErrors) {
    super(Object.values(fieldErrors)[0] ?? 'Something isn’t valid', 422, 'invalid');
    this.fieldErrors = fieldErrors;
  }
}

/** A path tried to leave the content folder. */
export class UnsafePathError extends StoreError {
  constructor() {
    super('That path is outside the content folder', 400, 'unsafe-path');
  }
}

export class ImageError extends StoreError {
  constructor(message: string, status = 415, code = 'unsupported-image') {
    super(message, status, code);
  }
}
