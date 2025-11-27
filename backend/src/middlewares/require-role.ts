import { NextFunction, Request, Response } from 'express';
import { UserRole } from '../modules/auth/types';
import { HttpError } from '../errors/http-error';

export const requireRole = (...allowedRoles: UserRole[]) => {
  return (req: Request, _res: Response, next: NextFunction) => {
    void _res;

    if (!req.user) {
      next(new HttpError(401, 'Authentication required'));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      console.log('Access denied: insufficient role', {
        userId: req.user.id,
        userRole: req.user.role,
        requiredRoles: allowedRoles,
        path: req.path,
      });
      next(new HttpError(403, 'Access denied: insufficient permissions'));
      return;
    }

    next();
  };
};
