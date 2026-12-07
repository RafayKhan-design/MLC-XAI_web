import { Check, Circle } from 'lucide-react';
import { evaluate } from '../../utils/passwordPolicy';

/** Live list of password rules; `submitted` turns unmet rules red. */
export function PasswordChecklist({ password, submitted = false, id }) {
  const rules = evaluate(password);
  return (
    <ul id={id} aria-label="Password requirements" data-testid="password-checklist" className="mt-3 grid gap-1.5 sm:grid-cols-2">
      {rules.map((r) => {
        const state = r.ok ? 'ok' : submitted ? 'bad' : 'idle';
        return (
          <li
            key={r.id}
            data-rule={r.id}
            data-state={state}
            className={`flex items-start gap-2 text-xs leading-5 ${
              state === 'ok' ? 'text-emerald-500' : state === 'bad' ? 'text-[var(--error)]' : 'text-[var(--muted)]'
            }`}
          >
            {r.ok ? <Check size={14} className="mt-0.5 shrink-0" /> : <Circle size={14} className="mt-0.5 shrink-0" />}
            <span>
              {r.label}
              <span className="sr-only">{r.ok ? ' — met' : ' — not met'}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
