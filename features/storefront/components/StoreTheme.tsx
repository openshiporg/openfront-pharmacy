'use client'

import { useEffect, useState } from 'react'
import { ThemeProvider, useTheme } from 'next-themes'
import { Monitor, Moon, Sun } from 'lucide-react'

/** Storefront light/dark: follows the device unless the customer picks one. Kept apart from the staff dashboard's choice. */
export function StoreThemeProvider({ children }: { children: React.ReactNode }) {
  return <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange storageKey="store-theme">{children}</ThemeProvider>
}

const OPTIONS = [
  { value: 'system', label: 'Device', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
] as const

export function StoreThemeSwitch() {
  const { theme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const current = mounted ? theme || 'system' : 'system'
  return <div role="radiogroup" aria-label="Colour theme" className="inline-flex rounded-full p-1 shadow-[0_0_0_1px_var(--rx-rule)]">
    {OPTIONS.map(({ value, label, icon: Icon }) => <button key={value} type="button" role="radio" aria-checked={current === value} onClick={() => setTheme(value)}
      className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 text-[13px] lg:min-h-8 ${current === value ? 'bg-primary text-primary-foreground' : 'text-foreground/80 hover:text-primary'}`}>
      <Icon aria-hidden="true" strokeWidth={1.7} className="size-4" />{label}
    </button>)}
  </div>
}
