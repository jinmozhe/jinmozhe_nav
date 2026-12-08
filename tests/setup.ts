process.env.APP_ENV = "test";
process.env.APP_ORIGIN = "http://127.0.0.1:3000";
process.env.AUTH_SECRET = "test-secret-with-at-least-32-characters-for-vitest";
process.env.DATABASE_PATH = "./data/db/test-vitest.db";
process.env.UPLOADS_PATH = "./data/uploads";
process.env.X_SITES_FILE = "./data/x-sites.json";
process.env.LOG_LEVEL = "silent";
