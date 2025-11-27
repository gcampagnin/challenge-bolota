import { NextFunction, Request, Response } from 'express';

export const requestLogger = (req: Request, _res: Response, next: NextFunction) => {
  void _res;
  console.log('Incoming request', {
    method: req.method,
    path: req.path,
    timestamp: new Date().toISOString(),
  });
  next();
};
