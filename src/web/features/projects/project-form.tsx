import { useState } from "react";
import { ASPECT_RATIOS, type AspectRatio, type ProjectSettings } from "../../../shared/domain.ts";
import { Button } from "../../ui/button.tsx";
import { Field, Input, NumberInput, Select, Textarea } from "../../ui/form.tsx";

export type ProjectFormValue = { name: string; description: string; settings: ProjectSettings };

const RESOLUTIONS: Record<AspectRatio, [number, number][]> = {
  "16:9": [[1920, 1080], [1280, 720], [3840, 2160]],
  "9:16": [[1080, 1920], [720, 1280]],
  "1:1": [[1080, 1080], [1440, 1440]],
  "4:5": [[1080, 1350]],
  "21:9": [[2560, 1080], [3440, 1440]],
};

export const DEFAULT_PROJECT: ProjectFormValue = {
  name: "",
  description: "",
  settings: { aspectRatio: "16:9", width: 1920, height: 1080, fps: 30, language: "English" },
};

export function ProjectForm({
  initial,
  submitLabel,
  onSubmit,
  pending,
  onCancel,
}: {
  initial: ProjectFormValue;
  submitLabel: string;
  onSubmit: (v: ProjectFormValue) => void;
  pending: boolean;
  onCancel?: () => void;
}) {
  const [v, setV] = useState(initial);
  const s = v.settings;
  const set = (patch: Partial<ProjectSettings>) => setV({ ...v, settings: { ...s, ...patch } });
  const presetKey = `${s.width}x${s.height}`;

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (v.name.trim()) onSubmit({ ...v, name: v.name.trim() });
      }}
    >
      <Field label="Name">
        <Input autoFocus value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Untitled story" maxLength={200} />
      </Field>
      <Field label="Description">
        <Textarea value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} rows={2} maxLength={2000} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Aspect ratio">
          <Select
            value={s.aspectRatio}
            onChange={(e) => {
              const ar = e.target.value as AspectRatio;
              const [w, h] = RESOLUTIONS[ar][0]!;
              set({ aspectRatio: ar, width: w, height: h });
            }}
          >
            {ASPECT_RATIOS.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </Select>
        </Field>
        <Field label="Resolution">
          <Select
            value={RESOLUTIONS[s.aspectRatio].some(([w, h]) => `${w}x${h}` === presetKey) ? presetKey : "custom"}
            onChange={(e) => {
              if (e.target.value === "custom") return;
              const [w, h] = e.target.value.split("x").map(Number);
              set({ width: w!, height: h! });
            }}
          >
            {RESOLUTIONS[s.aspectRatio].map(([w, h]) => (
              <option key={`${w}x${h}`} value={`${w}x${h}`}>
                {w}×{h}
              </option>
            ))}
            <option value="custom">Custom</option>
          </Select>
        </Field>
        <Field label="Width">
          <NumberInput value={s.width} min={16} max={7680} onValue={(n) => n !== null && set({ width: Math.round(n) })} />
        </Field>
        <Field label="Height">
          <NumberInput value={s.height} min={16} max={4320} onValue={(n) => n !== null && set({ height: Math.round(n) })} />
        </Field>
        <Field label="Frame rate">
          <Select value={s.fps} onChange={(e) => set({ fps: Number(e.target.value) })}>
            {[24, 25, 30, 50, 60].map((f) => (
              <option key={f} value={f}>
                {f} fps
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Language">
          <Input value={s.language} onChange={(e) => set({ language: e.target.value })} maxLength={64} />
        </Field>
      </div>
      <div className="flex justify-end gap-2 pt-1">
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" variant="primary" loading={pending} disabled={!v.name.trim()}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
