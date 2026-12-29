import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  compareAddonVersions,
  isNewerAddonVersion,
} from "../src/addons/addonVersion.ts";

describe("addonVersion", () => {
  it("compares standard, prefixed, and 2..4-segment versions", () => {
    assert.equal(compareAddonVersions("1.2.0", "1.2.0"), 0);
    assert.equal(compareAddonVersions("v1.2", "1.2.0"), 0);
    assert.equal(compareAddonVersions("V1.2.0+build.1", "1.2.0+build.2"), 0);
    assert.equal(compareAddonVersions("1.2.0.1", "1.2.0"), 1);
    assert.equal(compareAddonVersions("1.1.0", "1.2.0"), -1);
    assert.equal(compareAddonVersions("1.10.0", "1.2.9"), 1);
  });

  it("compares SemVer pre-release identifiers correctly", () => {
    assert.equal(compareAddonVersions("1.2.0-alpha.1", "1.2.0"), -1);
    assert.equal(compareAddonVersions("1.2.0", "1.2.0-alpha.1"), 1);
    assert.equal(compareAddonVersions("1.2.0-alpha.2", "1.2.0-alpha.10"), -1);
    assert.equal(compareAddonVersions("1.2.0-1", "1.2.0-alpha"), -1);
    assert.equal(compareAddonVersions("1.2.0-alpha", "1.2.0-alpha.1"), -1);
    assert.equal(compareAddonVersions("1.2.0-beta.1", "1.2.0-alpha.9"), 1);
  });

  it("returns null for invalid version strings", () => {
    assert.equal(compareAddonVersions("invalid", "1.0.0"), null);
    assert.equal(compareAddonVersions("1", "1.0.0"), null);
    assert.equal(compareAddonVersions("1.2.3.4.5", "1.2.3.4"), null);
    assert.equal(compareAddonVersions("", "1.0.0"), null);
  });

  it("detects newer addon versions accurately", () => {
    assert.equal(isNewerAddonVersion("1.1.0", "1.2.0"), true);
    assert.equal(isNewerAddonVersion("1.2.0-alpha.1", "1.2.0"), true);
    assert.equal(isNewerAddonVersion("1.2.0", "1.2.0"), false);
    assert.equal(isNewerAddonVersion("1.2.0", "1.2.0-beta.1"), false);
    assert.equal(isNewerAddonVersion("1.2.0", "1.1.9"), false);
    assert.equal(isNewerAddonVersion("1.2.0", "not-a-version"), false);
  });
});
