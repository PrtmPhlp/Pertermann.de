import type { JSX } from "react";
export type Action = {
  name: string;
  shortcut?: string[];
  keywords?: string;
  href?: string;
  section: "Navigation" | "Socials" | "Themes";
  icon?: JSX.Element;
  subtitle?: string;
  perform?: () => void;
  color?: string;
  iconColor?: string;
};

export const actions: Action[] = [
  {
    name: "Home",
    keywords: "home",
    href: "/",
    section: "Navigation",
    color: "#EC605A",
    iconColor: "#5D0F07",
  },
  {
    name: "Writing",
    keywords: "writing",
    href: "/writing",
    section: "Navigation",
    color: "#F7D358",
    iconColor: "#673D13",
  },
  {
    name: "Publications",
    keywords: "publications",
    href: "/publications",
    section: "Navigation",
    color: "#61C167",
    iconColor: "#0D2805",
  },
  {
    name: "GitHub",
    keywords: "github",
    href: "https://github.com/PrtmPhlp",
    section: "Socials",
    color: "#63C7FA",
    iconColor: "#0D2805",
  },
  // {
  //   name: "Twitter",
  //   keywords: "twitter",
  //   href: "https://twitter.com/PrtmPhlp",
  //   section: "Socials",
  //   color: "#63C7FA",
  //   iconColor: "#102E62",
  // },
  {
    name: "Light",
    keywords: "light",
    section: "Themes",
    color: "#EC79F9",
    iconColor: "#5C0E63",
  },
  {
    name: "Dark",
    keywords: "dark",
    section: "Themes",
    color: "#EC79F9",
    iconColor: "#5C0E63",
  },
  {
    name: "System",
    keywords: "system",
    section: "Themes",
    color: "#FF7F50",
    iconColor: "#9f3e1b",
  },
];


export const Navigation: Action[] = [
  {
    name: "Home",
    keywords: "home",
    href: "/",
    section: "Navigation",
  },
  {
    name: "Writing",
    keywords: "writing",
    href: "/writing",
    section: "Navigation",
  },
  {
    name: "Publications",
    keywords: "publications",
    href: "/publications",
    section: "Navigation",
  },
];

export const Socials: Action[] = [
  {
    name: "GitHub",
    keywords: "github",
    perform: () => {
      window.open("https://github.com/PrtmPhlp");
    },
    section: "Socials",
  },
  {
    name: "Twitter",
    keywords: "twitter",
    perform: () => {
      window.open("https://twitter.com/PrtmPhlp");
    },
    section: "Socials",
  },
];

export const Themes: Action[] = [
  {
    name: "Light",
    keywords: "light",
    section: "Themes",
  },
  {
    name: "Dark",
    keywords: "dark",
    section: "Themes",
  },
  {
    name: "System",
    keywords: "system",
    section: "Themes",
  },
];

// ---------------------------------------------------------------------------
// Command palette (Cmd/Ctrl + K), see ui/CommandPalette.tsx
// ---------------------------------------------------------------------------

export type Command = {
  /** Opens in a new tab. */
  external?: boolean;
  href?: string;
  id: string;
  /** Extra search terms that are not part of the name. */
  keywords?: string;
  name: string;
  section: "Navigation" | "Writing" | "Links" | "Theme" | "Actions";
  /** Small grey text on the right. */
  hint?: string;
  /** Built-in behaviour handled by the palette itself. */
  run?: "theme-light" | "theme-dark" | "theme-system" | "copy-url";
};

export const commands: Command[] = [
  { id: "home", name: "Home", href: "/", section: "Navigation", keywords: "start index" },
  { id: "writing", name: "Writing", href: "/writing", section: "Navigation", keywords: "blog articles posts artikel" },
  { id: "publications", name: "Publications", href: "/publications", section: "Navigation", keywords: "papers pdf bll" },
  { id: "resume", name: "Resume", href: "/resume", section: "Navigation", keywords: "cv lebenslauf" },
  { id: "resources", name: "Resources", href: "/resources", section: "Navigation", keywords: "links reading" },

  { id: "github", name: "GitHub", href: "https://github.com/PrtmPhlp", external: true, section: "Links", hint: "prtmphlp", keywords: "code repos" },
  { id: "source", name: "Source of this site", href: "https://github.com/PrtmPhlp/pertermann.de", external: true, section: "Links", keywords: "code repository" },
  { id: "email", name: "Email", href: "mailto:contact@pertermann.de", section: "Links", hint: "contact@pertermann.de", keywords: "mail contact kontakt" },
  { id: "rss", name: "RSS feed", href: "/feed.xml", external: true, section: "Links", keywords: "subscribe atom" },
  { id: "status", name: "System status", href: "https://status.pertermann.de", external: true, section: "Links", keywords: "uptime monitoring" },

  { id: "theme-light", name: "Light theme", run: "theme-light", section: "Theme", keywords: "hell day" },
  { id: "theme-dark", name: "Dark theme", run: "theme-dark", section: "Theme", keywords: "dunkel night" },
  { id: "theme-system", name: "System theme", run: "theme-system", section: "Theme", keywords: "auto os" },

  { id: "copy-url", name: "Copy link to this page", run: "copy-url", section: "Actions", keywords: "share url clipboard" },
];
