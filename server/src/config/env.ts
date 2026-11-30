import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Load the .env file at the repository root, no matter which directory the
// server is started from (npm workspaces run scripts with cwd = server/).
// This module must be imported before any module that reads process.env.
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../../../.env') });
