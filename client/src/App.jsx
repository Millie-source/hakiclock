import { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import JusticeWall from "./pages/JusticeWall.jsx";
import Landing from "./pages/Landing.jsx";

export default function App() {
  // Default to the OS setting; the toggle stamps data-theme, which wins.
  const [theme, setTheme] = useState(() => localStorage.getItem("haki-theme") || "");

  useEffect(() => {
    if (theme) {
      document.documentElement.setAttribute("data-theme", theme);
      localStorage.setItem("haki-theme", theme);
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
  }, [theme]);

  const resolved =
    theme || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

  return (
    <BrowserRouter>
      <Routes>
        <Route 
          path="/" 
          element={<Landing theme={resolved} onToggleTheme={() => setTheme(resolved === "dark" ? "light" : "dark")} />} 
        />
        <Route 
          path="/dashboard" 
          element={<JusticeWall theme={resolved} onToggleTheme={() => setTheme(resolved === "dark" ? "light" : "dark")} />} 
        />
      </Routes>
    </BrowserRouter>
  );
}
