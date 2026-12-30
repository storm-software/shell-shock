const { declarePackage } = require("@storm-software/testing-tools");
module.exports = {
  ...declarePackage({
    projectRoot: "packages/preset-tui",
    isNode: true,
    displayName: "@shell-shock/preset-tui"
  }),
  collectCoverage: false,
  moduleFileExtensions: ["ts", "tsx", "js", "mjs", "cjs", "json"],
  testMatch: ["<rootDir>/src/**/*.{spec,test}.{ts,tsx}"],
  extensionsToTreatAsEsm: [".ts", ".tsx"],
  transform: {
    "^.+\\.[tj]s$": [
      "ts-jest",
      { tsconfig: "<rootDir>/tsconfig.spec.json", useESM: true }
    ],
    // Only allows modules containing JSX to be imported. Rendering them requires Alloy's Babel preset.
    "^.+\\.tsx$": [
      "ts-jest",
      {
        tsconfig: {
          jsx: "react",
          module: "esnext",
          moduleResolution: "bundler",
          target: "esnext"
        },
        diagnostics: false,
        useESM: true
      }
    ]
  }
};
