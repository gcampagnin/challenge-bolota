import bcrypt from 'bcryptjs';
import jwt, { Secret, SignOptions } from 'jsonwebtoken';
import { StringValue } from 'ms';
import { HttpError } from '../../errors/http-error';
import { AuthCredentials, AuthToken, AuthTokenPayload, AuthenticatedUser, AuthUserRecord } from './types';

interface AuthServiceConfig {
  secret: Secret;
  expiresIn: StringValue | number;
  users: AuthUserRecord[];
}

export class AuthService {
  private readonly users: AuthUserRecord[];
  private readonly secret: Secret;
  private readonly expiresIn: StringValue | number;

  constructor(config: AuthServiceConfig) {
    this.users = config.users;
    this.secret = config.secret;
    this.expiresIn = config.expiresIn;
  }

  public async authenticate(credentials: AuthCredentials): Promise<AuthToken> {
    const normalizedUsername = credentials.username.toLowerCase();
    const user = this.users.find((candidate) => candidate.username === normalizedUsername);
    if (!user) {
      throw new HttpError(401, 'Invalid credentials');
    }
    const isValidPassword = await bcrypt.compare(credentials.password, user.passwordHash);
    if (!isValidPassword) {
      throw new HttpError(401, 'Invalid credentials');
    }
    const payload: AuthTokenPayload = {
      sub: user.id,
      role: user.role,
      username: user.username,
      name: user.name,
    };
    const options: SignOptions = { expiresIn: this.expiresIn };
    const token = jwt.sign(payload, this.secret, options);
    return {
      token,
      user: this.toAuthenticatedUser(user),
    };
  }

  public validateToken(token: string): AuthenticatedUser {
    try {
      const decoded = jwt.verify(token, this.secret) as AuthTokenPayload;
      const user = this.users.find((candidate) => candidate.id === decoded.sub);
      if (!user) {
        throw new HttpError(401, 'Invalid token');
      }
      return this.toAuthenticatedUser(user);
    } catch (error) {
      if (error instanceof HttpError) {
        throw error;
      }
      throw new HttpError(401, 'Invalid token');
    }
  }

  private toAuthenticatedUser(user: AuthUserRecord): AuthenticatedUser {
    return {
      id: user.id,
      username: user.username,
      role: user.role,
      name: user.name,
    };
  }
}
