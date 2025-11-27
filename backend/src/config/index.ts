import { loadAllowedUsers } from './auth-config';
import { loadEnv } from './env';
import { AuthUserRecord } from '../modules/auth/types';
import { StringValue } from 'ms';

export interface AppConfig {
  nodeEnv: string;
  port: number;
  jwtSecret: string;
  jwtExpiresIn: StringValue | number;
  databasePath: string;
  allowedUsers: AuthUserRecord[];
  inventoryCsvPath: string;
}

export const buildConfig = (): AppConfig => {
  const env = loadEnv();
  const allowedUsers = loadAllowedUsers(env.authUsersRaw);
  return {
    nodeEnv: env.nodeEnv,
    port: env.port,
    jwtSecret: env.jwtSecret,
    jwtExpiresIn: env.jwtExpiresIn,
    databasePath: env.databasePath,
    allowedUsers,
    inventoryCsvPath: env.inventoryCsvPath,
  };
};
