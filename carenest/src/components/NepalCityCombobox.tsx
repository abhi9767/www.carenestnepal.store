import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, MapPin } from 'lucide-react';
import { NEPAL_CITIES_AND_DISTRICTS } from '../data/carenestData';

interface NepalCityComboboxProps {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  required?: boolean;
  className?: string;
  showLeadingIcon?: boolean;
}

export function NepalCityCombobox({
  id,
  value,
  onChange,
  placeholder = 'Type or select Nepal city / district...',
  required = true,
  className = 'w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] text-sm text-[#12141C] focus:outline-none focus:border-[#153B24]',
  showLeadingIcon = false,
}: NepalCityComboboxProps) {
  const generatedId = useId();
  const inputId = id || `nepal-city-${generatedId}`;
  const listboxId = `${inputId}-listbox`;
  const [isOpen, setIsOpen] = useState(false);
  const [hasTypedSinceFocus, setHasTypedSinceFocus] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
        setHasTypedSinceFocus(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const filteredOptions = useMemo(() => {
    const query = hasTypedSinceFocus ? value.trim().toLowerCase() : '';
    if (!query) return NEPAL_CITIES_AND_DISTRICTS;
    const startsWith = NEPAL_CITIES_AND_DISTRICTS.filter((item) =>
      item.toLowerCase().startsWith(query)
    );
    const contains = NEPAL_CITIES_AND_DISTRICTS.filter(
      (item) =>
        !item.toLowerCase().startsWith(query) &&
        item.toLowerCase().includes(query)
    );
    return [...startsWith, ...contains];
  }, [value, hasTypedSinceFocus]);

  const handleSelectOption = (option: string) => {
    onChange(option);
    setHasTypedSinceFocus(false);
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      {showLeadingIcon && (
        <MapPin className="w-4 h-4 text-[#12141C]/45 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
      )}
      <input
        id={inputId}
        type="text"
        required={required}
        role="combobox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-autocomplete="list"
        autoComplete="address-level2"
        value={value}
        placeholder={placeholder}
        onFocus={() => {
          setIsOpen(true);
          setHasTypedSinceFocus(false);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setHasTypedSinceFocus(true);
          setIsOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setIsOpen(false);
          } else if (e.key === 'ArrowDown') {
            setIsOpen(true);
          }
        }}
        className={`${className} ${showLeadingIcon ? 'pl-9 pr-8' : 'pr-8'}`}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="Toggle Nepal cities and districts list"
        onClick={() => {
          setIsOpen((prev) => !prev);
          setHasTypedSinceFocus(false);
        }}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#12141C]/45 hover:text-[#12141C] p-1 cursor-pointer"
      >
        <ChevronDown
          className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isOpen && (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 top-full mt-1 z-50 max-h-56 overflow-y-auto rounded-xl border border-[#12141C]/15 bg-white shadow-xl py-1 text-xs sm:text-sm"
        >
          {value.trim() &&
            !NEPAL_CITIES_AND_DISTRICTS.some(
              (c) => c.toLowerCase() === value.trim().toLowerCase()
            ) && (
              <li role="option" aria-selected={false}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelectOption(value.trim());
                  }}
                  className="w-full text-left px-3 py-2 bg-[#153B24]/6 text-[#153B24] font-semibold hover:bg-[#153B24]/12 cursor-pointer"
                >
                  Use custom location: &ldquo;{value.trim()}&rdquo;
                </button>
              </li>
            )}
          {filteredOptions.length === 0 ? (
            <li className="px-3 py-2 text-xs text-[#12141C]/55">
              Type any Nepal municipality, city, or village freely.
            </li>
          ) : (
            filteredOptions.map((option) => {
              const isSelected =
                option.toLowerCase() === value.trim().toLowerCase();
              return (
                <li key={option} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectOption(option);
                    }}
                    className={`w-full text-left px-3 py-2 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#153B24] text-white font-semibold'
                        : 'text-[#12141C] hover:bg-[#FAF8F5]'
                    }`}
                  >
                    {option}
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
