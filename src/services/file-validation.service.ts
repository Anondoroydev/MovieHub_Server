import { open, readFile } from 'node:fs/promises';
import { ApiError } from '../utils/ApiError.ts';

export const verifyMediaFileSignature = async (path: string, claimedType: string): Promise<void> => {
  const file = await open(path, 'r');
  const header = Buffer.alloc(64);
  let bytesRead: number;
  try {
    ({ bytesRead } = await file.read(header, 0, header.length, 0));
  } finally {
    await file.close();
  }
  const sample = header.subarray(0, bytesRead);
  const signatureMatches = claimedType === 'image/jpeg'
    ? sample[0] === 0xff && sample[1] === 0xd8 && sample[2] === 0xff
    : claimedType === 'image/png'
      ? sample.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      : claimedType === 'image/webp'
        ? sample.toString('ascii', 0, 4) === 'RIFF' && sample.toString('ascii', 8, 12) === 'WEBP'
        : claimedType === 'video/webm'
          ? sample.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) && sample.includes(Buffer.from('webm'))
          : claimedType === 'video/quicktime'
            ? sample.toString('ascii', 4, 8) === 'ftyp' && sample.toString('ascii', 8, 12) === 'qt  '
            : claimedType === 'video/mp4'
            ? sample.toString('ascii', 4, 8) === 'ftyp'
              && ['isom', 'iso2', 'mp41', 'mp42', 'avc1', 'M4V ', 'dash', '3gp4', '3gp5'].includes(sample.toString('ascii', 8, 12))
              : false;
  if (!signatureMatches) {
    throw new ApiError(400, 'The uploaded file content does not match its declared media type.', 'media_signature_mismatch');
  }
};

export const readValidatedSubtitle = async (path: string, format: 'vtt' | 'srt'): Promise<string> => {
  const buffer = await readFile(path);
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^\uFEFF/, '');
  } catch {
    throw new ApiError(400, 'Subtitle files must use UTF-8 text encoding.', 'invalid_subtitle_encoding');
  }
  const valid = format === 'vtt'
    ? /^WEBVTT(?:\s|$)/.test(text.trimStart())
    : /\d{2}:\d{2}:\d{2}[,.]\d{3}\s+-->\s+\d{2}:\d{2}:\d{2}[,.]\d{3}/.test(text);
  if (!valid) throw new ApiError(400, 'Subtitle file does not match the selected format.', 'invalid_subtitle_file');
  return text;
};
