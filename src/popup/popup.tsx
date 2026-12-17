import "@styles/scrollbar.css";
import "@styles/fonts.css";
import "@styles/tailwind.css";
import { rootRender } from "@utils/render";
import { preloadSettings } from "@hooks/use-storage.hook";
import { StrictMode } from "react";
import { App } from "../app/app";
import { ActiveTabProvider } from "../app/providers/active-tab.provider";
import { NotesProvider } from "../app/providers/notes.provider";
import { createAppServices } from "../app/services";

const services = createAppServices();

await preloadSettings();
rootRender.render(
  <StrictMode>
    <NotesProvider service={services.notes}>
      <ActiveTabProvider>
        <App />
      </ActiveTabProvider>
    </NotesProvider>
  </StrictMode>,
);
