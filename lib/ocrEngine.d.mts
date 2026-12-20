export function terminateEngine(): Promise<void>;
export function extractPdfText(buf: Buffer): Promise<{ text: string; pages: number; processedPages: number }>;
export function ocrBuffer(
  buf: Buffer,
  mimeType: string
): Promise<{
  extraction: Record<string, unknown> & { docTypeGuess?: string | null };
  pages: number;
  confidence: number;
  text: string;
}>;
