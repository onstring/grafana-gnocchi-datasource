module.exports = {
  testEnvironment: 'jsdom',
  testMatch: ['**/specs/**/*.test.ts', '**/specs/**/*.test.tsx'],
  modulePathIgnorePatterns: ['<rootDir>/grafana-plugin-examples/', '<rootDir>/dist/'],

  transform: {
    '^.+\\.tsx?$': ['ts-jest', {
      tsconfig: {
        jsx: 'react',
        esModuleInterop: true,
        skipLibCheck: true,
        types: ['jest', 'node'],
      },
    }],
  },
  moduleNameMapper: {
    '@grafana/data': '<rootDir>/src/specs/__mocks__/@grafana/data.ts',
    '@grafana/runtime': '<rootDir>/src/specs/__mocks__/@grafana/runtime.ts',
    '@grafana/ui': '<rootDir>/src/specs/__mocks__/@grafana/ui.tsx',
  },
};
