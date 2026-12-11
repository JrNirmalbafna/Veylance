/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter"', "system-ui", "-apple-system", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        vey: {
          bg: "#0B1020",
          surface: "#111827",
          card: "#151D2E",
          elevated: "#1C2638",
          border: "#293448",
          text: "#F3F6FC",
          muted: "#94A3B8",
          accent: "#6385FF",
          success: "#36C995",
          warning: "#F3B84B",
          critical: "#F06470",
        },
        search: {
          bg: "#F8FAFC",
          surface: "#FFFFFF",
          text: "#202124",
          muted: "#64748B",
          blue: "#4285F4",
          red: "#EA4335",
          yellow: "#FBBC05",
          green: "#34A853",
        },
      },
    },
  },
  plugins: [],
};

