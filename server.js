import fs from "node:fs/promises";
import express from "express";

// Constants
const isProduction = process.env.NODE_ENV === "production";
// const port = process.env.PORT || 5173;
const base = "/";

// Cached production assets
const templateHtml = isProduction
  ? await fs.readFile("./dist/client/index.html", "utf-8")
  : "";

// Create http server
export const app = express();

// Add Vite or respective production middlewares
/** @type {import('vite').ViteDevServer | undefined} */
let vite;
if (!isProduction) {
  const { createServer } = await import("vite");
  vite = await createServer({
    server: { middlewareMode: true },
    appType: "custom",
    base,
  });
  app.use(vite.middlewares);
} else {
  const compression = (await import("compression")).default;
  const sirv = (await import("sirv")).default;
  app.use(compression());
  app.use(base, sirv("./dist/client", { extensions: [] }));
}

// Serve HTML
app.use("", async (req, res) => {
  // Missing static assets (any path with a file extension that the static
  // middleware did not serve) must 404 as plain text, not fall through to
  // the HTML shell — otherwise e.g. a script request receives HTML and the
  // browser fails parsing it as JavaScript.
  if (/\.[^/]+$/.test(req.path)) {
    res.status(404).set({ "Content-Type": "text/plain" }).send("Not Found");
    return;
  }

  try {
    const url = req.originalUrl;

    /** @type {string} */
    let template;
    /** @type {import('./src/entry-server.ts').render} */
    let render;
    if (!isProduction) {
      // Always read fresh template in development
      template = await fs.readFile("./index.html", "utf-8");
      template = await vite.transformIndexHtml(url, template);
      render = (await vite.ssrLoadModule("/src/entry-server.tsx")).render;
    } else {
      template = templateHtml;
      render = (await import("./dist/server/entry-server.js")).render;
    }

    const rendered = await render(url);

    const html = template
      .replace(`<!--app-head-->`, rendered.head ?? "")
      .replace(`<!--app-html-->`, rendered.html ?? "");

    // The app has a single real route ("/"); every other path renders the
    // NotFound page, which must be a true 404 rather than a soft-404.
    const status = req.path === "/" ? 200 : 404;
    res.status(status).set({ "Content-Type": "text/html" }).send(html);
  } catch (e) {
    vite?.ssrFixStacktrace(e);
    console.error(e);
    // Never leak stack traces to clients in production.
    res
      .status(500)
      .set({ "Content-Type": "text/plain" })
      .send(
        isProduction
          ? "Internal Server Error"
          : e instanceof Error
            ? (e.stack ?? String(e))
            : String(e),
      );
  }
});

// Start http server
/* app.listen(port, () => {
  console.log(`Server started at http://localhost:${port}`);
}); */
