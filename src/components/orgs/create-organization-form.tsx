"use client";

import { useActionState } from "react";
import { createOrganizationAction, type FormState } from "@/app/orgs/actions";
import { buttonClass, inputClass } from "./styles";

export function CreateOrganizationForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(
    createOrganizationAction,
    {},
  );
  return (
    <form action={action} className="flex flex-col gap-2">
      <label htmlFor="org-name" className="text-sm font-medium">
        Organization name
      </label>
      <div className="flex gap-2">
        <input
          id="org-name"
          name="name"
          required
          maxLength={120}
          placeholder="Acme Labs"
          className={`${inputClass} flex-1`}
        />
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Creating…" : "Create"}
        </button>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-rose-600">
          {state.error}
        </p>
      )}
    </form>
  );
}
