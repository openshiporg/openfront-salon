"use client"

import { useEffect, useState } from "react"
import * as SelectPrimitive from "@radix-ui/react-select"
import { Check, ChevronDown } from "lucide-react"

export type SfSelectOption = { value: string; label: string }

/**
 * Storefront select: a popover list in place of the browser's native menu.
 * The list portals into the .storefront root so it keeps the theme tokens.
 * `name` still posts with plain <form action>, through Radix's hidden select.
 * Radix reserves "" for "no value", so an empty option is carried as a sentinel.
 */
const EMPTY = "__sf-empty__"

export function SfSelect({ options, value, defaultValue, onValueChange, name, placeholder, required, id, "aria-label": ariaLabel }: {
  options: SfSelectOption[]
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  name?: string
  placeholder?: string
  required?: boolean
  id?: string
  "aria-label"?: string
}) {
  const [container, setContainer] = useState<HTMLElement | null>(null)
  useEffect(() => { setContainer(document.querySelector<HTMLElement>(".storefront")) }, [])
  const toRadix = (v?: string) => (v === undefined ? undefined : v === "" ? (options.some((o) => o.value === "") ? EMPTY : undefined) : v)
  const [inner, setInner] = useState<string | undefined>(toRadix(defaultValue))
  const current = value !== undefined ? toRadix(value) : inner
  const posted = current === EMPTY || current === undefined ? "" : current
  return (
    <>
      <SelectPrimitive.Root
        value={current}
        onValueChange={(next) => { const real = next === EMPTY ? "" : next; if (value === undefined) setInner(next); onValueChange?.(real) }}
        required={required}
      >
        <SelectPrimitive.Trigger id={id} aria-label={ariaLabel} className="sf-input sf-select-trigger">
          <SelectPrimitive.Value placeholder={placeholder || "Choose"} />
          <SelectPrimitive.Icon asChild><ChevronDown aria-hidden="true" /></SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>
        <SelectPrimitive.Portal container={container}>
          <SelectPrimitive.Content position="popper" sideOffset={6} className="sf-select-content">
            <SelectPrimitive.Viewport>
              {options.map((option) => (
                <SelectPrimitive.Item key={option.value || EMPTY} value={option.value || EMPTY} className="sf-select-item">
                  <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator><Check aria-hidden="true" /></SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.Viewport>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>
      {name ? <input type="hidden" name={name} value={posted} /> : null}
    </>
  )
}
