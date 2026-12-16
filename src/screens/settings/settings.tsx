import { useStorage } from "@hooks/use-storage.hook";
import { chosenTheme, resolveTheme, usePrefersDark } from "@hooks/use-theme.hook";
import ColorPalette from "@icons/color-palette.svg";
import { isTheme } from "@utils/storage";
import type { Theme } from "@utils/storage";
import { EditorSettings } from "./components/editor-settings";

const themes: { name: Theme; displayName: string; title?: string }[] = [
  { name: "white", displayName: "White" },
  { name: "sepia", displayName: "Sepia", title: "Warm paper with brown ink" },
  { name: "dusk", displayName: "Dusk" },
  { name: "midnight", displayName: "Midnight" },
  { name: "black", displayName: "Black", title: "True black, easiest on OLED screens" },
  { name: "system", displayName: "System", title: "Follows your computer's light or dark mode" },
];
export function Settings() {
  const [settings, setSettings] = useStorage("settings");
  const chosen = chosenTheme(settings.theme);
  const systemTheme = resolveTheme("system", usePrefersDark());

  const onThemeChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const theme = event.currentTarget.value;
    if (!isTheme(theme)) return;
    setSettings((current) => ({ ...current, theme })).catch((error: unknown) =>
      console.error("Cannot save theme:", error),
    );
  };

  return (
    <div>
      <h2 className="mb-1 flex w-fit items-center justify-center text-xl text-primary">
        <ColorPalette />
        Appearance settings
      </h2>
      <fieldset>
        <legend className="sr-only">Theme</legend>
        <ul className="flex flex-wrap items-start gap-3">
          {themes.map((t) => (
            <li key={t.name} data-theme={t.name === "system" ? systemTheme : t.name}>
              <AppearanceItem
                checked={chosen === t.name}
                displayName={t.displayName}
                name={t.name}
                title={t.title}
                onChange={onThemeChange}
              />
            </li>
          ))}
        </ul>
      </fieldset>
      <EditorSettings />
    </div>
  );
}

type AppearanceItemProps = {
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  checked: boolean;
  name: string;
  displayName: string;
  title?: string | undefined;
};

export function AppearanceItem({ onChange, checked, name, displayName, title }: AppearanceItemProps) {
  return (
    <label
      className="flex h-16 w-24 min-w-10 items-center justify-center rounded-sm border border-primary bg-primary text-primary"
      title={title}
    >
      <input checked={checked} id={name} name="theme" type="radio" value={name} onChange={onChange} />
      <span className="ml-1">{displayName}</span>
    </label>
  );
}
