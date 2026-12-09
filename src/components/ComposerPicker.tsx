import { useState } from "react";
import { Plus } from "lucide-react";

function splitNames(value: string): string[] {
  const names = value.split(",").map((name) => name.trim()).filter(Boolean);
  const seen = new Set<string>();
  return names.filter((name) => {
    const key = name.toLocaleLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export default function ComposerPicker({
  value,
  options,
  onChange,
}: {
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const selected = splitNames(value);
  const namesByKey = new Map<string, string>();
  [...options, ...selected].forEach((name) => {
    const trimmedName = name.trim();
    if (trimmedName && !namesByKey.has(trimmedName.toLocaleLowerCase())) {
      namesByKey.set(trimmedName.toLocaleLowerCase(), trimmedName);
    }
  });
  const allNames = Array.from(namesByKey.values());
  const selectedKeys = new Set(selected.map((name) => name.toLocaleLowerCase()));

  function toggleComposer(name: string) {
    const key = name.toLocaleLowerCase();
    const next = selectedKeys.has(key)
      ? selected.filter((current) => current.toLocaleLowerCase() !== key)
      : [...selected, name];
    onChange(next.join(", "));
  }

  function addComposer() {
    const name = draft.trim();
    if (!name || selectedKeys.has(name.toLocaleLowerCase())) {
      setDraft("");
      return;
    }
    onChange([...selected, name].join(", "));
    setDraft("");
  }

  return (
    <div className="composer-picker">
      {allNames.length > 0 ? (
        <div className="check-list composer-picker-list" aria-label="Composers used in this soundtrack">
          {allNames.map((name) => {
            const checked = selectedKeys.has(name.toLocaleLowerCase());
            return (
              <label key={name}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleComposer(name)}
                />
                <span>{name}</span>
              </label>
            );
          })}
        </div>
      ) : (
        <p className="field-note">No composers have been added to this soundtrack yet.</p>
      )}

      <div className="composer-picker-add">
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              addComposer();
            }
          }}
          placeholder="Enter a new composer name"
          aria-label="New composer name"
        />
        <button type="button" disabled={!draft.trim()} onClick={addComposer}>
          <Plus size={14} /> Add
        </button>
      </div>
    </div>
  );
}
