import sqlite3 from 'sqlite3';
import crypto from 'crypto';
import { AuthUserRecord, UserRole } from '../../../modules/auth/types';

export interface UserInput {
  username: string;
  name: string;
  passwordHash: string;
  role: UserRole;
}

export interface UserRepository {
  findByUsername(username: string): Promise<AuthUserRecord | null>;
  findById(id: string): Promise<AuthUserRecord | null>;
  findAll(): Promise<AuthUserRecord[]>;
  create(user: UserInput): Promise<AuthUserRecord>;
  exists(username: string): Promise<boolean>;
  count(): Promise<number>;
}

interface UserRow {
  id: string;
  username: string;
  name: string;
  password_hash: string;
  role: string;
  created_at: string;
  updated_at: string;
}

const mapRowToUser = (row: UserRow): AuthUserRecord => ({
  id: row.id,
  username: row.username,
  name: row.name,
  passwordHash: row.password_hash,
  role: row.role as UserRole,
});

export const createUserRepository = (db: sqlite3.Database): UserRepository => {
  const findByUsername = (username: string): Promise<AuthUserRecord | null> => {
    return new Promise((resolve, reject) => {
      db.get<UserRow>(
        'SELECT * FROM users WHERE username = ? COLLATE NOCASE',
        [username.toLowerCase()],
        (error, row) => {
          if (error) {
            reject(error);
            return;
          }
          resolve(row ? mapRowToUser(row) : null);
        }
      );
    });
  };

  const findById = (id: string): Promise<AuthUserRecord | null> => {
    return new Promise((resolve, reject) => {
      db.get<UserRow>(
        'SELECT * FROM users WHERE id = ?',
        [id],
        (error, row) => {
          if (error) {
            reject(error);
            return;
          }
          resolve(row ? mapRowToUser(row) : null);
        }
      );
    });
  };

  const findAll = (): Promise<AuthUserRecord[]> => {
    return new Promise((resolve, reject) => {
      db.all<UserRow>(
        'SELECT * FROM users ORDER BY created_at DESC',
        [],
        (error, rows) => {
          if (error) {
            reject(error);
            return;
          }
          resolve(rows.map(mapRowToUser));
        }
      );
    });
  };

  const create = (user: UserInput): Promise<AuthUserRecord> => {
    return new Promise((resolve, reject) => {
      const id = crypto.randomUUID();
      const now = new Date().toISOString();

      db.run(
        `INSERT INTO users (id, username, name, password_hash, role, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, user.username.toLowerCase(), user.name, user.passwordHash, user.role, now, now],
        function (error) {
          if (error) {
            reject(error);
            return;
          }
          resolve({
            id,
            username: user.username.toLowerCase(),
            name: user.name,
            passwordHash: user.passwordHash,
            role: user.role,
          });
        }
      );
    });
  };

  const exists = (username: string): Promise<boolean> => {
    return new Promise((resolve, reject) => {
      db.get<{ count: number }>(
        'SELECT COUNT(*) as count FROM users WHERE username = ? COLLATE NOCASE',
        [username.toLowerCase()],
        (error, row) => {
          if (error) {
            reject(error);
            return;
          }
          resolve(row ? row.count > 0 : false);
        }
      );
    });
  };

  const count = (): Promise<number> => {
    return new Promise((resolve, reject) => {
      db.get<{ count: number }>(
        'SELECT COUNT(*) as count FROM users',
        [],
        (error, row) => {
          if (error) {
            reject(error);
            return;
          }
          resolve(row?.count ?? 0);
        }
      );
    });
  };

  return {
    findByUsername,
    findById,
    findAll,
    create,
    exists,
    count,
  };
};
