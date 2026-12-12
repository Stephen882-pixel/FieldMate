import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import multer from 'multer';
import { config } from '../config.ts';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

mkdirSync(config.UPLOAD_DIR, { recursive: true });

export const uploadImage = multer({
  storage: multer.diskStorage({
    destination: config.UPLOAD_DIR,
    filename: (_req, _file, done) => done(null, randomUUID()),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, done) => done(null, IMAGE_TYPES.includes(file.mimetype)),
}).single('file');
