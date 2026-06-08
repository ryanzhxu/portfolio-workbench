import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
    "./locales/**/*.json",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        panel: "var(--panel)",
        muted: "var(--muted)",
        border: "var(--border)",
        positive: "var(--color-positive)",
        negative: "var(--color-negative)",
        neutral: "var(--color-neutral)",
        accent: "var(--color-accent)",
      },
      boxShadow: {
        soft: "0 1px 0 0 rgb(255 255 255 / 0.04) inset",
      },
      transitionTimingFunction: {
        smooth: "cubic-bezier(0.32, 0.72, 0, 1)",
      },
    },
  },
  plugins: [animate],
};

export default config;
