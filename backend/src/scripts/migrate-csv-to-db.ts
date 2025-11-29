import fs from 'fs';
import path from 'path';
import { parse } from 'csv-parse/sync';
import bcrypt from 'bcryptjs';
import { createDatabaseConnection, closeDatabaseConnection } from '../infra/persistence/sqlite/sqlite-client';
import { createProductRepository, ProductInput } from '../infra/persistence/sqlite/product-repository';
import { createUserRepository, UserInput } from '../infra/persistence/sqlite/user-repository';
import { csvRowSchema } from '../modules/integrations/inventory/types';

const BCRYPT_SALT_ROUNDS = 10;

interface MigrationOptions {
  csvPath: string;
  databasePath: string;
}

const defaultUsers: UserInput[] = [
  {
    username: 'vet@example.com',
    name: 'Veterinary User',
    passwordHash: bcrypt.hashSync('vet123', BCRYPT_SALT_ROUNDS),
    role: 'veterinary',
  },
  {
    username: 'internal@example.com',
    name: 'Internal User',
    passwordHash: bcrypt.hashSync('internal123', BCRYPT_SALT_ROUNDS),
    role: 'internal',
  },
];

const migrateProducts = async (options: MigrationOptions): Promise<void> => {
  const { csvPath, databasePath } = options;

  console.log('🚀 Starting migration...');
  console.log(`📁 CSV path: ${csvPath}`);
  console.log(`🗄️  Database path: ${databasePath}`);

  const db = createDatabaseConnection(databasePath);

  await new Promise((resolve) => setTimeout(resolve, 500));

  const productRepo = createProductRepository(db.instance);
  const userRepo = createUserRepository(db.instance);

  console.log('\n📦 Migrating products...');
  const absoluteCsvPath = path.resolve(process.cwd(), csvPath);

  if (!fs.existsSync(absoluteCsvPath)) {
    console.error(`❌ CSV file not found: ${absoluteCsvPath}`);
    await closeDatabaseConnection(db);
    process.exit(1);
  }

  const csvContent = fs.readFileSync(absoluteCsvPath, 'utf-8');
  const records = parse(csvContent, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });

  const products: ProductInput[] = [];

  for (const record of records) {
    const parsed = csvRowSchema.safeParse(record);

    if (!parsed.success) {
      console.warn(`⚠️  Failed to parse row:`, record);
      continue;
    }

    products.push({
      id: parsed.data.id,
      name: parsed.data.descricao,
      price: parsed.data.preco,
      stock: parsed.data.estoque,
    });
  }

  await productRepo.bulkUpsert(products);
  const productCount = await productRepo.count();
  console.log(`✅ Migrated ${productCount} products to database`);

  console.log('\n👤 Creating default users...');

  for (const user of defaultUsers) {
    const exists = await userRepo.exists(user.username);
    if (!exists) {
      await userRepo.create(user);
      console.log(`✅ Created user: ${user.username}`);
    } else {
      console.log(`ℹ️  User already exists: ${user.username}`);
    }
  }

  const userCount = await userRepo.count();
  console.log(`✅ Total users in database: ${userCount}`);

  await closeDatabaseConnection(db);

  console.log('\n🎉 Migration completed successfully!');
};

const csvPath = process.argv[2] || '../dados_produtos.csv';
const databasePath = process.argv[3] || 'data/app.db';

migrateProducts({ csvPath, databasePath }).catch((error) => {
  console.error('❌ Migration failed:', error);
  process.exit(1);
});
