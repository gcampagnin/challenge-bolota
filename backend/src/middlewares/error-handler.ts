import { NextFunction, Request, Response } from 'express';
import { HttpError } from '../errors/http-error';

export const errorHandler = (error: Error, req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof HttpError) {
    res.status(error.statusCode).json({
      error: error.message,
      details: error.details,
    });
    return;
  }
  console.error('Unhandled error', {
    path: req.path,
    method: req.method,
    message: error.message,
    stack: error.stack,
  });
  res.status(500).json({
    error: 'Internal server error',
    message: 'An unexpected error occurred',
  });
};
