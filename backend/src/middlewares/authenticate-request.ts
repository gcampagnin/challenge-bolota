import { NextFunction, Request, Response } from 'express';
import { AuthService } from '../modules/auth/auth-service';
import { HttpError } from '../errors/http-error';

const extractToken = (authorizationHeader?: string): string | null => {
  if (!authorizationHeader) {
    return null;
  }
  const isBearer = authorizationHeader.startsWith('Bearer ');
  if (!isBearer) {
    return null;
  }
  return authorizationHeader.replace('Bearer ', '').trim();
};

export const authenticateRequest = (authService: AuthService) => {
  return async (req: Request, _res: Response, next: NextFunction) => {
    void _res;
    const token = extractToken(req.headers.authorization);
    if (!token) {
      next(new HttpError(401, 'Authentication required'));
      return;
    }
    try {
      const user = await authService.validateToken(token);
      req.user = user;
      next();
    } catch (error) {
      next(error);
    }
  };
};
