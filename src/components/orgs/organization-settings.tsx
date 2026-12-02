"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import {
  deleteInviteAction,
  inviteMemberAction,
  removeMemberAction,
  setMemberRoleAction,
  type ActionResult,
  type FormState,
} from "@/app/orgs/actions";
import type { Invite, Member, Organization, Role } from "@/lib/orgs/repository";
import { buttonClass, inputClass, quietButtonClass } from "./styles";

/** Members, roles and invites of one organization. Admins can change them. */
export function OrganizationSettings({
  organization,
  members,
  invites,
  userId,
}: {
  organization: Organization;
  members: Member[];
  invites: Invite[];
  userId: string;
}) {
  const isAdmin = organization.role === "admin";
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (action: () => Promise<ActionResult>) =>
    startTransition(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) setError(result.error);
    });

  const ids = { organizationId: organization.id };

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8 px-6 py-10">
      <div>
        <Link href="/maps" className="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
          ← Back to journeys
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{organization.name}</h1>
        <p className="text-sm text-zinc-500">
          Everyone here can see every journey in the organization. Only a journey&apos;s author
          can edit it.
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
          {error}
        </p>
      )}

      <section aria-labelledby="members-heading" className="flex flex-col gap-3">
        <h2 id="members-heading" className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
          Members
        </h2>
        <ul aria-label="Members" className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {members.map((m) => {
            const self = m.userId === userId;
            const name = m.email ?? "Unnamed member";
            return (
              <li key={m.userId} className="flex items-center gap-3 px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-sm">
                  {name}
                  {self && <span className="text-zinc-500"> (you)</span>}
                </span>
                {isAdmin ? (
                  <select
                    aria-label={`Role for ${name}`}
                    value={m.role}
                    disabled={pending}
                    onChange={(e) =>
                      run(() =>
                        setMemberRoleAction({ ...ids, userId: m.userId, role: e.target.value as Role }),
                      )
                    }
                    className={`${inputClass} py-1 text-xs`}
                  >
                    <option value="admin">Admin</option>
                    <option value="member">Member</option>
                  </select>
                ) : (
                  <span className="text-xs text-zinc-500">{m.role === "admin" ? "Admin" : "Member"}</span>
                )}
                {(isAdmin || self) && (
                  <button
                    type="button"
                    disabled={pending}
                    className={`${quietButtonClass} hover:!text-rose-600`}
                    onClick={() => {
                      const question = self
                        ? `Leave ${organization.name}? You'll lose access to its journeys.`
                        : `Remove ${name} from ${organization.name}?`;
                      if (window.confirm(question)) {
                        run(() => removeMemberAction({ ...ids, userId: m.userId }));
                      }
                    }}
                  >
                    {self ? "Leave" : "Remove"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {isAdmin && (
        <section aria-labelledby="invites-heading" className="flex flex-col gap-3">
          <h2 id="invites-heading" className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Invite people
          </h2>
          <InviteForm organizationId={organization.id} />
          {invites.length > 0 && (
            <ul aria-label="Pending invites" className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
              {invites.map((invite) => (
                <li key={invite.id} className="flex items-center gap-3 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {invite.email}
                    <span className="text-zinc-500"> · {invite.role}, pending</span>
                  </span>
                  <button
                    type="button"
                    disabled={pending}
                    className={quietButtonClass}
                    onClick={() => run(() => deleteInviteAction(invite.id))}
                  >
                    Revoke
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function InviteForm({ organizationId }: { organizationId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(inviteMemberAction, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="organizationId" value={organizationId} />
      <div className="flex flex-wrap gap-2">
        <input
          name="email"
          type="email"
          required
          aria-label="Email to invite"
          placeholder="teammate@example.com"
          className={`${inputClass} min-w-0 flex-1`}
        />
        <select name="role" aria-label="Role" defaultValue="member" className={inputClass}>
          <option value="member">Member</option>
          <option value="admin">Admin</option>
        </select>
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Inviting…" : "Invite"}
        </button>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-rose-600">
          {state.error}
        </p>
      )}
      {state.message && (
        <p role="status" className="text-sm text-zinc-600 dark:text-zinc-300">
          {state.message}
        </p>
      )}
    </form>
  );
}
