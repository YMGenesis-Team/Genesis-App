import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_POWER_DEVICE_STATE,
  computeEffectivePowerSaving,
  getEffectiveAnimationFps,
  getEffectiveRenderQuality,
  normalizePowerSavingBatteryThreshold,
  normalizePowerSavingMode,
  parseAndroidPowerStateJson,
} from "../src/utils/powerSaving.ts";

describe("powerSaving", () => {
  it("respects manual on and off modes regardless of device state", () => {
    const lowBatteryCellular = {
      ...DEFAULT_POWER_DEVICE_STATE,
      batteryLevel: 10,
      isCharging: false,
      isCellular: true,
      isWifi: false,
    };
    assert.deepEqual(
      computeEffectivePowerSaving(
        { mode: "off", onCellular: true, batteryThreshold: 50, disableOnCharge: false },
        lowBatteryCellular,
      ),
      { active: false, reason: "manual_off" },
    );

    const chargedWifi = {
      ...DEFAULT_POWER_DEVICE_STATE,
      batteryLevel: 100,
      isCharging: true,
      isCellular: false,
      isWifi: true,
    };
    assert.deepEqual(
      computeEffectivePowerSaving(
        { mode: "on", onCellular: false, batteryThreshold: 0, disableOnCharge: true },
        chargedWifi,
      ),
      { active: true, reason: "manual_on" },
    );
  });

  it("auto mode switches to performance while charging when disableOnCharge is true", () => {
    const res = computeEffectivePowerSaving(
      { mode: "auto", onCellular: true, batteryThreshold: 50, disableOnCharge: true },
      {
        batteryLevel: 15,
        isCharging: true,
        isCellular: true,
        isWifi: false,
        isSystemPowerSave: false,
      },
    );
    assert.deepEqual(res, { active: false, reason: "charging" });
  });

  it("auto mode enables power saving on cellular and disables on Wi-Fi", () => {
    const config = { mode: "auto" as const, onCellular: true, batteryThreshold: 20, disableOnCharge: true };
    assert.deepEqual(
      computeEffectivePowerSaving(config, {
        batteryLevel: 80,
        isCharging: false,
        isCellular: true,
        isWifi: false,
        isSystemPowerSave: false,
      }),
      { active: true, reason: "cellular" },
    );
    assert.deepEqual(
      computeEffectivePowerSaving(config, {
        batteryLevel: 80,
        isCharging: false,
        isCellular: false,
        isWifi: true,
        isSystemPowerSave: false,
      }),
      { active: false, reason: "performance" },
    );
  });

  it("auto mode respects battery threshold boundary", () => {
    const config = { mode: "auto" as const, onCellular: false, batteryThreshold: 30, disableOnCharge: true };
    assert.deepEqual(
      computeEffectivePowerSaving(config, {
        batteryLevel: 30,
        isCharging: false,
        isCellular: false,
        isWifi: true,
        isSystemPowerSave: false,
      }),
      { active: true, reason: "battery" },
    );
    assert.deepEqual(
      computeEffectivePowerSaving(config, {
        batteryLevel: 31,
        isCharging: false,
        isCellular: false,
        isWifi: true,
        isSystemPowerSave: false,
      }),
      { active: false, reason: "performance" },
    );
    assert.deepEqual(
      computeEffectivePowerSaving(
        { ...config, batteryThreshold: 0 },
        {
          batteryLevel: 5,
          isCharging: false,
          isCellular: false,
          isWifi: true,
          isSystemPowerSave: false,
        },
      ),
      { active: false, reason: "performance" },
    );
  });

  it("caps animation FPS and render quality only when power saving is active", () => {
    assert.equal(getEffectiveAnimationFps("max", false), "max");
    assert.equal(getEffectiveAnimationFps("60", false), "60");
    assert.equal(getEffectiveAnimationFps("max", true), "30");
    assert.equal(getEffectiveAnimationFps("60", true), "30");
    assert.equal(getEffectiveAnimationFps("30", true), "30");
    assert.equal(getEffectiveAnimationFps("15", true), "15");

    assert.equal(getEffectiveRenderQuality("high", false), "high");
    assert.equal(getEffectiveRenderQuality("medium", false), "medium");
    assert.equal(getEffectiveRenderQuality("high", true), "low");
    assert.equal(getEffectiveRenderQuality("medium", true), "low");
  });

  it("normalizes persisted settings and parses Android JSON payload", () => {
    assert.equal(normalizePowerSavingMode("auto"), "auto");
    assert.equal(normalizePowerSavingMode("unknown"), "off");
    assert.equal(normalizePowerSavingBatteryThreshold(20), 20);
    assert.equal(normalizePowerSavingBatteryThreshold(-5), 0);
    assert.equal(normalizePowerSavingBatteryThreshold(120), 95);

    assert.deepEqual(
      parseAndroidPowerStateJson(
        JSON.stringify({
          batteryLevel: 42,
          isCharging: false,
          isCellular: true,
          isWifi: false,
          isSystemPowerSave: true,
        }),
      ),
      {
        batteryLevel: 42,
        isCharging: false,
        isCellular: true,
        isWifi: false,
        isSystemPowerSave: true,
      },
    );
    assert.equal(parseAndroidPowerStateJson("not json"), null);
  });
});
