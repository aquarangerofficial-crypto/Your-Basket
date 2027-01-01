import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Root } from "./components/site/root";
import "@fontsource/nunito/500.css";
import "@fontsource/nunito/700.css";
import "@fontsource/nunito/800.css";
import "./app.css";
import "./site.css";

if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => {});

createRoot(document.getElementById("root")!).render(<StrictMode><Root /></StrictMode>);
