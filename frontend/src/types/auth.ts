export type UserRole = 'veterinary' | 'internal';

export interface AuthCredentials {
  username: string;
  password: string;
}

export interface RegisterInput {
  username: string;
  password: string;
  name: string;
  role: UserRole;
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

export interface AuthState {
  user: AuthenticatedUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}
