export type UserRole = 'veterinary' | 'internal';

export interface AuthUserRecord {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  passwordHash: string;
}

export interface AuthCredentials {
  username: string;
  password: string;
}

export interface AuthenticatedUser {
  id: string;
  username: string;
  name: string;
  role: UserRole;
}

export interface AuthToken {
  token: string;
  user: AuthenticatedUser;
}

export interface AuthTokenPayload {
  sub: string;
  role: UserRole;
  username: string;
  name: string;
}
