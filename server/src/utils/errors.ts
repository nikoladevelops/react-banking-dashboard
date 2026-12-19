import type { ErrorKey } from "../constants/errorKeys.js";

export interface ErrorDetail {
  path: string;
  errorKey: string;
}

export class AppError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly errorKey: ErrorKey,
    public readonly details?: ErrorDetail[],
  ) {
    super(message);
    this.name = this.constructor.name;
  }
}

export class BadRequestError extends AppError {
  constructor(message: string, errorKey: ErrorKey, details?: ErrorDetail[]) {
    super(message, 400, errorKey, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message: string, errorKey: ErrorKey) {
    super(message, 401, errorKey);
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string, errorKey: ErrorKey) {
    super(message, 403, errorKey);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string, errorKey: ErrorKey) {
    super(message, 404, errorKey);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, errorKey: ErrorKey) {
    super(message, 409, errorKey);
  }
}

export class UnprocessableError extends AppError {
  constructor(message: string, errorKey: ErrorKey) {
    super(message, 422, errorKey);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message: string, errorKey: ErrorKey) {
    super(message, 429, errorKey);
  }
}

/** Temporary: the request changed nothing and can be retried as is. */
export class ServiceUnavailableError extends AppError {
  constructor(message: string, errorKey: ErrorKey) {
    super(message, 503, errorKey);
  }
}
