import { useStorage } from "@hooks/use-storage.hook";
import { platform } from "@platform/extension";
import { editorAppearance, editorMaxWidths } from "@utils/editor-appearance";
import type { EditorAppearance } from "@utils/editor-appearance";
import { useState } from "react";
import type { CSSProperties } from "react";

export function useEditorAppearance(): EditorAppearance {
  const [settings] = useStorage("settings");
  return editorAppearance(settings);
}

export function useEditorStyle(): CSSProperties {
  const [inPopup] = useState(() => platform.views.isPopup(window));
  return editorStyle(useEditorAppearance(), inPopup);
}

export function editorStyle(appearance: EditorAppearance, inPopup: boolean): CSSProperties {
  return {
    "--editor-font": `var(--font-${appearance.editorFont})`,
    "--editor-font-size": `${appearance.editorFontSize}px`,
    "--editor-line-spacing": String(appearance.lineSpacing),
    "--editor-paragraph-spacing": `${appearance.paragraphSpacing}px`,
    "--editor-max-width": inPopup ? "100%" : editorMaxWidths[appearance.editorWidth],
    "--editor-heading-color": appearance.coloredHeadings ? "hsl(var(--color-text-primary))" : "currentColor",
  };
}
