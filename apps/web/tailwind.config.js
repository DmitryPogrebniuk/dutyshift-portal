/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        uniqa: {
          50: '#e6eef7',
          100: '#ccddf0',
          200: '#99bbe0',
          300: '#6698d1',
          400: '#3376c1',
          500: '#004990',
          600: '#003d7a',
          700: '#003164',
          800: '#00254e',
          900: '#001938',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
