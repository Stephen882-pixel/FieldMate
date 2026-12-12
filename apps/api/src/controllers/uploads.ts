import type { Request, Response } from 'express';
import { Upload } from '../db/models.ts';
import { HttpError } from '../errors.ts';

// The upload middleware has already saved the file. This only records who owns it.
export async function create(req: Request, res: Response) {
  if (!req.file) throw new HttpError(400, 'Send a JPEG, PNG or WebP image in the "file" field');
  const { filename, mimetype, size } = req.file;
  const upload = await Upload.create({
    agentId: req.agentId,
    path: filename,
    mimeType: mimetype,
    size,
  });
  res.status(201).json({ id: upload.id });
}
