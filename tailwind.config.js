/** @type {import("tailwindcss").Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: { extend: { colors: { ink: { 900: "#0b1020", 800: "#121a30", 700: "#1b2542", 600: "#26325a" } } } },
  plugins: [],
};
