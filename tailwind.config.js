/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: "#e91e63",
          dark: "#c2185b",
          light: "#fce4ec",
        },
        cream: "#fff5f7",
      },
      fontFamily: {
        sans: [
          "'Hind Siliguri'",
          "system-ui",
          "-apple-system",
          "'Noto Sans Bengali'",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};
