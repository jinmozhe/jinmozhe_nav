"use client";

import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

export type FilterDropdownOption = {
  value: string;
  label: string;
};

type FilterDropdownProps = {
  label: string;
  ariaLabel: string;
  placeholder: string;
  value: string;
  options: readonly FilterDropdownOption[];
  onChange: (value: string) => void;
};

/**
 * 列表顶部筛选用的自定义下拉选择器，统一视觉风格并支持完整键盘导航。
 */
export function FilterDropdown({
  label,
  ariaLabel,
  placeholder,
  value,
  options,
  onChange,
}: FilterDropdownProps) {
  const triggerId = useId();
  const labelId = useId();
  const listboxId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const allOptions = useMemo<FilterDropdownOption[]>(
    () => [{ value: "", label: placeholder }, ...options],
    [options, placeholder],
  );

  const selectedIndex = useMemo(() => {
    const idx = allOptions.findIndex((item) => item.value === value);
    return idx >= 0 ? idx : 0;
  }, [allOptions, value]);

  const currentOption = allOptions[selectedIndex] ?? allOptions[0];
  const hasActiveFilter = value.length > 0;

  // 点击组件外部时关闭下拉面板
  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  // 展开面板或通过键盘移动高亮项时，保证目标项在可视区域内
  useEffect(() => {
    if (!open) return;
    const activeNode = optionRefs.current[highlightedIndex];
    activeNode?.scrollIntoView({ block: "nearest" });
  }, [open, highlightedIndex]);

  function openMenu(initialIndex?: number) {
    setHighlightedIndex(initialIndex ?? selectedIndex);
    setOpen(true);
  }

  function selectValue(nextValue: string) {
    setOpen(false);
    triggerRef.current?.focus();
    if (nextValue !== value) {
      onChange(nextValue);
    }
  }

  function handleTriggerKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    const count = allOptions.length;
    if (count === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) {
        openMenu(selectedIndex);
      } else {
        setHighlightedIndex((prev) => (prev + 1) % count);
      }
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        openMenu(selectedIndex);
      } else {
        setHighlightedIndex((prev) => (prev - 1 + count) % count);
      }
      return;
    }

    if (event.key === "Home" && open) {
      event.preventDefault();
      setHighlightedIndex(0);
      return;
    }

    if (event.key === "End" && open) {
      event.preventDefault();
      setHighlightedIndex(count - 1);
      return;
    }

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!open) {
        openMenu(selectedIndex);
      } else {
        const picked = allOptions[highlightedIndex];
        if (picked) {
          selectValue(picked.value);
        }
      }
      return;
    }

    if (event.key === "Tab" && open) {
      setOpen(false);
    }
  }

  return (
    <div ref={rootRef} className="nav-filter-field">
      <span id={labelId} className="nav-filter-label">
        {label}
      </span>
      <div className="nav-dropdown" data-open={open}>
        <button
          ref={triggerRef}
          id={triggerId}
          type="button"
          role="combobox"
          className="nav-dropdown-trigger"
          data-open={open}
          data-active={hasActiveFilter}
          aria-labelledby={`${labelId} ${triggerId}`}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-activedescendant={open ? `${listboxId}-opt-${highlightedIndex}` : undefined}
          onClick={() => {
            if (open) {
              setOpen(false);
            } else {
              openMenu(selectedIndex);
            }
          }}
          onKeyDown={handleTriggerKeyDown}
        >
          <span className="nav-dropdown-value" title={currentOption?.label}>
            {currentOption?.label}
          </span>
          <ChevronDown size={15} className="nav-dropdown-caret" aria-hidden="true" />
        </button>

        {open ? (
          <div
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            className="nav-dropdown-menu"
          >
            {allOptions.map((option, index) => {
              const isSelected = option.value === value;
              const isHighlighted = index === highlightedIndex;
              return (
                <button
                  key={option.value || "__all__"}
                  ref={(node) => {
                    optionRefs.current[index] = node;
                  }}
                  id={`${listboxId}-opt-${index}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  tabIndex={-1}
                  className="nav-dropdown-option"
                  data-selected={isSelected}
                  data-highlighted={isHighlighted}
                  title={option.label}
                  onMouseEnter={() => setHighlightedIndex(index)}
                  onMouseDown={(event) => {
                    // 防止 mousedown 抢占按钮焦点造成闪烁
                    event.preventDefault();
                  }}
                  onClick={() => selectValue(option.value)}
                >
                  <span className="nav-dropdown-option-label">{option.label}</span>
                  {isSelected ? (
                    <Check size={14} className="nav-dropdown-option-check" aria-hidden="true" />
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}
