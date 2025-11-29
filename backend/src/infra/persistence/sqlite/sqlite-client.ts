import fs from 'fs';
import path from 'path';
import sqlite3 from 'sqlite3';

export interface DatabaseConnection {
  instance: sqlite3.Database;
}

const ensureDirectory = (databasePath: string) => {
  const directory = path.dirname(databasePath);
  if (databasePath === ':memory:') {
    return;
  }
  fs.mkdirSync(directory, { recursive: true });
};

const setupSchema = (database: sqlite3.Database) => {
  const statements = [
    `CREATE TABLE IF NOT EXISTS webhook_logs (
      id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      status TEXT NOT NULL,
      duration_ms INTEGER NOT NULL,
      payload_hash TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS availability_audits (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      stock INTEGER NOT NULL,
      price REAL NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      price REAL NOT NULL,
      stock INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('veterinary', 'internal')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE INDEX IF NOT EXISTS idx_users_username ON users(username)`,
    `CREATE INDEX IF NOT EXISTS idx_products_name ON products(name)`,
  ];
  statements.forEach((statement) => {
    database.run(statement, (error) => {
      if (error) {
        console.error('Failed to initialize database schema', {
          error: error.message,
        });
      }
    });
  });
};

export const createDatabaseConnection = (databasePath: string): DatabaseConnection => {
  ensureDirectory(databasePath);
  const instance = new sqlite3.Database(databasePath);
  instance.serialize(() => {
    instance.run('PRAGMA foreign_keys = ON');
    setupSchema(instance);
  });
  return { instance };
};

export const closeDatabaseConnection = (connection: DatabaseConnection): Promise<void> => {
  return new Promise((resolve, reject) => {
    connection.instance.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
};
