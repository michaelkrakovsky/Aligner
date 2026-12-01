"use client";

import { useState, useTransition } from "react";
import { acceptInviteAction, deleteInviteAction } from "@/app/orgs/actions";
import type { MyInvite } from "@/lib/orgs/repository";
import { buttonClass, quietButtonClass } from "./styles";

/** Invites sent to the signed-in person's email. */
export function PendingInvites({ invites }: { invites: MyInvite[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (action: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) setError(result.error ?? "Something went wrong.");
    });

  return (
    <div className="flex flex-col gap-2">
      <ul aria-label="Invites" className="flex flex-col gap-2">
        {invites.map((invite) => (
          <li
            key={invite.id}
            className="flex items-center gap-3 rounded-md border border-zinc-200 px-3 py-2 dark:border-zinc-800"
          >
            <span className="min-w-0 flex-1 text-sm">
              <span className="font-medium">{invite.organization.name}</span>
              <span className="text-zinc-500"> · as {invite.role}</span>
            </span>
            <button
              type="button"
              disabled={pending}
              className={quietButtonClass}
              onClick={() => run(() => deleteInviteAction(invite.id))}
            >
              Decline
            </button>
            <button
              type="button"
              disabled={pending}
              className={buttonClass}
              onClick={() => run(() => acceptInviteAction(invite.id))}
            >
              Join {invite.organization.name}
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}
