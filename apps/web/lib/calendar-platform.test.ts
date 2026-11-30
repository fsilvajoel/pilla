import { describe, expect, it } from "vitest";
import { detectCalendarPlatform } from "./calendar-platform";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const IPHONE_WHATSAPP =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 WhatsApp/24.10.80 Safari/604.1";
const IPAD_AS_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36";
const ANDROID_WEBVIEW =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.0.0 Mobile Safari/537.36 Instagram 330.0.0.0";
const MAC_DESKTOP = IPAD_AS_MAC;
const WINDOWS_CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

describe("detectCalendarPlatform", () => {
  it("reconhece iPhone no Safari e dentro do WhatsApp", () => {
    expect(detectCalendarPlatform({ userAgent: IPHONE_SAFARI, maxTouchPoints: 5 })).toBe("ios");
    expect(detectCalendarPlatform({ userAgent: IPHONE_WHATSAPP, maxTouchPoints: 5 })).toBe("ios");
  });

  it("reconhece iPad que se apresenta como Mac", () => {
    expect(detectCalendarPlatform({ userAgent: IPAD_AS_MAC, maxTouchPoints: 5 })).toBe("ios");
  });

  it("não confunde Mac de mesa com iPad", () => {
    expect(detectCalendarPlatform({ userAgent: MAC_DESKTOP, maxTouchPoints: 0 })).toBe("other");
  });

  it("reconhece Android no Chrome e em WebView", () => {
    expect(detectCalendarPlatform({ userAgent: ANDROID_CHROME, maxTouchPoints: 5 })).toBe("android");
    expect(detectCalendarPlatform({ userAgent: ANDROID_WEBVIEW, maxTouchPoints: 5 })).toBe("android");
  });

  it("cai em other para o resto", () => {
    expect(detectCalendarPlatform({ userAgent: WINDOWS_CHROME, maxTouchPoints: 0 })).toBe("other");
    expect(detectCalendarPlatform({ userAgent: "", maxTouchPoints: 0 })).toBe("other");
  });
});
