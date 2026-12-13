import { useEditorStyle } from "@hooks/use-editor-appearance.hook";
import { useStorage } from "@hooks/use-storage.hook";
import { editorAppearance, editorDefaults, editorKeys, editorRanges } from "@utils/editor-appearance";
import type { EditorAppearance, EditorFont, EditorWidth } from "@utils/editor-appearance";
import type { LocalSettings } from "@utils/storage";
import { Row, Segmented, Slider, Stepper, Toggle } from "./controls";

const fonts: { value: EditorFont; label: string; className: string }[] = [
  { value: "sans", label: "Sans", className: "font-sans" },
  { value: "serif", label: "Serif", className: "font-serif" },
  { value: "mono", label: "Mono", className: "font-mono" },
];

const widths: { value: EditorWidth; label: string }[] = [
  { value: "comfortable", label: "Comfortable" },
  { value: "full", label: "Full width" },
];

export function EditorSettings() {
  const [settings, setSettings] = useStorage("settings");
  const appearance = editorAppearance(settings);
  const isDefault = editorKeys.every((key) => appearance[key] === editorDefaults[key]);

  const save = (change: (current: LocalSettings) => LocalSettings) => {
    setSettings(change).catch((error: unknown) => console.error("Cannot save editor settings:", error));
  };
  const update = (change: Partial<EditorAppearance>) => {
    save((current) => ({ ...current, ...change }));
  };
  const reset = () => {
    save((current) => {
      const rest = { ...current };
      editorKeys.forEach((key) => delete rest[key]);
      return rest;
    });
  };

  return (
    <section aria-labelledby="editor-settings" className="mt-6 max-w-3xl">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 id="editor-settings" className="text-md font-bold text-primary">
          Editor
        </h3>
        {!isDefault && (
          <button type="button" className="text-sm text-light2 hover:text-primary" onClick={reset}>
            Reset to defaults
          </button>
        )}
      </div>
      <EditorPreview />
      <div className="divide-y divide-primary rounded-sm bg-light">
        <Row label="Font">
          <Segmented
            label="Font"
            name="editorFont"
            value={appearance.editorFont}
            options={fonts}
            onChange={(editorFont) => update({ editorFont })}
          />
        </Row>
        <Row label="Text size">
          <Stepper
            label="text size"
            unit="px"
            value={appearance.editorFontSize}
            min={editorRanges.editorFontSize.min}
            max={editorRanges.editorFontSize.max}
            onChange={(editorFontSize) => update({ editorFontSize })}
          />
        </Row>
        <Row label="Line spacing">
          <Slider
            label="Line spacing"
            {...editorRanges.lineSpacing}
            value={appearance.lineSpacing}
            valueLabel={`${appearance.lineSpacing.toFixed(1)}×`}
            onChange={(lineSpacing) => update({ lineSpacing })}
          />
        </Row>
        <Row label="Paragraph spacing">
          <Slider
            label="Paragraph spacing"
            {...editorRanges.paragraphSpacing}
            value={appearance.paragraphSpacing}
            valueLabel={`${appearance.paragraphSpacing}px`}
            onChange={(paragraphSpacing) => update({ paragraphSpacing })}
          />
        </Row>
        <Row label="Colored accents" description="Headings, bullets and list numbers.">
          <Toggle
            label="Colored accents"
            checked={appearance.coloredAccents}
            onChange={(coloredAccents) => update({ coloredAccents })}
          />
        </Row>
        <Row label="Note width" description="Only applies when Note It is open in a window.">
          <Segmented
            label="Note width"
            name="editorWidth"
            value={appearance.editorWidth}
            options={widths}
            onChange={(editorWidth) => update({ editorWidth })}
          />
        </Row>
      </div>
    </section>
  );
}

function EditorPreview() {
  return (
    <div className="mb-3 rounded-sm bg-light px-4 py-3" style={useEditorStyle()} aria-hidden="true">
      <div className="editor-preview">
        <h2>Trip to Vushtrri</h2>
        <p>
          Book the bus for Friday morning. A longer paragraph like this one wraps onto a few lines, so you can see the
          line spacing between them.
        </p>
        <p>The gap above this line is the paragraph spacing.</p>
        <ul className="list-disc pl-7">
          <li>Bus tickets</li>
          <li>Snacks for the road</li>
        </ul>
      </div>
    </div>
  );
}
