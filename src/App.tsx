import "./index.css";
import { Routes, Route } from "react-router-dom";
import ComingSoon from "./pages/ComingSoon";
import { Analytics } from "@vercel/analytics/react";

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<ComingSoon />} />
        <Route path="*" element={<ComingSoon />} />
      </Routes>

      <Analytics />
    </>
  );
}
