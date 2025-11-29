import bcrypt from 'bcryptjs';
import jwt, { Secret, SignOptions } from 'jsonwebtoken';
import { StringValue } from 'ms';
import { HttpError } from '../../errors/http-error';
import { UserRepository } from '../../infra/persistence/sqlite/user-repository';
import { AuthCredentials, AuthToken, AuthTokenPayload, AuthenticatedUser, AuthUserRecord, UserRole } from './types';

const BCRYPT_SALT_ROUNDS = 10;

interface AuthServiceConfig {
  secret: Secret;
  expiresIn: StringValue | number;
  userRepository: UserRepository;
  users?: AuthUserRecord[];
}

export interface RegisterInput {
  username: string;
  password: string;
  name: string;
  role: UserRole;
}

export class AuthService {
  private readonly userRepository: UserRepository;
  private readonly legacyUsers: AuthUserRecord[];
  private readonly secret: Secret;
  private readonly expiresIn: StringValue | number;

  constructor(config: AuthServiceConfig) {
    this.userRepository = config.userRepository;
    this.legacyUsers = config.users ?? [];
    this.secret = config.secret;
    this.expiresIn = config.expiresIn;
  }

  public async authenticate(credentials: AuthCredentials): Promise<AuthToken> {
    const normalizedUsername = credentials.username.toLowerCase();

    let user = await this.userRepository.findByUsername(normalizedUsername);

    if (!user) {
      user = this.legacyUsers.find((candidate) => candidate.username === normalizedUsername) ?? null;
    }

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

  public async validateToken(token: string): Promise<AuthenticatedUser> {
    try {
      const decoded = jwt.verify(token, this.secret) as AuthTokenPayload;

      let user = await this.userRepository.findById(decoded.sub);

      if (!user) {
        user = this.legacyUsers.find((candidate) => candidate.id === decoded.sub) ?? null;
      }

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

  public async register(input: RegisterInput): Promise<AuthToken> {
    const normalizedUsername = input.username.toLowerCase();

    const existsInDb = await this.userRepository.exists(normalizedUsername);
    const existsInLegacy = this.legacyUsers.some((u) => u.username === normalizedUsername);

    if (existsInDb || existsInLegacy) {
      throw new HttpError(409, 'Username already exists');
    }

    if (input.password.length < 6) {
      throw new HttpError(400, 'Password must be at least 6 characters');
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS);

    const user = await this.userRepository.create({
      username: normalizedUsername,
      name: input.name,
      passwordHash,
      role: input.role,
    });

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

  private toAuthenticatedUser(user: AuthUserRecord): AuthenticatedUser {
    return {
      id: user.id,
      username: user.username,
      role: user.role,
      name: user.name,
    };
  }
}
