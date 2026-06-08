"use client";

import { useTranslation } from "react-i18next";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

const LOCALES = [
  { value: "en", label: "EN" },
  { value: "zh-CN", label: "简" },
  { value: "zh-TW", label: "繁" },
];

export function LanguageSwitcher() {
  const { i18n } = useTranslation();
  const current = i18n.resolvedLanguage || i18n.language || "en";

  return (
    <ToggleGroup>
      {LOCALES.map((locale) => (
        <ToggleGroupItem
          key={locale.value}
          active={current === locale.value}
          type="button"
          onClick={() => i18n.changeLanguage(locale.value)}
          aria-pressed={current === locale.value}
        >
          {locale.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
