import { AuthenticatedUser } from '../modules/auth/types';
import { AuthService } from '../modules/auth/auth-service';
import { DatabaseConnection } from '../infra/persistence/sqlite/sqlite-client';

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }

    interface Locals {
      database?: DatabaseConnection;
      authService?: AuthService;
    }
  }
}

export {};
