import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const esmEntry = (specifier: string) =>
  fileURLToPath(new URL(`./node_modules/${specifier}`, import.meta.url));

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [react()],
  // Dev SSR cannot load the router: inlining its CJS entry crashes Vite's
  // module runner ("module is not defined") and externalizing it loses the
  // CJS named exports. Aliasing the packages to their ESM builds in dev
  // avoids both. Production builds are unchanged: the client and the
  // prebuilt server bundle already resolve the ESM entries, and the server
  // bundle inlines the router via ssr.noExternal below.
  resolve:
    command === "serve"
      ? {
          alias: [
            {
              find: /^react-router-dom$/,
              replacement: esmEntry("react-router-dom/dist/index.mjs"),
            },
            {
              find: /^react-router$/,
              replacement: esmEntry(
                "react-router/dist/development/index.mjs",
              ),
            },
            {
              find: /^react-router\/dom$/,
              replacement: esmEntry(
                "react-router/dist/development/dom-export.mjs",
              ),
            },
          ],
        }
      : undefined,
  ssr:
    command === "build"
      ? // Production SSR builds must inline the router (the deployed
        // function loads the prebuilt server bundle).
        { noExternal: ["react-router", "react-router-dom"] }
      : { noExternal: [] },
}));
