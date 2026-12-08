import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "Animekita Admin Portal",
  slug: "admin-animekita",
  version: "1.0.0",
  orientation: "default",
  icon: "./assets/images/icon.png",
  userInterfaceStyle: "dark",
  web: {
    bundler: "metro",
    output: "single",
    favicon: "./assets/images/icon.png",
    name: "Animekita Admin Portal",
    shortName: "Animekita Admin",
    themeColor: "#080B10",
    backgroundColor: "#080B10",
  },
  android: {
    package: "com.animekita.admin",
    versionCode: 1,
    adaptiveIcon: {
      foregroundImage: "./assets/images/icon.png",
      backgroundColor: "#080B10",
    },
  },
  plugins: [
    "expo-router",
    "expo-asset",
    "expo-font",
    "expo-web-browser",
  ],
  experiments: {
    typedRoutes: true,
  },
};

export default config;
