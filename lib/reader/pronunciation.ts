// Normalized English pronunciation helper.
// On Cloudflare Workers (no local filesystem), IPA lookups resolve directly via the online dictionary
// in lib/reader/translation.ts without bundling a 3 MB static text dictionary.
export function normalizePronunciationWord(value: string): string {
  const word = value.trim().normalize('NFC').replace(/’/g, "'").toLowerCase();
  return word.length <= 80 && /^[a-z]+(?:['-][a-z]+)*$/.test(word) ? word : '';
}

export async function bundledEnglishIPA(value: string): Promise<string> {
  normalizePronunciationWord(value);
  return '';
}
