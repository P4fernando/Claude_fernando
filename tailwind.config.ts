import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        status: {
          red: '#DC2626',
          amber: '#D97706',
          green: '#059669',
          gray: '#6B7280',
        },
      },
    },
  },
  plugins: [],
};

export default config;
