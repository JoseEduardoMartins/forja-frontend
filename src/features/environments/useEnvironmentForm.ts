import { useCallback, useMemo, useRef, useState } from 'react';

import { validateEnvironmentForm, type EnvironmentFormState } from '@/domain/environment/form';

export type LoadField = 'loads' | 'step' | 'max';

/**
 * Estado do formulário do ambiente e dos campos de carga com texto inválido. Um campo inválido de
 * um item que foi desmarcado não conta mais.
 */
export function useEnvironmentForm(
  initial: () => EnvironmentFormState,
  onChange?: (form: EnvironmentFormState) => void,
) {
  const [form, setFormState] = useState(initial);
  const latest = useRef(form);
  const [invalid, setInvalid] = useState<ReadonlySet<string>>(() => new Set());

  const setForm = useCallback(
    (update: (current: EnvironmentFormState) => EnvironmentFormState) => {
      const next = update(latest.current);
      latest.current = next;
      setFormState(next);
      onChange?.(next);
    },
    [onChange],
  );

  const setFieldInvalid = useCallback((equipmentId: string, field: LoadField, bad: boolean) => {
    setInvalid((current) => {
      const key = `${equipmentId}:${field}`;
      if (current.has(key) === bad) return current;
      const next = new Set(current);
      if (bad) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  const errors = useMemo(() => validateEnvironmentForm(form), [form]);
  const hasInvalidField = [...invalid].some((key) => form.items[key.split(':')[0]!]);
  const canSave = Object.keys(errors).length === 0 && !hasInvalidField;

  return { form, setForm, setFieldInvalid, errors, canSave, latest };
}

export type EnvironmentFormController = ReturnType<typeof useEnvironmentForm>;
