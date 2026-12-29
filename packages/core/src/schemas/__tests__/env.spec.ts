import { envSchema } from "../env";

const requiredBuildEnv = {
  APP_NAME: "example",
  BUILD_ID: "build",
  BUILD_TIMESTAMP: "2026-10-05T00:00:00Z",
  BUILD_CHECKSUM: "checksum",
  RELEASE_ID: "release",
  RELEASE_TAG: "example@1.0.0",
  ORGANIZATION: "example",
  DEBUG: false,
  TEST: false,
  STACKTRACE: false
};

describe("Shell Shock environment defaults", () => {
  it("accepts an unset optional runtime environment", () => {
    const result = envSchema.parse(requiredBuildEnv);

    expect(result).toMatchObject({
      MINIMAL: false,
      NO_COLOR: false,
      FORCE_HYPERLINK: false,
      INCLUDE_ERROR_DATA: false,
      CI: false
    });
  });

  it("leaves an absent FORCE_COLOR undefined, so that color support is detected", () => {
    expect(envSchema.parse(requiredBuildEnv).FORCE_COLOR).toBeUndefined();
    expect(
      envSchema.parse({ ...requiredBuildEnv, FORCE_COLOR: false }).FORCE_COLOR
    ).toBe(false);
    expect(
      envSchema.parse({ ...requiredBuildEnv, FORCE_COLOR: 3 }).FORCE_COLOR
    ).toBe(3);
    expect(envSchema.shape.FORCE_COLOR.meta()).toMatchObject({ runtime: true });
  });

  it("preserves explicitly enabled runtime flags", () => {
    const result = envSchema.parse({
      ...requiredBuildEnv,
      MINIMAL: true,
      NO_COLOR: true,
      FORCE_HYPERLINK: 2,
      INCLUDE_ERROR_DATA: true,
      CI: true
    });

    expect(result).toMatchObject({
      MINIMAL: true,
      NO_COLOR: true,
      FORCE_HYPERLINK: 2,
      INCLUDE_ERROR_DATA: true,
      CI: true
    });
  });

  it("keeps the base schema metadata used by env generation", () => {
    expect(envSchema.shape.CI.meta()).toMatchObject({
      alias: ["CONTINUOUS_INTEGRATION"],
      category: "neutral",
      defaultValue: false
    });
    expect(envSchema.shape.NO_COLOR.meta()).toMatchObject({
      category: "node",
      defaultValue: false
    });
  });
});
