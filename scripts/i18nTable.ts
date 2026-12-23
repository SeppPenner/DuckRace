/** The README section with every text of the game, built from `src/i18n/strings.ts`. */
export const TEXTS_START = '<!-- texts:start -->';
export const TEXTS_END = '<!-- texts:end -->';

type Strings = Readonly<Record<string, { readonly de: string; readonly en: string }>>;

function cell(text: string): string {
  return text.replace(/\|/g, '\\|');
}

/** A Markdown table with one row per text: key, German, English. */
export function textsTable(strings: Strings): string {
  const rows = Object.entries(strings).map(([key, text]) => `| \`${key}\` | ${cell(text.de)} | ${cell(text.en)} |`);
  return ['| Key | Deutsch | English |', '| --- | --- | --- |', ...rows].join('\n');
}

/** Puts the table between the markers of the README and keeps everything else. Expects LF line endings. */
export function withTexts(readme: string, strings: Strings): string {
  const start = readme.indexOf(TEXTS_START);
  const end = readme.indexOf(TEXTS_END);
  if (start < 0 || end < start) {
    throw new Error(`The README needs the markers ${TEXTS_START} and ${TEXTS_END}`);
  }
  return `${readme.slice(0, start + TEXTS_START.length)}\n${textsTable(strings)}\n${readme.slice(end)}`;
}
