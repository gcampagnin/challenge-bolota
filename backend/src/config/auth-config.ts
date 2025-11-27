import bcrypt from 'bcryptjs';
import { AuthUserRecord, UserRole } from '../modules/auth/types';

const BCRYPT_SALT_ROUNDS = 10;

interface PlainUserConfig {
  id: string;
  username: string;
  password: string;
  role: UserRole;
  name: string;
}

const defaultUsers: PlainUserConfig[] = [
  {
    id: 'vet-1',
    username: 'vet@example.com',
    password: 'vet123',
    role: 'veterinary',
    name: 'Veterinary User',
  },
  {
    id: 'internal-1',
    username: 'internal@example.com',
    password: 'internal123',
    role: 'internal',
    name: 'Internal User',
  },
];

const hashUsers = (users: PlainUserConfig[]): AuthUserRecord[] => {
  return users.map((user) => ({
    id: user.id,
    username: user.username.toLowerCase(),
    name: user.name,
    role: user.role,
    passwordHash: bcrypt.hashSync(user.password, BCRYPT_SALT_ROUNDS),
  }));
};

const parseUsersFromJson = (raw?: string): PlainUserConfig[] | undefined => {
  if (!raw) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(raw) as PlainUserConfig[];
    const isValid = parsed.every((user) => user.id && user.username && user.password && user.role && user.name);
    if (!isValid) {
      console.error('Invalid AUTH_USERS payload. Falling back to defaults.');
      return undefined;
    }
    return parsed;
  } catch (error) {
    console.error('Failed to parse AUTH_USERS. Falling back to defaults.', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return undefined;
  }
};

export const loadAllowedUsers = (rawUsers?: string): AuthUserRecord[] => {
  const parsedUsers = parseUsersFromJson(rawUsers);
  if (!parsedUsers) {
    return hashUsers(defaultUsers);
  }
  return hashUsers(parsedUsers);
};
