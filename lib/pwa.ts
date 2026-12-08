import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
let booted = false;

function notify() {
  listeners.forEach((l) => l());
}

function addHeadTag(tag: "link" | "meta", attrs: Record<string, string>, key: string) {
  if (document.head.querySelector(`[data-pwa="${key}"]`)) return;
  const el = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  el.setAttribute("data-pwa", key);
  document.head.appendChild(el);
}

/** Dipanggil sekali (web saja): pasang manifest, meta tema, dan service worker. */
export function bootPwa() {
  if (Platform.OS !== "web" || typeof window === "undefined" || booted) return;
  booted = true;

  addHeadTag("link", { rel: "manifest", href: "/manifest.json" }, "manifest");
  addHeadTag("meta", { name: "theme-color", content: "#080B10" }, "theme");
  addHeadTag("meta", { name: "apple-mobile-web-app-capable", content: "yes" }, "ios-capable");
  addHeadTag("meta", { name: "apple-mobile-web-app-title", content: "Animekita Admin" }, "ios-title");
  addHeadTag("link", { rel: "apple-touch-icon", href: "/icons/icon-192.png" }, "ios-icon");

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    notify();
  });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }
}

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (window.navigator as any).standalone === true
  );
}

function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function useInstallApp() {
  const [, force] = useState(0);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);

  const install = useCallback(async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
    if (!deferredPrompt) return "unavailable";
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    deferredPrompt = null;
    notify();
    return choice.outcome;
  }, []);

  const isWeb = Platform.OS === "web";
  return {
    isWeb,
    installed: isWeb && isStandalone(),
    canPrompt: isWeb && deferredPrompt !== null,
    needsIosHint: isWeb && isIos() && !isStandalone(),
    install,
  };
}
