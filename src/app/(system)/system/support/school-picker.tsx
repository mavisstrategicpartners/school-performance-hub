"use client";

import { useState } from "react";

import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";

// Searchable school dropdown for support entry. A native <select> (works without JavaScript and
// posts with the form); the search box only narrows its options.
export function SchoolPicker({ schools }: { schools: { id: string; name: string }[] }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = q ? schools.filter((s) => s.name.toLowerCase().includes(q)) : schools;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="support-school" className="text-sm font-medium">
        School
      </label>
      <Input
        type="search"
        placeholder="Search schools"
        aria-label="Search schools"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <NativeSelect id="support-school" name="schoolId" required defaultValue="">
        <option value="" disabled>
          Choose the school you need to support
        </option>
        {shown.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}
