import cors from 'cors';
import express, { Express } from 'express';
import { AppConfig } from './config';
import { createDatabaseConnection, DatabaseConnection } from './infra/persistence/sqlite/sqlite-client';
import { errorHandler } from './middlewares/error-handler';
import { requestLogger } from './middlewares/request-logger';
import { AuthService } from './modules/auth/auth-service';
import { createRootRouter } from './routes';

export interface ApplicationContext {
  config: AppConfig;
  database: DatabaseConnection;
  authService: AuthService;
}

export const createApp = (config: AppConfig): Express => {
  const database = createDatabaseConnection(config.databasePath);
  const authService = new AuthService({
    secret: config.jwtSecret,
    expiresIn: config.jwtExpiresIn,
    users: config.allowedUsers,
  });
  const app = express();
  app.locals.database = database;
  app.locals.authService = authService;
  app.use(cors());
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(requestLogger);
  app.use(createRootRouter({ config, authService }));
  app.use((_req, res) => {
    res.status(404).json({ error: 'Route not found' });
  });
  app.use(errorHandler);

  return app;
};
