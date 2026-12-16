// The page view.ts builds: a generated program on the backend of the stories.
import { createTheme, CssBaseline, ThemeProvider } from "@mui/material";
import { library } from "@openuidev/mui-library";
import { Renderer } from "@openuidev/react-lang";
import { createRoot } from "react-dom/client";
import { createBackend } from "./werkhof.backend.ts";

declare const PROGRAM: string;

const calls: [name: string, args: unknown, answer: unknown][] = [];
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

const tools = Object.fromEntries(
  Object.entries(createBackend()).map(([name, run]) => [
    name,
    async (args: Record<string, unknown>) => {
      await wait(120);
      try {
        const answer = structuredClone(run(args ?? {}));
        calls.push([name, args, answer]);
        return answer;
      } catch (error) {
        calls.push([name, args, String(error)]);
        throw error;
      }
    },
  ]),
);

// For checks from the console
Object.assign(window, { calls });

const theme = createTheme({ colorSchemes: { dark: true } });
createRoot(document.getElementById("root")!).render(
  <ThemeProvider theme={theme}>
    <CssBaseline />
    <Renderer response={PROGRAM} isStreaming={false} library={library} toolProvider={tools} />
  </ThemeProvider>,
);
