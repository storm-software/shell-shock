export default {
  displayName: "@shell-shock/plugin-vhs",
  rootDir: ".",
  testEnvironment: "node",
  extensionsToTreatAsEsm: [".ts", ".tsx"],
  transform: {
    "^.+\\.tsx?$": [
      "ts-jest",
      {
        useESM: true,
        tsconfig: "<rootDir>/tsconfig.spec.json",
        diagnostics: false
      }
    ]
  },
  testMatch: ["<rootDir>/src/**/*.spec.ts"]
};
