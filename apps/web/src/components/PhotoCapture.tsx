import { Camera, Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { uploadPhoto } from '../api.ts';

type Props = { label: string; hasPhoto: boolean; onUploaded: (id: number) => void };

/** A button that opens the camera or the photo library, and uploads what the user picks. */
export function PhotoCapture({ label, hasPhoto, onUploaded }: Props) {
  const [preview, setPreview] = useState<string>();
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  async function upload(file: File) {
    setIsUploading(true);
    setError(undefined);
    try {
      const photo = await shrink(file);
      onUploaded(await uploadPhoto(photo));
      setPreview(URL.createObjectURL(photo));
    } catch (error) {
      setError((error as Error).message);
    }
    setIsUploading(false);
  }

  const Icon = hasPhoto ? Check : Camera;
  return (
    <label className="photo" style={preview ? { backgroundImage: `url(${preview})` } : undefined}>
      <input
        type="file"
        accept="image/*"
        disabled={isUploading}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
          event.target.value = ''; // So the same file can be picked again after an error.
        }}
      />
      <span className={preview ? 'photo-text photo-text-over' : 'photo-text'}>
        <Icon size={20} aria-hidden />
        {label}
        {isUploading && <small>Uploading…</small>}
        {!isUploading && hasPhoto && <small>Added. Tap to replace.</small>}
        {error && (
          <small className="error" role="alert">
            {error}
          </small>
        )}
      </span>
    </label>
  );
}

const MAX_SIZE = 1600;

/** Phone photos are often over 5 MB. An ID is still readable at 1600 pixels, and uploads on 3G. */
async function shrink(file: File): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('This file is not a photo we can read.');
  });
  const scale = Math.min(1, MAX_SIZE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = image.width * scale;
  canvas.height = image.height * scale;
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not read this photo.'))),
      'image/jpeg',
      0.85,
    ),
  );
}
