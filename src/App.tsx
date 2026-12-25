import "./index.css";
import { Routes, Route } from "react-router-dom";
import { Analytics } from "@vercel/analytics/react";
import { PlaybackProvider } from "./audio";
import { presepe2026Experience } from "./content";
import NotFound from "./pages/NotFound";
import Reader from "./pages/Reader";

export default function App() {
  return (
    <>
      <Routes>
        <Route
          path="/"
          element={
            <PlaybackProvider sources={presepe2026Experience.track.sources}>
              <Reader experience={presepe2026Experience} />
            </PlaybackProvider>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Routes>

      <Analytics />
    </>
  );
}
