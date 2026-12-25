/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        "bg-primary": "#F8FAFC",
        "text-primary": "#1E293B",
        "accent-start": "#D1FAE5",
        "accent-end": "#A7F3D0",
      },
    },
  },
  plugins: [],
};
