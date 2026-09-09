import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        cinema: {
          bg: "#0B0F19",
          surface: "#111827",
          border: "#1F2937",
          accent: "#F59E0B",
          download: "#10B981",
          telegram: "#229ED9",
          title: "#F9FAFB",
          meta: "#9CA3AF",
        },
      },
      fontFamily: {
        sans: ["var(--font-jakarta)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["var(--font-jakarta)", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 10px 30px -18px rgba(0, 0, 0, 0.65)",
        "card-hover": "0 18px 40px -20px rgba(245, 158, 11, 0.28)",
      },
    },
  },
  plugins: [],
} satisfies Config;
