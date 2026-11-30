import { AppError } from './errorHandler.js';

/**
 * Translates Db2 for i SQL errors returned through Mapepire into friendly,
 * operational errors with an appropriate HTTP status. Unrecognised errors are
 * passed through unchanged (and reported as 500 by the error handler).
 */
const RULES: Array<{ pattern: RegExp; status: number; message: string }> = [
  { pattern: /SQL0803|SQLSTATE[=: ]*23505|duplicate key/i, status: 409, message: 'A record with this key already exists.' },
  { pattern: /SQL0532|SQLSTATE[=: ]*23504/i, status: 409, message: 'This record cannot be deleted because other records refer to it. Delete or reassign the related records first.' },
  { pattern: /SQL0530|SQLSTATE[=: ]*23503/i, status: 400, message: 'A referenced record does not exist. Check the values selected for the related fields.' },
  { pattern: /SQL0531/i, status: 409, message: 'This key cannot be changed because other records refer to it.' },
  { pattern: /SQL0545|SQLSTATE[=: ]*23513|check constraint/i, status: 400, message: 'A value breaks a database rule (for example a negative price or quantity).' },
  { pattern: /SQL0407|SQLSTATE[=: ]*23502/i, status: 400, message: 'A required value is missing.' },
  { pattern: /SQL0404|SQL0302|SQLSTATE[=: ]*22001/i, status: 400, message: 'A value is too long for its field.' },
  { pattern: /SQL0181|SQL0180|SQLSTATE[=: ]*22007|SQLSTATE[=: ]*22008/i, status: 400, message: 'A date value is not valid.' },
  { pattern: /SQL0551|SQL0552|SQLSTATE[=: ]*42501|not authorized/i, status: 403, message: 'Your IBM i user profile is not authorised to perform this operation.' },
  { pattern: /SQL0913|SQLSTATE[=: ]*57033/i, status: 409, message: 'The record is locked by another job. Try again in a moment.' },
  { pattern: /SQL0204|SQLSTATE[=: ]*42704/i, status: 500, message: 'A NORTHWIND table was not found. Check IBMI_LIBRARY in the server configuration.' },
];

export function translateDbError(error: unknown): unknown {
  if (!(error instanceof Error)) return error;
  const text = `${error.message} ${(error as { sqlstate?: string }).sqlstate ?? ''}`;
  for (const rule of RULES) {
    if (rule.pattern.test(text)) {
      const appError: AppError = new Error(rule.message);
      appError.statusCode = rule.status;
      appError.isOperational = true;
      appError.stack = error.stack;
      console.error('Db2 error:', error.message);
      return appError;
    }
  }
  return error;
}

export function httpError(status: number, message: string): AppError {
  const err: AppError = new Error(message);
  err.statusCode = status;
  err.isOperational = true;
  return err;
}
