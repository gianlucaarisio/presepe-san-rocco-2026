/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        "bg-primary": "#F8FAFC",
        "text-primary": "#1E293B",
        "accent-start": "#D6E8DB",
        "accent-end": "#A8CDB3",
        "accent-strong": "#00843D",
      },
    },
  },
  plugins: [],
};
