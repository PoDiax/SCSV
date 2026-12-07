import type { ManifestV3Export } from "@crxjs/vite-plugin"
import packageJson from "./package.json"

const { version } = packageJson

export default {
  name: "__MSG_extensionName__",
  short_name: "SCSV",
  description: "__MSG_extensionDescription__",
  default_locale: "en",
  version,
  manifest_version: 3,
  author: { "email": "pd@pdx.ovh" },
  icons: {
    16: "icon_16.png",
    48: "icon_48.png",
    128: "icon.png",
  },
  action: {
    default_icon: "icon.png",
    default_popup: "src/ui/popup/index.html",
  },
  background: {
    service_worker: "src/background/index.ts",
    type: "module",
  },
  permissions: ["storage", "alarms"],
  host_permissions: [
    "https://steamcommunity.com/*",
    "https://api.steampowered.com/*",
  ],
  content_security_policy: {
    extension_pages: "script-src 'self'; object-src 'self'",
  },
  content_scripts: [
    {
      js: ["src/content-script/index.ts"],
      matches: [
        "https://steamcommunity.com/sharedfiles/filedetails/*",
        "https://steamcommunity.com/workshop/filedetails/*",
        "https://steamcommunity.com/workshop/browse*",
        "https://steamcommunity.com/app/*/workshop*",
        "https://steamcommunity.com/id/*/myworkshopfiles*",
        "https://steamcommunity.com/profiles/*/myworkshopfiles*",
      ],
    },
  ],
} as ManifestV3Export