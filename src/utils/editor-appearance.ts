export const editorFonts = ["sans", "serif", "mono"] as const;
export type EditorFont = (typeof editorFonts)[number];

export const editorWidths = ["comfortable", "full"] as const;
export type EditorWidth = (typeof editorWidths)[number];

export type EditorAppearance = {
  editorFont: EditorFont;
  editorFontSize: number;
  lineSpacing: number;
  paragraphSpacing: number;
  coloredHeadings: boolean;
  editorWidth: EditorWidth;
};

export const editorKeys = [
  "editorFont",
  "editorFontSize",
  "lineSpacing",
  "paragraphSpacing",
  "coloredHeadings",
  "editorWidth",
] as const satisfies readonly (keyof EditorAppearance)[];

export const editorDefaults: EditorAppearance = {
  editorFont: "sans",
  editorFontSize: 16,
  lineSpacing: 1.5,
  paragraphSpacing: 2,
  coloredHeadings: true,
  editorWidth: "full",
};

export const editorRanges = {
  editorFontSize: { min: 12, max: 20 },
  lineSpacing: { min: 1, max: 2, step: 0.1 },
  paragraphSpacing: { min: 0, max: 16, step: 1 },
} as const;

export const editorMaxWidths: Record<EditorWidth, string> = { comfortable: "34em", full: "100%" };

const isOneOf = <T extends string>(options: readonly T[], value: unknown): value is T =>
  options.some((option) => option === value);

const isInRange = (value: unknown, { min, max }: { min: number; max: number }): value is number =>
  typeof value === "number" && value >= min && value <= max;

export function editorAppearance(stored: Partial<Record<keyof EditorAppearance, unknown>>): EditorAppearance {
  const { editorFont, editorFontSize, lineSpacing, paragraphSpacing, coloredHeadings, editorWidth } = stored;
  return {
    editorFont: isOneOf(editorFonts, editorFont) ? editorFont : editorDefaults.editorFont,
    editorFontSize: isInRange(editorFontSize, editorRanges.editorFontSize)
      ? editorFontSize
      : editorDefaults.editorFontSize,
    lineSpacing: isInRange(lineSpacing, editorRanges.lineSpacing) ? lineSpacing : editorDefaults.lineSpacing,
    paragraphSpacing: isInRange(paragraphSpacing, editorRanges.paragraphSpacing)
      ? paragraphSpacing
      : editorDefaults.paragraphSpacing,
    coloredHeadings: typeof coloredHeadings === "boolean" ? coloredHeadings : editorDefaults.coloredHeadings,
    editorWidth: isOneOf(editorWidths, editorWidth) ? editorWidth : editorDefaults.editorWidth,
  };
}
