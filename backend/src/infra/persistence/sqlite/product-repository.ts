import sqlite3 from 'sqlite3';
import { InventoryProduct } from '../../../modules/integrations/inventory/types';

export interface ProductInput {
  id: string;
  name: string;
  price: number;
  stock: number;
}

export interface ProductRepository {
  findById(id: string): Promise<InventoryProduct | null>;
  findByName(name: string): Promise<InventoryProduct | null>;
  findAll(): Promise<InventoryProduct[]>;
  findSimilar(name: string): Promise<InventoryProduct[]>;
  create(product: ProductInput): Promise<InventoryProduct>;
  upsert(product: ProductInput): Promise<InventoryProduct>;
  count(): Promise<number>;
  bulkUpsert(products: ProductInput[]): Promise<void>;
}

interface ProductRow {
  id: string;
  name: string;
  price: number;
  stock: number;
  created_at: string;
  updated_at: string;
}

const mapRowToProduct = (row: ProductRow): InventoryProduct => ({
  productId: row.id,
  name: row.name,
  price: row.price,
  stock: row.stock,
});

export const createProductRepository = (db: sqlite3.Database): ProductRepository => {
  const findById = (id: string): Promise<InventoryProduct | null> => {
    return new Promise((resolve, reject) => {
      db.get<ProductRow>(
        'SELECT * FROM products WHERE id = ?',
        [id],
        (error, row) => {
          if (error) {
            reject(error);
            return;
          }
          resolve(row ? mapRowToProduct(row) : null);
        }
      );
    });
  };

  const findByName = (name: string): Promise<InventoryProduct | null> => {
    return new Promise((resolve, reject) => {
      const normalizedName = name.toLowerCase().trim();
      db.get<ProductRow>(
        `SELECT * FROM products
         WHERE LOWER(name) LIKE ?
         ORDER BY
           CASE
             WHEN LOWER(name) = ? THEN 1
             WHEN LOWER(name) LIKE ? THEN 2
             ELSE 3
           END
         LIMIT 1`,
        [`%${normalizedName}%`, normalizedName, `${normalizedName}%`],
        (error, row) => {
          if (error) {
            reject(error);
            return;
          }
          resolve(row ? mapRowToProduct(row) : null);
        }
      );
    });
  };

  const findAll = (): Promise<InventoryProduct[]> => {
    return new Promise((resolve, reject) => {
      db.all<ProductRow>(
        'SELECT * FROM products ORDER BY name',
        [],
        (error, rows) => {
          if (error) {
            reject(error);
            return;
          }
          resolve(rows.map(mapRowToProduct));
        }
      );
    });
  };

  const findSimilar = (name: string): Promise<InventoryProduct[]> => {
    return new Promise((resolve, reject) => {
      const normalizedName = name.toLowerCase().trim();
      db.all<ProductRow>(
        `SELECT * FROM products
         WHERE LOWER(name) LIKE ?
         ORDER BY
           CASE
             WHEN LOWER(name) = ? THEN 1
             WHEN LOWER(name) LIKE ? THEN 2
             ELSE 3
           END,
           stock DESC
         LIMIT 10`,
        [`%${normalizedName}%`, normalizedName, `${normalizedName}%`],
        (error, rows) => {
          if (error) {
            reject(error);
            return;
          }
          resolve(rows.map(mapRowToProduct));
        }
      );
    });
  };

  const create = (product: ProductInput): Promise<InventoryProduct> => {
    return new Promise((resolve, reject) => {
      const now = new Date().toISOString();

      db.run(
        `INSERT INTO products (id, name, price, stock, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [product.id, product.name, product.price, product.stock, now, now],
        function (error) {
          if (error) {
            reject(error);
            return;
          }
          resolve({
            productId: product.id,
            name: product.name,
            price: product.price,
            stock: product.stock,
          });
        }
      );
    });
  };

  const upsert = (product: ProductInput): Promise<InventoryProduct> => {
    return new Promise((resolve, reject) => {
      const now = new Date().toISOString();

      db.run(
        `INSERT INTO products (id, name, price, stock, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           price = excluded.price,
           stock = excluded.stock,
           updated_at = excluded.updated_at`,
        [product.id, product.name, product.price, product.stock, now, now],
        function (error) {
          if (error) {
            reject(error);
            return;
          }
          resolve({
            productId: product.id,
            name: product.name,
            price: product.price,
            stock: product.stock,
          });
        }
      );
    });
  };

  const count = (): Promise<number> => {
    return new Promise((resolve, reject) => {
      db.get<{ count: number }>(
        'SELECT COUNT(*) as count FROM products',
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

  const bulkUpsert = (products: ProductInput[]): Promise<void> => {
    return new Promise((resolve, reject) => {
      const now = new Date().toISOString();

      db.serialize(() => {
        db.run('BEGIN TRANSACTION');

        const stmt = db.prepare(
          `INSERT INTO products (id, name, price, stock, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             price = excluded.price,
             stock = excluded.stock,
             updated_at = excluded.updated_at`
        );

        for (const product of products) {
          stmt.run([product.id, product.name, product.price, product.stock, now, now]);
        }

        stmt.finalize((error) => {
          if (error) {
            db.run('ROLLBACK');
            reject(error);
            return;
          }

          db.run('COMMIT', (commitError) => {
            if (commitError) {
              reject(commitError);
              return;
            }
            resolve();
          });
        });
      });
    });
  };

  return {
    findById,
    findByName,
    findAll,
    findSimilar,
    create,
    upsert,
    count,
    bulkUpsert,
  };
};
