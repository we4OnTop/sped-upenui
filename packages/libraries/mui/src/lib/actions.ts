import {
  ACTION_STEPS,
  useFormName,
  useFormValidation,
  useTriggerAction,
  type ActionPlan,
} from "@openuidev/react-lang";
import { useCallback, useEffect, useRef, useState } from "react";

export const backAction = { steps: [{ type: ACTION_STEPS.Back }] } as unknown as ActionPlan;

const stepsOf = (action: unknown) => (action as ActionPlan | undefined)?.steps ?? [];

/** The screen an action opens, if it opens one. */
export function screenOf(action: unknown): string | undefined {
  for (const step of stepsOf(action)) {
    if (step.type === ACTION_STEPS.Go) return step.screen;
  }
  return undefined;
}

/** Whether the action hands the form's values to somebody: only then must they be valid. */
const submits = (action: unknown) =>
  !action ||
  stepsOf(action).some(
    (step) =>
      step.type === ACTION_STEPS.ToAssistant ||
      step.type === "custom_action" ||
      (step.type === ACTION_STEPS.Run && step.refType === "mutation"),
  );

/** Runs actions. `pending` is true until the mutations of the last one have answered. */
export function useRunAction() {
  const trigger = useTriggerAction();
  const formName = useFormName();
  const validation = useFormValidation();
  const [pending, setPending] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(
    async (label: string, action: unknown, validate = false): Promise<void> => {
      if (validate && validation && submits(action) && !validation.validateForm()) return;
      setPending(true);
      try {
        await trigger(label, formName, (action ?? undefined) as ActionPlan | undefined);
      } finally {
        if (mounted.current) setPending(false);
      }
    },
    [trigger, formName, validation],
  );
  return { run, pending };
}
