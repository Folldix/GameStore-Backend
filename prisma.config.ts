// prisma.config.ts
import * as dotenv from 'dotenv';
import { defineConfig } from '@prisma/config';

// 1. ЗАВАНТАЖИТИ .ENV ПЕРЕД УСІМ ІНШИМ
// Вкажіть правильний шлях до .env ВІДНОСНО ЦЬОГО ФАЙЛУ
dotenv.config({ path: '../.env' }); // Або просто dotenv.config() якщо .env в корені

// 2. Функція для отримання змінної (вже завантаженої)
function env(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

// 3. Решта конфігурації
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  engine: "classic",
  datasource: {
    url: env("DATABASE_URL"), 
  },
});